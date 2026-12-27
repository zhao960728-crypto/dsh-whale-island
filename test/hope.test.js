import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {connectLife} from '../lib/room/link.js'
import {emptyLife,dayAt} from '../lib/room/life.js'
import {emptyInterests,profile} from '../lib/room/interests.js'
import {emptyCharacter} from '../lib/room/character.js'
import {emptyLeisure} from '../lib/room/leisure.js'
import {emptyNotebook,advanceRoom,validCommand} from '../lib/room/notebook.js'
import {hopeView,validHope,answers} from '../lib/room/hope.js'
import {outlook} from '../lib/room/plans.js'
import {nextPursuit,remark,reflection} from '../lib/room/wishes.js'
import {thread,reminder,phrasing,invitation,recollection} from '../lib/room/voice.js'
import {createDirector} from '../lib/room/behavior.js'

const day=86400000,at=d=>Date.parse('2026-08-01T08:15:00+08:00')+d*day
const sun={hour:8.25,weather:'sun',night:false},wet={...sun,weather:'rain'}
const needs={energy:.82,cheer:.68,interest:.6,still:.2,thirst:.22}
const fresh=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),
  character:emptyCharacter(),leisure:emptyLeisure(),hope:null,now:at(0)})
const me=(r,t=r.now)=>profile(r.mind,r.state,t,r.notebook,r.character,r.leisure,r.hope)
const next=(r,e,now)=>advanceRoom(r.state,r.mind,r.notebook,e,now,r.character,r.leisure,r.hope)
function step(r,event,now,write=next){
  const base=['practice','pursuit','own'].includes(event.type)?r.state.version:r.state.edit
  const end=write(r,{...event,base},now)
  assert(!end.conflict)
  assert(end.hope===null||validHope(end.hope,end.leisure))
  return end
}
function visit(r,d,kind,write=next,delay=14000){
  const topic=kind==='garden'?'garden':kind==='paint'?'paint':'roam'
  const e={type:'pursuit',topic,motif:kind==='rain'?'rain':'pond',sky:kind==='rain'?'rain':'sun',
    night:false,needs:[82,22,60,68]}
  const [begin,end]={garden:['inspect','prune'],paint:['watch','work'],roam:['stretch',kind==='rain'?'window':kind]}[topic]
  const half=step(r,{...e,kind:begin,began:null},at(d),write)
  return step(half,{...e,kind:end,began:at(d)},at(d)+delay,write)
}
const practice=r=>({type:'practice',kind:me(r).spark.kind,from:me(r).spark.from})
const finish=(r,write=next)=>step(r,practice(r),r.now+15000,write)
const verse=(r=fresh(),write=next)=>finish(visit(visit(r,0,'garden',write),1,'garden',write),write)
const bud=(r=fresh(),write=next)=>visit(verse(r,write),2,'garden',write)
const twice=(r,d,place,write=next)=>visit(visit(r,d-1,place,write),d,place,write)
const dance=(r=bud(),write=next)=>finish(twice(r,4,'watch',write),write)

test('a return matters, merely starting, waiting, sharing and taking shelter do not',()=>{
  const first=verse()
  assert.equal(first.hope,null)
  const half=step(first,{type:'pursuit',topic:'garden',kind:'inspect',sky:'sun',
    motif:'pond',needs:[68,20,40,59],night:false,began:null},at(2))
  assert(half.mind.idea&&!half.hope)
  assert.equal(visit(first,2,'garden',next,300000).hope,null)
  assert.equal(visit(first,9,'garden').hope,null)
  assert.equal(visit(first,2,'paint').hope,null)
  assert.equal(step(first,{type:'share',kind:'water',sky:'sun',from:null},at(2)).hope,null)
  const old=finish(twice(fresh(),1,'watch'))
  assert.equal(visit(old,2,'rain').hope,null)
  assert.equal(visit(old,2,'watch',next,300000).hope,null)
  const thought=visit(first,2,'garden')
  assert.equal(thought.hope.source,first.now)
  assert.equal(thought.hope.began,thought.now)
  assert.equal(thought.hope.aim,'window')
  assert.match(thread(me(thought)),/花苞.*窗边/)
  assert.equal(thread(me(half)),'')
})

test('a quiet week, clock correction and a rolling journal neither rewrite nor reroll a thought',()=>{
  const r=bud(),copy=structuredClone(r)
  assert.equal(me(r,at(1)).hope,null)
  assert.equal(recollection(me(r,at(9))),'')
  assert.match(thread(me(r,at(9))),/花苞.*窗边/)
  const after=next(r,{type:'sync'},at(21))
  assert.equal(me(after).hope.source.at,r.hope.source)
  assert.equal(me(after,at(22)).hope,null)
  assert.equal(after.hope,r.hope)
  let living=r
  for(let d=3;d<=13;d++)living=visit(living,d,'garden')
  assert(!living.mind.journal.some(x=>x.at===r.hope.began))
  assert.equal(living.hope,r.hope)
  assert.match(thread(me(living)),/花苞.*窗边/)
  assert.deepEqual(r,copy)
  const dropped=finish(twice(living,23,'watch'))
  assert.equal(dropped.hope,null)
  assert(!dropped.leisure.days.some(x=>x.at===r.hope.source))
})

test('the same sentence can find an answer, stay open or lead to a different ambition',()=>{
  const start=bud(),snapshot=structuredClone(start)
  const open=finish(twice(start,4,'garden'))
  assert.equal(open.hope,start.hope)
  const window=twice(start,4,'window'),p=me(window)
  assert(answers(p.hope,p.spark,p.now))
  assert.match(invitation(p),/花苞.*窗/)
  const written=finish(window)
  assert.equal(written.hope.changed,null)
  assert.equal(written.hope.finished,written.now)
  assert.match(thread(me(written)),/窗.*花苞|花苞.*窗/)
  assert.match(thread(me(written),true),/前一句.*花苞.*隔着窗/)
  assert(!thread(me(written),true).includes('隔着一扇窗'))
  assert.equal(me(written,at(7)).hope,null)
  assert.equal(visit(written,7,'window').hope,written.hope)
  const before=twice(start,4,'watch')
  assert.equal(before.hope,start.hope)
  const tooSoon=next(before,{...practice(before),base:before.state.version},before.now+2000)
  assert(tooSoon.conflict&&tooSoon.hope===start.hope)
  const revised=finish(before),turn=me(revised).hope
  assert.equal(turn.changed.at,revised.now)
  assert.equal(turn.aim,'dance')
  assert.equal(turn.answer,null)
  assert.match(thread(me(revised)),/窗边.*舞.*花苞/)
  const different=finish(twice(revised,6,'garden'))
  assert.equal(different.hope,revised.hope)
  const attempt=twice(different,12,'watch'),current=me(attempt)
  assert(answers(current.hope,current.spark,current.now))
  assert.match(thread(current),/池边.*花苞.*停/)
  assert.deepEqual(phrasing(current),{pause:.6,words:'花苞把一句话'})
  const plan=createDirector(()=>0,()=>({personal:current})).choose(sun,'welcome')
  assert.equal(plan.practice,current.spark)
  assert.equal(plan.pauseAt,.6)
  assert.equal(plan.reason,invitation(current))
  const end=finish(attempt)
  assert.equal(end.hope.finished,end.now)
  assert.equal(end.hope.changed,revised.now)
  assert.match(thread(me(end)),/花苞.*手/)
  assert.deepEqual(start,snapshot)
})

test('what she tried before the same dance can change where she looks for words',()=>{
  const same=finish(twice(fresh(),1,'watch'))
  const withVerse=finish(twice(verse(),3,'watch'))
  const danceOf=r=>{const {cue,kind,form}=r.leisure.days.at(-1);return {cue,kind,form}}
  assert.deepEqual(danceOf(same),danceOf(withVerse))
  assert.equal(visit(same,2,'watch').hope.aim,'window')
  const back=visit(withVerse,4,'watch')
  assert.equal(back.hope.aim,'garden')
  assert.match(thread(me(visit(back,6,'garden'))),/理山茶.*手腕/)
  assert.match(thread(me(visit(back,6,'garden',next,300000))),/还惦记/)
})

test('finding a new detail twice can change a plan even without any change in weather',()=>{
  const r=bud()
  const once=finish(visit(r,3,'garden'))
  assert.equal(once.hope,r.hope)
  const again=finish(twice(once,5,'garden')),view=me(again)
  assert.equal(view.hope.aim,'garden')
  assert.equal(view.hope.changed.cue,'shade')
  assert.match(thread(view),/窗边.*山茶.*花苞.*叶子/)
  assert(!view.hope.answer)
  assert(!validHope(again.hope,{...again.leisure,days:again.leisure.days.filter(x=>x.at!==once.now)}))
  const next=twice(again,7,'garden')
  assert.match(invitation(me(next)),/花苞.*叶子/)
  const done=finish(next),end=me(done)
  assert.equal(done.hope.finished,done.now)
  assert.match(thread(end,true),/花苞.*同一页/)
  assert.match(recollection(end),/叶/)
  assert(!thread(end,true).includes(recollection(end)))
})

test('a familiar drawing stays in the letter without drowning out a new discovery',()=>{
  const card=(d,style)=>({at:at(d)+14000,observed:at(d),motif:'rain',fish:null,from:null,style})
  const old=card(1,'reed'),recent=card(4,'reed')
  const base=me(fresh(),recent.at)
  const here=(art,since=0)=>({...base,mind:{...base.mind,since},last:{...art,topic:'paint',kind:'work'},
    notebook:{cards:[old,art],sightings:[]}})
  assert.match(reflection(here(recent)),/水纹/)
  assert.equal(remark(here(recent)),'')
  assert.match(remark(here(recent,at(3))),/水纹/)
  assert.match(remark(here(card(4,'gate'))),/月洞门/)
  assert.match(remark(here(card(6,'reed'))),/水纹/)
  const seen=(d,fish='gold',expected=null)=>({at:at(d),bank:'east',fish,expected,contrast:null})
  const walk=latest=>({...base,last:{topic:'roam',at:latest.at,kind:'watch',times:[latest.at]},
    notebook:{cards:[],sightings:[seen(2),latest]}})
  assert.equal(remark(walk(seen(3))),'')
  assert.match(remark(walk(seen(3,'orange'))),/橘白/)
  assert.match(remark(walk(seen(3,'gold','orange'))),/还以为/)
})

test('a familiar walk can be quiet without hiding her reason to pick up an old line',()=>{
  const thought=bud(),same=visit(thought,3,'watch'),revised=dance(thought)
  function walk(r,d){
    const p=me(r,at(d))
    return nextPursuit(p,sun,{...needs,day:outlook(p,sun,needs)},'think',()=>.99999)
  }
  assert.equal(walk(same,4).topic,'roam')
  assert(walk(same,4).quiet)
  const next=walk(revised,6)
  assert.equal(next.topic,'roam')
  assert(!next.quiet)
  assert.match(next.reason,/花苞.*手/)
})

test('an observation from before the change cannot settle a later wish, even across midnight',()=>{
  const early=visit(bud(),3,'garden')
  assert.equal(finish(early).hope,early.hope)
  const r=bud()
  const days=twice(r,4,'watch')
  assert(!answers(me(r).hope,{kind:'verse',cue:'pane',from:r.now+60000},at(4)))
  const turn=finish(days),h=me(turn).hope
  assert(!answers(h,{kind:'dance',cue:'path',from:turn.now+60000},at(6)))
  assert(!answers(h,{kind:'dance',cue:'path',from:at(5)},at(5)+60000))
  assert(answers(h,{kind:'dance',cue:'path',from:at(5)},at(6)))
  assert.equal(me(turn,turn.now-10).hope,null)
  assert.equal(dayAt(turn.hope.changed)-dayAt(turn.hope.began),2)
})

test('the opposite direction also works, a remembered gesture can look for words and change places',()=>{
  const move=finish(twice(fresh(),1,'window'))
  const first=visit(move,2,'window')
  assert.equal(first.hope.aim,'garden')
  const lines=twice(first,5,'garden')
  assert.match(invitation(me(lines)),/花苞.*手腕/)
  const done=finish(lines)
  assert.match(thread(me(done)),/花苞.*手腕|手腕.*花苞/)
  assert.equal(done.hope.finished,done.now)
  const path=visit(finish(twice(fresh(),1,'watch')),2,'watch')
  const pivot=finish(twice(path,4,'garden'))
  assert.equal(me(pivot).hope.original,'window')
  assert.equal(me(pivot).hope.aim,'garden')
  assert.match(thread(me(pivot)),/窗边.*花苞.*山茶/)
  assert.equal(pivot.hope.finished,null)
  assert.equal(me(finish(twice(pivot,6,'garden'))).hope.answer.kind,'verse')
})

test('a delayed return changes the free choice without vetoing weather, fatigue or other interests',()=>{
  const r=bud(),p=me(r,at(6)),plain={...p,hope:null}
  const day=outlook(p,sun,needs),prior=outlook(plain,sun,needs)
  assert(day.pull.roam>prior.pull.roam&&day.pull.garden===prior.pull.garden)
  assert.equal(outlook(p,wet,needs).returning,null)
  assert.equal(outlook(p,sun,{...needs,energy:.23}).returning,null)
  assert.equal(outlook(me(r),sun,needs).returning,null)
  const choose=(v,info,roll)=>nextPursuit(v,info,{...needs,day:outlook(v,info,needs)},'think',()=>roll)
  const rolls=Array.from({length:100},(_,i)=>(i+.5)/100)
  const visits=v=>rolls.filter(t=>choose(v,sun,t).topic==='roam').length
  assert(visits(p)>visits(plain)&&visits(p)<100)
  const half=step(r,{type:'pursuit',topic:'roam',kind:'stretch',sky:'sun',motif:'pond',
    needs:[82,22,60,68],night:false,began:null},at(6))
  const pending=me(half,half.now+9000)
  assert.equal(thread(pending),'')
  assert.equal(choose(pending,sun,.4).id,'window')
  assert.equal(choose({...pending,hope:null},sun,.4).id,'watch')
  assert.match(choose(pending,sun,.4).reason,/花苞/)
  assert.doesNotMatch(choose(pending,wet,.4).reason,/花苞/)
  assert.equal(reminder(me(visit(r,6,'window'),at(7))),'')
  const second=me(twice(r,6,'window'))
  assert(outlook(second,sun,needs).practiceNow(second.spark)>
    outlook({...second,hope:null},sun,needs).practiceNow(second.spark))
  const d=createDirector(()=>0,()=>({personal:second}))
  d.restore({kind:'think',at:second.now,sky:'sun',needs:[16,25,57,53]},second.now)
  assert.equal(d.choose(sun,'think').id,'rest')
  assert.equal(d.priority({hour:23,night:true,weather:'sun'},'think').id,'sleep')
})

async function shared(t){
  const home=await mkdtemp(join(tmpdir(),'whale-hope-'))
  let now=at(0)
  const members=[]
  const open=()=>{
    const archive=createArchive({home,clock:()=>now})
    members.push(archive)
    return archive
  }
  const send=db=>(r,e,time)=>{now=time;return db.update(e)}
  const rewind=time=>{now=time}
  const read=db=>db.update({type:'sync'})
  const raw=()=>{const sql=new DatabaseSync(join(home,'xiaoyu.sqlite'));members.push(sql);return sql}
  t.after(async()=>{
    for(const db of members)if(db.isOpen!==false)db.close()
    await rm(home,{recursive:true,force:true})
  })
  return {open,read,send,rewind,raw}
}

test('two rooms, a stale attempt and a later relaunch keep one thread with the same original line',async t=>{
  const {open,read,send,rewind,raw}=await shared(t)
  const a=open(),b=open()
  const first=step(read(a),{type:'read',page:0,sky:'sun'},at(0)-60000,send(a))
  const r=bud(first,send(a))
  const sql=raw(),record=()=>sql.prepare('SELECT data FROM hope WHERE id=1').get().data
  const old=record()
  assert.equal(JSON.parse(old).source,r.hope.source)
  assert(!old.includes('花苞'))
  a.close()
  rewind(at(8))
  const repeated=read(b)
  for(let i=0;i<100;i++)assert.deepEqual(read(b),repeated)
  assert.equal(repeated.state.version,r.state.version)
  assert.equal(record(),old)
  const c=open()
  const active=twice(repeated,10,'watch',send(b))
  const event={...practice(active),base:active.state.version}
  const winner=finish(active,send(c))
  const duplicate=b.update(event)
  assert(duplicate.conflict)
  assert.deepEqual(duplicate.hope,winner.hope)
  assert.equal(winner.hope.changed,winner.now)
  assert.equal(winner.hope.finished,null)
  const reader=connectLife(e=>b.update(e),()=>{})
  assert(await reader.sync())
  assert.deepEqual(reader.hope,winner.hope)
  const bookmark=step(winner,{type:'next',page:0,sky:'sun'},winner.now+1000,send(b))
  assert.deepEqual(bookmark.hope,winner.hope)
  assert.equal(bookmark.state.book.page,1)
  const answer=finish(twice(bookmark,14,'watch',send(c)),send(b))
  assert(await reader.sync())
  assert.equal(reader.hope.finished,answer.now)
  assert.equal(reader.hope.source,r.hope.source)
  assert.deepEqual(read(c),answer)
  assert.deepEqual(read(open()),answer)
  assert.deepEqual(answer.state.book,bookmark.state.book)
  assert.equal(answer.state.edit,bookmark.state.edit)
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM hope').get().n,1)
  assert.equal(sql.prepare('PRAGMA user_version').get().user_version,1)
})

test('forget and reset erase the reference. A late practice cannot bring it back',async t=>{
  for(const type of ['forget','reset']){
    const {open,read,send,raw}=await shared(t)
    const a=open(),b=open()
    const source=bud(read(a),send(a))
    const before=twice(source,6,'watch',send(a))
    const stale={...practice(before),base:before.state.version}
    const end=step(before,{type},before.now+15000,send(b))
    assert.equal(end.hope,null)
    assert.equal(end.leisure.days.length,0)
    const old=a.update(stale)
    assert(old.conflict&&!old.hope)
    assert.equal(raw().prepare('SELECT COUNT(*) AS n FROM hope').get().n,0)
    assert.equal(thread(me(read(open()))),'')
  }
})

test('no client text or timestamp can create a wish, a damaged reference is never overwritten',async t=>{
  const {open,read,send,raw}=await shared(t)
  const a=open(),r=dance(bud(read(a),send(a)),send(a))
  const event={type:'practice',base:r.state.version,kind:'verse',from:r.now}
  assert(!validCommand({...event,hope:r.hope}))
  assert(!validCommand({type:'hope',base:r.state.version,aim:'window'}))
  for(const diff of [{changed:r.hope.began},{changed:r.hope.changed+1},{finished:r.hope.changed},
    {aim:'garden'},{source:r.now},{since:NaN},{extra:true},{aim:'task'},{finished:at(30)}]){
    assert(!validHope({...r.hope,...diff},r.leisure),JSON.stringify(diff))
  }
  assert.equal(hopeView(r.hope,{...r.leisure,since:1},r.now),null)
  const sql=raw()
  const all=()=>['life','character_memory','interests','notebook','leisure','hope'].map(
    name=>sql.prepare('SELECT * FROM '+name).all())
  for(const data of ['null','x'.repeat(513),JSON.stringify({...r.hope,changed:r.now+1})]){
    sql.prepare('UPDATE hope SET data=?').run(data)
    const before=all()
    assert.throws(()=>read(a))
    assert.throws(()=>a.update({type:'read',page:0,sky:'sun',base:r.state.edit}))
    assert.deepEqual(all(),before)
  }
})

test('a rejected SQLite write rolls back both the experiment and the change of mind',async t=>{
  const {open,read,send,raw}=await shared(t)
  const a=open(),r=twice(bud(read(a),send(a)),4,'watch',send(a)),sql=raw()
  sql.exec("CREATE TRIGGER reject BEFORE INSERT ON hope BEGIN SELECT RAISE(ABORT,'reject hope'); END")
  assert.throws(()=>finish(r,send(a)),/reject hope/)
  assert.deepEqual(read(open()),{...r,now:r.now+15000})
  sql.exec('DROP TRIGGER reject')
  assert.equal(finish(r,send(a)).hope.changed,r.now+15000)
})

test('preview keeps its own thread. An older host omitting it and a corrupt reply are distinguishable',async()=>{
  const r=bud()
  const {hope,...old}=r
  let response=old
  const reader=connectLife(()=>response,()=>{},()=>r.now)
  assert(await reader.sync())
  assert.equal(reader.hope,null)
  response=r
  assert(await reader.sync())
  assert.deepEqual(reader.hope,hope)
  response={...r,hope:{...hope,source:hope.source+1}}
  assert.equal(await reader.sync(),false)
  assert.equal(reader.status,'offline')
  assert.deepEqual(reader.hope,hope)
  let now=at(0)
  const preview=connectLife(null,()=>{},()=>now)
  for(const d of [0,1,2]){
    now=at(d)
    const e={type:'pursuit',topic:'garden',motif:'pond',sky:'sun',night:false,needs:[82,22,60,68]}
    assert(await preview.request({...e,began:null,kind:'inspect'}))
    now+=14000
    assert(await preview.request({...e,began:at(d),kind:'prune'}))
    if(d===1){
      now+=15000
      assert(await preview.request({type:'practice',kind:'verse',from:now-15000}))
    }
  }
  assert.deepEqual(preview.hope,hope)
  assert.equal(preview.status,'preview')
  assert.equal(connectLife(null,()=>{},()=>now).hope,null)
})
