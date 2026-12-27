import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { emptyLife, validLife } from './room/life.js'
import { emptyInterests, validInterests } from './room/interests.js'
import { advanceRoom, emptyNotebook, validNotebook } from './room/notebook.js'
import { readCharacter, validCharacter } from './room/character.js'
import { emptyLeisure, validLeisure } from './room/leisure.js'
import { belongs, consistentDraft, validDraft, validHope } from './room/hope.js'

export function defaultHome() {
  const custom=process.env.WHALE_ISLAND_HOME
  if(custom&&!isAbsolute(custom))throw Error('鲸屿存档需要绝对路径')
  return custom||join(homedir(),'.whale-island')
}

// One OS user, one file. SQLite arbitrates between launches and DSH processes.
// No long-lived transaction, page-state overwrite, polling writes or lock file.
export function createArchive({home,clock=Date.now}={}) {
  let db,load,save,readInterests,writeInterests,readNotebook,writeNotebook
  let temperament,writeCharacter,readLeisure,writeLeisure
  let readHope,writeHope,clearHope
  let readDraft,writeDraft,clearDraft
  function close(){
    if(db)db.close()
    db=load=save=readInterests=writeInterests=readNotebook=writeNotebook=undefined
    temperament=writeCharacter=readLeisure=writeLeisure=undefined
    readHope=writeHope=clearHope=undefined
    readDraft=writeDraft=clearDraft=undefined
  }
  function readLife(){
    const raw=load.get()?.data
    if(typeof raw!=='string'||raw.length>32768)throw Error('存档不可用')
    const state=JSON.parse(raw)
    if(!validLife(state))throw Error('存档格式不兼容')
    return state
  }
  function open(){
    const dir=home??defaultHome()
    mkdirSync(dir,{mode:0o700,recursive:true})
    db=new DatabaseSync(join(dir,'xiaoyu.sqlite'))
    try{
      db.exec('PRAGMA busy_timeout=1200; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;')
      const version=db.prepare('PRAGMA user_version').get().user_version
      if(version>1)throw Error('请使用新版鲸屿打开这份存档')
      if(!version){
        db.exec('BEGIN IMMEDIATE')
        if(db.prepare('PRAGMA user_version').get().user_version===0){
          db.exec('CREATE TABLE life (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL); PRAGMA user_version=1')
          db.prepare('INSERT INTO life VALUES(1,?)').run(JSON.stringify(emptyLife()))
        }
        db.exec('COMMIT')
      }
      load=db.prepare('SELECT data FROM life WHERE id=1')
      save=db.prepare('UPDATE life SET data=? WHERE id=1')
      readLife()
      // The 1.2 row stays readable by a room still open during the update.
      // All rows are read in one snapshot and committed in one transaction.
      db.exec('CREATE TABLE IF NOT EXISTS interests (id INTEGER PRIMARY KEY CHECK(id=1), edit INTEGER NOT NULL, data TEXT NOT NULL)')
      readInterests=db.prepare('SELECT edit,data FROM interests WHERE id=1')
      writeInterests=db.prepare('INSERT OR REPLACE INTO interests (id,edit,data) VALUES (1,?,?)')
      db.exec('CREATE TABLE IF NOT EXISTS notebook (id INTEGER PRIMARY KEY CHECK(id=1), edit INTEGER NOT NULL, data TEXT NOT NULL)')
      readNotebook=db.prepare('SELECT edit,data FROM notebook WHERE id=1')
      writeNotebook=db.prepare('INSERT OR REPLACE INTO notebook (id,edit,data) VALUES (1,?,?)')
      db.exec('CREATE TABLE IF NOT EXISTS character_memory (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)')
      temperament=db.prepare('SELECT data FROM character_memory WHERE id=1')
      writeCharacter=db.prepare('INSERT OR REPLACE INTO character_memory (id,data) VALUES (1,?)')
      // Keep the 1.6 character row readable while an old room is still open.
      db.exec('CREATE TABLE IF NOT EXISTS leisure (id INTEGER PRIMARY KEY CHECK(id=1), anchor INTEGER NOT NULL, data TEXT NOT NULL)')
      readLeisure=db.prepare('SELECT anchor,data FROM leisure WHERE id=1')
      writeLeisure=db.prepare('INSERT OR REPLACE INTO leisure (id,anchor,data) VALUES (1,?,?)')
      db.exec('CREATE TABLE IF NOT EXISTS hope (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)')
      readHope=db.prepare('SELECT data FROM hope WHERE id=1')
      writeHope=db.prepare('INSERT OR REPLACE INTO hope (id,data) VALUES (1,?)')
      clearHope=db.prepare('DELETE FROM hope WHERE id=1')
      // Leave the exact 1.9 hope schema intact for rooms already running.
      db.exec('CREATE TABLE IF NOT EXISTS draft (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL)')
      readDraft=db.prepare('SELECT data FROM draft WHERE id=1')
      writeDraft=db.prepare('INSERT OR REPLACE INTO draft (id,data) VALUES (1,?)')
      clearDraft=db.prepare('DELETE FROM draft WHERE id=1')
    }catch(error){
      close()
      throw error
    }
  }
  function readSnapshot(){
    const state=readLife()
    const history=readInterests.get()
    if(history&&(typeof history.data!=='string'||history.data.length>16384))throw Error('兴趣记录不可用')
    let mind=history?JSON.parse(history.data):emptyInterests()
    if(!validInterests(mind))throw Error('兴趣记录格式不兼容')
    // An older client may have cleared its save while this room was open.
    const cleared=history&&history.edit!==state.edit&&!state.days.length&&!state.book&&!state.last
    if(cleared)mind=emptyInterests()
    const row=readNotebook.get()
    if(row&&(typeof row.data!=='string'||row.data.length>8192))throw Error('观察记录不可用')
    let notebook=row?JSON.parse(row.data):emptyNotebook()
    if(!validNotebook(notebook))throw Error('观察记录格式不兼容')
    const erased=cleared||row&&row.edit!==state.edit&&!mind.journal.length&&!mind.idea
    if(erased)notebook=emptyNotebook()
    const record=temperament.get()
    if(record&&(typeof record.data!=='string'||record.data.length>4096))throw Error('个人记忆不可用')
    const stored=record?JSON.parse(record.data):null
    if(record&&!validCharacter(stored))throw Error('个人记忆格式不兼容')
    const character=readCharacter(stored,mind,notebook)
    const trace=readLeisure.get()
    if(trace&&(typeof trace.data!=='string'||trace.data.length>2048||!Number.isSafeInteger(trace.anchor)||trace.anchor<0))
      throw Error('日常记录不可用')
    const prior=trace?JSON.parse(trace.data):null
    if(trace&&!validLeisure(prior))throw Error('日常记录格式不兼容')
    // Before 1.7 a reset did not know this row existed. A dated journal
    // anchor distinguishes an old epoch from an ordinary bookmark change.
    const retained=prior&&prior.since===mind.since&&(!prior.days.length||
      mind.journal.some(x=>x.times.includes(trace.anchor)))
    const leisure=retained?prior:emptyLeisure(mind.since)
    const thread=readHope.get()
    if(thread&&(typeof thread.data!=='string'||thread.data.length>512))throw Error('心愿记录不可用')
    const saved=thread?JSON.parse(thread.data):null
    if(thread&&!validHope(saved))throw Error('心愿记录格式不兼容')
    // Older rooms may have cleared or aged out the source in the meantime.
    const hope=saved&&saved.since===leisure.since&&leisure.days.some(x=>x.at===saved.source)?saved:null
    if(hope&&!validHope(hope,leisure))throw Error('心愿与日常记录不符')
    const pending=readDraft.get()
    if(pending&&(typeof pending.data!=='string'||pending.data.length>512))throw Error('片段不可用')
    const held=pending?JSON.parse(pending.data):null
    if(pending&&!validDraft(held))throw Error('片段格式不兼容')
    // An old host can finish, forget or replace the thought independently.
    // A sync never repairs it by writing. Retire stale links on the next edit.
    const draft=belongs(held,hope)&&!leisure.days.some(x=>x.kind===held.kind&&x.at>held.at)?held:null
    if(draft&&!consistentDraft(draft,hope,leisure,mind))throw Error('片段与心愿不符')
    return {state,mind,notebook,character,leisure,hope,draft,history,cleared,row,erased,stored,trace,prior,saved,held}
  }
  function snapshot(){
    if(!db)open()
    db.exec('BEGIN')
    try{
      const {state,mind,notebook,character,leisure,hope,draft}=readSnapshot()
      db.exec('COMMIT')
      return {state,mind,notebook,character,leisure,hope,draft}
    }catch(error){
      try{db.exec('ROLLBACK')}catch{close()}
      throw error
    }
  }
  function mergeSnapshot(merged){
    if(!merged||typeof merged!=='object'||Array.isArray(merged))throw Error('无效的同步快照')
    const hope=merged.hope??null,draft=merged.draft??null
    if(!validLife(merged.state)||!validInterests(merged.mind)||!validNotebook(merged.notebook))
      throw Error('拒绝无效的存档同步')
    if(!validCharacter(merged.character)||merged.character.since!==merged.mind.since)
      throw Error('拒绝无效的个人记忆同步')
    if(!validLeisure(merged.leisure)||merged.leisure.since!==merged.mind.since)
      throw Error('拒绝无效的日常记录同步')
    if(hope!==null&&!validHope(hope,merged.leisure))throw Error('拒绝无效的心愿同步')
    if(draft!==null&&!consistentDraft(draft,hope,merged.leisure,merged.mind))throw Error('拒绝无效的片段同步')
    if(!db)open()
    db.exec('BEGIN IMMEDIATE')
    try{
      const cur=readSnapshot()
      const stripVer=s=>({schema:s.schema,book:s.book,last:s.last,own:s.own,days:s.days})
      const same=JSON.stringify([stripVer(cur.state),cur.mind,cur.notebook,cur.character,cur.leisure,cur.hope,cur.draft])===
        JSON.stringify([stripVer(merged.state),merged.mind,merged.notebook,merged.character,merged.leisure,hope,draft])
      if(same){
        db.exec('COMMIT')
        return {changed:false,state:cur.state}
      }
      const nextState=structuredClone(merged.state)
      nextState.edit=Math.max(cur.state.edit,merged.state.edit)+1
      nextState.version=Math.max(cur.state.version,merged.state.version,nextState.edit-1)+1
      save.run(JSON.stringify(nextState))
      writeInterests.run(nextState.edit,JSON.stringify(merged.mind))
      writeNotebook.run(nextState.edit,JSON.stringify(merged.notebook))
      writeCharacter.run(JSON.stringify(merged.character))
      writeLeisure.run(merged.character.anchor,JSON.stringify(merged.leisure))
      if(hope===null)clearHope.run()
      else writeHope.run(JSON.stringify(hope))
      if(draft===null)clearDraft.run()
      else writeDraft.run(JSON.stringify(draft))
      db.exec('COMMIT')
      return {changed:true,state:nextState}
    }catch(error){
      try{db.exec('ROLLBACK')}catch{close()}
      throw error
    }
  }
  function update(event) {
    if(!db)open()
    const writing=event.type!=='sync'
    db.exec(writing?'BEGIN IMMEDIATE':'BEGIN')
    try{
      const {state,mind,notebook,character,leisure,hope,draft,
        history,cleared,row,erased,stored,trace,prior,saved,held}=readSnapshot()
      const result=advanceRoom(state,mind,notebook,event,clock(),character,leisure,hope,draft)
      if(writing&&result.state!==state){
        if(!validLife(result.state)||!validInterests(result.mind)||!validNotebook(result.notebook))throw Error('拒绝无效的存档更新')
        save.run(JSON.stringify(result.state))
        if(cleared||mind!==result.mind||history&&result.state.edit!==history.edit){
          writeInterests.run(result.state.edit,JSON.stringify(result.mind))
        }
        if(erased||notebook!==result.notebook||row&&result.state.edit!==row.edit){
          writeNotebook.run(result.state.edit,JSON.stringify(result.notebook))
        }
        if(result.character!==stored){
          if(!validCharacter(result.character))throw Error('拒绝无效的个人记忆')
          writeCharacter.run(JSON.stringify(result.character))
        }
        if((trace||result.leisure.days.length)&&(result.leisure!==prior||trace?.anchor!==result.character.anchor)){
          if(!validLeisure(result.leisure))throw Error('拒绝无效的日常记录')
          writeLeisure.run(result.character.anchor,JSON.stringify(result.leisure))
        }
        if(result.hope!==saved){
          if(result.hope===null)clearHope.run()
          else{
            if(!validHope(result.hope,result.leisure))throw Error('拒绝无效的心愿记录')
            writeHope.run(JSON.stringify(result.hope))
          }
        }
        if(result.draft!==held){
          if(!result.draft)clearDraft.run()
          else{
            if(!consistentDraft(result.draft,result.hope,result.leisure,result.mind))throw Error('拒绝无效的片段')
            writeDraft.run(JSON.stringify(result.draft))
          }
        }
      }
      db.exec('COMMIT')
      return result
    }catch(error){
      try{db.exec('ROLLBACK')}catch{close()}
      throw error
    }
  }
  return {update,snapshot,mergeSnapshot,close}
}
