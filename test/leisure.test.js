import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {connectLife} from '../lib/room/link.js'
import {emptyLife,dayAt} from '../lib/room/life.js'
import {emptyCharacter} from '../lib/room/character.js'
import {emptyInterests,plantSubject,profile} from '../lib/room/interests.js'
import {advanceRoom,emptyNotebook,validCommand} from '../lib/room/notebook.js'
import {emptyLeisure,validLeisure,manner,practiceLength} from '../lib/room/leisure.js'
import {recollection,origin,invitation,everyday,echo} from '../lib/room/voice.js'
import {nextPursuit} from '../lib/room/wishes.js'
import {createDirector} from '../lib/room/behavior.js'
import {createMotion} from '../lib/room/motion.js'

const start=Date.parse('2026-04-01T09:00:00+08:00'),hour=3600000,day=24*hour
const sky={hour:9,weather:'sun',night:false},wet={...sky,weather:'rain'}
const needs=[71,22,45,53]
const bare=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),
  character:emptyCharacter(),leisure:emptyLeisure(),now:start})
const who=(r,at=r.now)=>profile(r.mind,r.state,at,r.notebook,r.character,r.leisure)
function apply(r,e,at,conflict=false){
  const before=structuredClone(r)
  const base=['practice','pursuit','own'].includes(e.type)?r.state.version:r.state.edit
  const out=advanceRoom(r.state,r.mind,r.notebook,e.type==='sync'?e:{base,...e},at,r.character,r.leisure)
  assert.deepEqual(r,before)
  assert.equal(out.conflict,conflict,JSON.stringify(e))
  assert(validLeisure(out.leisure))
  return out
}
const action=(r,topic,kind,at,extra={})=>apply(r,{type:'pursuit',topic,kind,sky:'sun',
  motif:'pond',night:false,needs,began:r.mind.idea?.at??null,...extra},at)

test('a last-minute chance to sketch never sends her on a trip that would outlast the observation',()=>{
  const r=tend(bare(),start),end=r.now+36*hour
  assert.equal(who(r,end-60000).plant,'sprout')
  assert.equal(who(r,end-15000).plant,null)
  assert.equal(plantSubject(r.mind,end-15000),'sprout')
  assert.equal(plantSubject(r.mind,end),null)
})
function stroll(r,at,stop='watch',extra={},duration=15000){
  const {fish,bank,...outside}=extra
  const begin=action(r,'roam','stretch',at,outside)
  return action(begin,'roam',stop,at+duration,extra)
}
function tend(r,at,kind='prune'){
  return action(action(r,'garden','inspect',at),'garden',kind,at+15000)
}
function attempt(r){
  const p=who(r),s=p.spark
  assert(s)
  const event={type:'practice',kind:s.kind,from:s.from}
  const end=apply(r,event,r.now+12000)
  assert.equal(end.state.version,r.state.version+1)
  assert.equal(end.state.edit,r.state.edit)
  assert.deepEqual(end.mind,r.mind)
  assert.deepEqual(end.notebook,r.notebook)
  assert.deepEqual(end.character,r.character)
  assert.equal(who(end).spark,null)
  assert.deepEqual(end.leisure.days.at(-1),{at:end.now,kind:s.kind,from:s.from,cue:s.cue,form:s.form})
  return end
}

test('several real outings, no fish or drawings, lead to movement that develops only with practice',()=>{
  let r=stroll(bare(),start)
  for(let h=1;h<=8;h++)r=stroll(r,start+hour*h)
  assert.equal(who(r).spark,null)
  assert.equal(who(r,r.now+day).spark,null)
  const times=[]
  for(let i=1;i<=5;i+=2){
    if(i>1)r=stroll(r,start+day*(i-1))
    assert.equal(who(r).spark,null)
    r=stroll(r,start+day*i)
    const p=who(r)
    assert.equal(p.spark.kind,'dance')
    assert.equal(p.spark.level,(i-1)/2)
    const next=createDirector(()=>0,()=>({personal:p})).choose(sky,'watch')
    assert.equal(next.id,'stretch')
    assert.deepEqual(next.practice,p.spark)
    assert(next.dwell>practiceLength(p.spark))
    times.push(practiceLength(p.spark))
    r=attempt(r)
    assert.match(recollection(who(r)),/肩膀|手|腕/)
    assert.match(origin(who(r)),/懒腰/)
    assert.equal(who(r,r.now+day).spark,null)
    assert.deepEqual(r.notebook,emptyNotebook())
  }
  assert(times[0]<times[1]&&times[1]<times[2])
  assert(who(r).manner>.16)
  assert.equal(who(r,r.now+day*24).manner,0)
  assert.equal(recollection(who(r,r.now+day*3)),'')
  assert.equal(r.state.edit,0)
  assert.deepEqual(r.state.days,[])
  assert.equal(r.state.book,null)
})

test('a plant becomes a line in her letter, then she can revise it or put it aside',()=>{
  let r=tend(tend(bare(),start),start+day)
  const initial=who(r)
  assert.equal(initial.spark.kind,'verse')
  assert.equal(initial.spark.cue,'bud')
  assert.match(invitation(initial),/花苞/)
  r=attempt(r)
  assert.match(recollection(who(r)),/花苞|红/)
  assert.deepEqual(r.notebook,emptyNotebook())
  const original=structuredClone(r.leisure.days[0])
  const variants=new Set()
  for(let d=2;d<8;d+=2){
    r=tend(tend(r,start+d*day),start+(d+1)*day)
    assert.equal(who(r).spark.cue,'shade')
    if(d>2)assert.match(invitation(who(r)),/上回写/)
    r=attempt(r)
    const own=who(r)
    assert.equal(recollection(own),recollection(who(structuredClone(r),r.now+hour)))
    variants.add(recollection(own))
    assert.deepEqual(r.leisure.days[0],original)
  }
  assert.equal(variants.size,3)
  r=tend(tend(r,start+8*day),start+9*day)
  assert.equal(who(r).spark,null)
  r=stroll(stroll(r,start+10*day),start+11*day)
  assert.equal(who(r).spark.kind,'dance')
  const fresh=stroll(stroll(r,start+48*day),start+49*day)
  assert.equal(who(fresh).spark.level,0)
})

test('choosing actions for her, shelter and an automatic overnight continuation cannot give her a hobby',()=>{
  let r=bare()
  for(let i=0;i<5;i++){
    const at=start+i*day
    r=apply(r,{type:'share',kind:'window',sky:'rain',from:null},at)
    r=apply(r,{type:'own',kind:'think',sky:'rain',needs},at+30000)
    r=stroll(r,at+hour,'window',{sky:'rain',motif:'rain'})
    assert.equal(who(r).spark,null)
  }
  r=stroll(r,start+5*day,'watch',{},day)
  assert.equal(r.mind.journal.at(-1).choice,null)
  r=stroll(r,start+6*day+hour,'window',{sky:'rain',motif:'rain'})
  assert.equal(r.mind.journal.at(-1).choice,null)
  r=stroll(r,start+7*day,'watch',{},day)
  r=stroll(r,start+8*day+hour,'window',{sky:'rain',motif:'rain'})
  assert.equal(r.mind.journal.at(-1).choice,null)
  assert.equal(who(r).spark,null)
  assert.deepEqual(r.leisure,emptyLeisure())
  assert.equal(r.state.days.length,5)
})

test('two interests compete for the same quiet time, never preempting thirst, sleep or unfinished work',()=>{
  let r=stroll(stroll(bare(),start),start+day)
  const p=who(r)
  const make=()=>createDirector(()=>0,()=>({personal:p}))
  assert.equal(make().priority({hour:23,night:true},'rest').id,'sleep')
  assert(!make().choose({hour:23,night:true},'sleep').practice)
  assert(!make().choose(sky,'read').practice)
  const thirsty=make()
  thirsty.restore({kind:'think',at:r.now,needs:[65,99,50,52]},r.now)
  assert.equal(thirsty.choose(sky,'watch').id,'tea')
  const tired=make()
  tired.restore({kind:'think',at:r.now,needs:[14,20,50,52]},r.now)
  assert.equal(tired.choose(sky,'watch').id,'rest')
  const midway=action(r,'garden','inspect',r.now+35000)
  assert.equal(who(midway).spark,null)
  const next=createDirector(()=>0,()=>({personal:who(midway)})).choose(sky,'inspect')
  assert.equal(next.wish.topic,'garden')
  assert(!next.practice)
  const after=attempt(r)
  assert.equal(apply(after,{type:'practice',kind:'dance',from:p.spark.from},after.now+20000,true).state,after.state)
  assert.equal(who(after).spark,null)
})

test('the same routine can sound and move differently without assigning a permanent personality',()=>{
  function history(change){
    let r=bare()
    for(let n=0;n<9;n++){
      const other=change&&n%2
      r=stroll(r,start+n*day,'watch',other?{fish:'redcap',bank:'west'}:{fish:'gold',bank:'east'})
    }
    return who(r)
  }
  const a=history(true),b=history(false)
  assert.deepEqual(a.mind,b.mind)
  assert(a.manner>.5&&b.manner<-.5)
  for(const id of ['walk','think','stretch','inspect','window','tea','rest','water','prune','read']){
    const eager=everyday(a,id,sky,'same'),quiet=everyday(b,id,sky,'same')
    assert.notEqual(eager,quiet)
    assert(!/锦鲤|画|那尾/.test(eager+quiet))
  }
  assert.match(everyday(a,'window',wet),/？/)
  assert.doesNotMatch(everyday(b,'window',wet),/？/)
  assert.equal(everyday({manner:0},'window',wet,'听雨'),'听雨')
  const plan=p=>createDirector(()=>0,()=>({personal:p})).choose(sky,'watch')
  assert.equal(plan(a).id,plan(b).id)
  assert(plan(a).pace>plan(b).pace)
  assert.equal(manner(a.character,a.leisure,a.now+day*65),0)
  assert.equal(manner(b.character,b.leisure,b.now+day*65),0)
})

test('different ordinary interests alone can change the same rainy afternoon, without a fish or a painting',t=>{
  const develop=activity=>{
    let r=bare()
    for(let d=0;d<6;d++){
      r=activity(r,start+d*day)
      if(d%2)r=attempt(r)
    }
    assert.deepEqual(r.notebook,emptyNotebook())
    const p=who(r,r.now+hour)
    return Array.from({length:100},(_,i)=>createDirector(()=>(i+.5)/100,
      ()=>({personal:p})).choose({...wet,hour:14},'read'))
  }
  const lively=develop(stroll),quiet=develop(tend)
  const atWindow=s=>s.id==='window'
  assert(lively.filter(atWindow).length<quiet.filter(atWindow).length)
  const sameDraw=lively.findIndex((s,i)=>atWindow(s)&&atWindow(quiet[i]))
  assert(sameDraw>=0)
  const a=lively[sameDraw],b=quiet[sameDraw]
  assert(a.aside&&b.aside)
  assert.match(a.reason,/雨声.*？/)
  assert.match(b.reason,/听听雨/)
  assert(a.pace>b.pace)
  assert(a.dwell<b.dwell)
  t.diagnostic([a,b].map(x=>x.reason+' '+x.dwell.toFixed(1)+'s').join(' / '))
})

test('a pause preserves the same unfinished movement and a deliberate action cancels it without history',()=>{
  const r=stroll(stroll(bare(),start),start+day)
  const motion=createMotion({random:()=>0,preferences:()=>({personal:who(r)})})
  let s
  for(let i=0;i<360;i++){
    s=motion.tick(.1,sky)
    if(s.pose==='stretch'&&s.practice&&s.age>2)break
  }
  assert.equal(s.practice.kind,'dance')
  motion.select('pause')
  assert.equal(motion.tick(100,sky).age,s.age)
  motion.resume()
  assert.equal(motion.tick(.05,sky).practice,s.practice)
  motion.select('tea')
  assert(!motion.tick(.1,sky).practice)
  assert.deepEqual(r.leisure.days,[])
  assert(who(r).spark)
})

test('a quiet pause can pick up her own words or rhythm, then leave them alone',()=>{
  const verse=attempt(tend(tend(bare(),start),start+day))
  const dance=attempt(stroll(stroll(bare(),start),start+day))
  const line=(r,id,seconds)=>everyday(who(r,r.now+1000*seconds),id,sky,'later')
  assert.equal(line(verse,'think',15),'later')
  assert(line(verse,'think',60).includes(recollection(who(verse)).slice(1).split(/[，。？]/)[0]))
  assert.match(line(dance,'rest',65),/手腕/)
  assert.equal(line(verse,'think',601),'later')
  assert.equal(line(dance,'rest',720),'later')
  assert.equal(line(verse,'rest',60),'later')
  assert.equal(line(dance,'think',60),'later')
})

test('the first return can carry a real word or the practised lead hand into an ordinary activity',()=>{
  const first=attempt(tend(tend(bare(),start),start+day))
  const r=who(first,start+day*2)
  assert.equal(echo(r).topic,'garden')
  assert(echo(r).line.includes(recollection(r).slice(1).split(/[，。？]/)[0]))
  const until=attempt(stroll(stroll(bare(),start),start+day))
  assert.equal(echo(who(until,start+day*2)),null)
  const more=attempt(stroll(stroll(until,start+day*2),start+day*3))
  const p=who(more,start+day*4),last=more.leisure.days.at(-1)
  const hint=nextPursuit(p,sky,{still:.05,thirst:.2,tired:false},'welcome',()=>.98)
  assert.equal(hint.id,'stretch')
  assert.equal(hint.lead,last.form===1?-1:1)
  assert.equal(echo(who(more,start+day*13)),null)
  const walked=stroll(more,start+day*4)
  assert.equal(echo(who(walked)),null)
  assert.deepEqual(walked.leisure,more.leisure)
  assert.equal(who(walked).spark,null)
})

test('a full season of personal practice stays bounded and cannot use the same days twice',()=>{
  let r=bare(),count=0
  for(let i=0;i<110;i++){
    r=stroll(r,start+day*i)
    if(i%2===0){
      assert.equal(who(r).spark,null)
      continue
    }
    count++
    r=attempt(r)
    assert(r.leisure.days.length<=12)
    assert(JSON.stringify(r.leisure).length<2048)
    assert(r.leisure.days.every((x,j,all)=>!j||dayAt(x.at)-dayAt(all[j-1].at)>=2))
  }
  assert.equal(count,55)
  const invalid={type:'practice',kind:'dance',from:r.leisure.days.at(-1).from}
  assert.equal(apply(r,invalid,r.now+day,true).state,r.state)
  const forgotten=apply(r,{type:'forget'},r.now+hour)
  assert.deepEqual(forgotten.leisure,emptyLeisure(forgotten.now+1))
  assert.equal(recollection(who(forgotten)),'')
  assert.equal(echo(who(forgotten)),null)
  assert.equal(who(forgotten).manner,0)
  const once=stroll(forgotten,r.now+day)
  assert.equal(who(once).spark,null)
  assert.equal(who(stroll(once,r.now+2*day)).spark.kind,'dance')
})

test('only an existing eligible matter can be completed, without client-supplied text, forms or dates',()=>{
  const r=tend(tend(bare(),start),start+day)
  const p=who(r),s=p.spark
  const e={type:'practice',kind:'verse',from:s.from,base:r.state.version}
  assert(validCommand(e))
  for(const patch of [{kind:'read'},{line:'x'},{tone:.9},{at:r.now},{form:2},{from:0.2},{base:-4},{fish:'gold'}])
    assert(!validCommand({...e,...patch}))
  assert.equal(apply(r,e,r.now+400,true).state,r.state)
  for(const patch of [{kind:'dance'},{base:0},{from:0}]){
    const late=apply(r,{...e,...patch},r.now+12000,true)
    assert.equal(late.state,r.state)
    assert.deepEqual(late.leisure,r.leisure)
  }
  assert.equal(apply(r,e,r.now+36*hour,true).state,r.state)
  const yes=attempt(r),record=yes.leisure.days[0]
  for(const bad of [{schema:5},{since:-1},{extra:'x'},{days:[record,record]},
    {days:[record,{...record,at:record.at+day,from:record.from+day}]},
    ...[{cue:'path'},{form:3},{from:-1},{kind:'dance'},{text:'x'},{at:record.from+100}].map(x=>({days:[{...record,...x}]}))])
    assert(!validLeisure({...yes.leisure,...bad}))
})

test('two entrances share an earned line, stale completions lose, a preview and manual edits stay separate',async t=>{
  let now=start
  const home=await mkdtemp(join(tmpdir(),'island-practice-')),clock=()=>now
  const a=createArchive({home,clock}),b=createArchive({home,clock})
  t.after(async()=>{a.close();b.close();await rm(home,{recursive:true,force:true})})
  const connect=db=>connectLife(e=>db.update(e),()=>{},clock)
  const one=connect(a),two=connect(b),preview=connectLife(null,()=>{},clock)
  assert(await one.sync())
  assert(await one.request({type:'read',page:0,sky:'sun'}))
  const act=(kind,began)=>({type:'pursuit',topic:'garden',kind,motif:'pond',night:false,sky:'sun',needs,began})
  for(let i=0;i<2;i++){
    now=start+i*day
    assert(await one.sync())
    assert(await one.request(act('inspect',null)))
    now+=10000
    assert(await two.sync())
    assert(await two.request(act('prune',two.mind.idea.at)))
  }
  assert(await one.sync())
  const from=two.mind.journal.at(-1).at
  const event={type:'practice',from,kind:'verse'}
  const before=one.state
  now+=14000
  assert(await one.request(event))
  assert.equal(await two.request(event),false)
  assert.equal(two.status,'ready')
  assert.equal(one.state.version,before.version+1)
  assert.equal(one.state.edit,before.edit)
  assert.equal(one.leisure.days.length,1)
  assert.deepEqual(two.leisure,one.leisure)
  assert.equal(preview.leisure.days.length,0)
  assert(await two.request({type:'next',page:0,sky:'sun'}))
  assert(await one.sync())
  assert.equal(one.state.book.page,1)
  a.close();b.close()
  const loaded=a.update({type:'sync'})
  assert.deepEqual(loaded.leisure,one.leisure)
  const db=new DatabaseSync(join(home,'xiaoyu.sqlite'))
  try{
    const rows=db.prepare('SELECT data FROM leisure WHERE id=1')
    assert.deepEqual(JSON.parse(rows.get().data),one.leisure)
    const old=db.prepare('SELECT data FROM life').get().data
    db.exec("UPDATE leisure SET data='{}'")
    assert.throws(()=>a.update({type:'reset',base:one.state.edit}),/日常记录/)
    assert.equal(rows.get().data,'{}')
    assert.equal(db.prepare('SELECT data FROM life').get().data,old)
    db.prepare('UPDATE leisure SET data=?').run(JSON.stringify(one.leisure))
  }finally{db.close()}
  const invalid=connectLife(()=>({...loaded,leisure:{...loaded.leisure,schema:2}}),()=>{},clock)
  assert.equal(await invalid.sync(),false)
  assert.equal(invalid.status,'offline')
  assert(await two.request({type:'forget'}))
  assert(await one.sync())
  assert.deepEqual(one.leisure,emptyLeisure(now+1))
  assert.equal(one.state.book.page,1)
  assert(await one.request({type:'reset'}))
  assert(await two.sync())
  assert.deepEqual(two.leisure,emptyLeisure())
})
