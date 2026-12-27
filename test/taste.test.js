import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createArchive} from '../lib/archive.js'
import {emptyLife} from '../lib/room/life.js'
import {emptyInterests,profile,validInterests} from '../lib/room/interests.js'
import {emptyCharacter} from '../lib/room/character.js'
import {emptyLeisure,preferencesFor,validLeisure} from '../lib/room/leisure.js'
import {advanceRoom,emptyNotebook,validCommand} from '../lib/room/notebook.js'
import {onReturn,consistentDraft} from '../lib/room/hope.js'
import {outlook} from '../lib/room/plans.js'
import {nextPursuit,remark,reflection} from '../lib/room/wishes.js'
import {createDirector} from '../lib/room/behavior.js'
import {thread,recollection} from '../lib/room/voice.js'

const at=d=>Date.parse('2026-09-03T08:10:00+08:00')+d*86400000
const sun={hour:8,weather:'sun',night:false},rain={...sun,weather:'rain'}
const needs={energy:.78,thirst:.23,interest:.53,cheer:.57,still:.17}
const fresh=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),
  character:emptyCharacter(),leisure:emptyLeisure(),hope:null,draft:null,now:at(0)})
const me=(r,t=r.now)=>profile(r.mind,r.state,t,r.notebook,r.character,r.leisure,r.hope,r.draft)
const act=(r,e,t)=>advanceRoom(r.state,r.mind,r.notebook,e,t,r.character,r.leisure,r.hope,r.draft)
const event=(topic,kind,began=null,sky='sun')=>({type:'pursuit',topic,kind,began,sky,night:false,
  motif:sky==='sun'?'pond':sky,needs:[78,23,53,57]})
function step(r,e,t,send=act){
  const done=send(r,{...e,base:r.state.version},t)
  assert(!done.conflict,JSON.stringify(e))
  assert(!done.draft||consistentDraft(done.draft,done.hope,done.leisure,done.mind))
  return done
}
function stop(r,d,kind,sky='sun',send,elapsed=12000){
  const care=['prune','water'].includes(kind)
  const topic=care?'garden':'roam'
  const half=step(r,event(topic,care?'inspect':'stretch',null,sky),at(d),send)
  return step(half,event(topic,kind,at(d),sky),at(d)+elapsed,send)
}
function finish(r,send){
  const {kind,from,draft}=me(r).spark
  return step(r,{type:'practice',kind,from,...draft!=null&&{draft}},r.now+15000,send)
}
function mist(r=fresh(),send){
  const garden=(s,d)=>stop(s,d,'prune','sun',send)
  const bud=finish(garden(garden(r,0),1),send)
  return stop(garden(bud,2),3,'window','mist',send)
}
const rolls=Array.from({length:400},(_,i)=>(i+.5)/400)
const wish=(p,x,info=sun)=>nextPursuit(p,info,{...needs,day:outlook(p,info,needs)},'think',()=>x)
const count=(p,pick)=>rolls.filter(x=>pick(wish(p,x))).length
const chance=(p,x)=>createDirector(()=>x,()=>({personal:p})).choose(sun,'welcome')
const neutral={verse:0,dance:0}

// A pre-existing sequence of finished lines with no associated long-term
// thought. All three ways of writing about the pane have already been used.
function pastWindows(r){
  const earlier=[-7,-5,-3,-1].map(d=>({at:at(d)+12000,observed:at(d),times:[at(d)+12000],
    topic:'roam',kind:'window',motif:d===-1?'mist':'pond',choice:{at:at(d)+12000,kind:'window'}}))
  const written=earlier.map((x,i)=>({kind:'verse',at:x.at+15000,from:x.at,
    cue:i===3?'mist':'pane',form:i===3?1:i}))
  const mind={...r.mind,journal:[...earlier,...r.mind.journal]}
  const leisure={...r.leisure,days:[...written,...r.leisure.days]}
  assert(validInterests(mind)&&validLeisure(leisure))
  return {...r,mind,leisure}
}

test('the same words can come together in different places. Real outcomes govern later choices',t=>{
  const start=mist(),garden=stop(start,4,'prune'),window=stop(start,4,'window')
  assert.deepEqual(me(start).taste,neutral)
  for(const r of [garden,window]){
    assert.deepEqual(me(r).taste,neutral)
    const {from,kind,draft}=me(r).spark
    const e={type:'practice',from,kind,draft,base:r.state.version}
    assert(act(r,e,r.now+500).conflict)
    assert(!validCommand({...e,taste:{verse:1}}))
  }
  const near=finish(garden),far=finish(window)
  assert.equal(recollection(me(near)),recollection(me(far)))
  assert.equal(near.leisure.days.at(-1).cue,'mist')
  assert(me(near).taste.verse>.32)
  assert.deepEqual(me(far).taste,neutral)
  const p=me(near,at(5)),without={...p,taste:neutral}
  const visits=v=>count(v,w=>w.topic==='garden')
  assert(visits(p)>visits(without)&&visits(p)<400)
  assert(me(near,at(9)).taste.verse<p.taste.verse)
  assert.deepEqual(me(near,at(25)).taste,neutral)
  assert.deepEqual(me(near,near.now-1).taste,neutral)
  assert.deepEqual(preferencesFor({...near.mind,journal:[]},near.leisure,near.now),neutral)
  t.diagnostic('garden choices without / with the two real occasions '+visits(without)+' / '+visits(p))
})

test('a different history changes the question after the very same dance',t=>{
  const firstLine=finish(stop(stop(fresh(),0,'prune'),1,'prune'))
  const walk=step(stop(firstLine,2,'prune'),event('roam','stretch'),at(3))
  const pond=step(walk,{...event('roam','watch',walk.now),fish:'gold',bank:'east'},walk.now+12000)
  let r=finish(stop(stop(pond,4,'window','mist'),5,'prune'))
  r=finish(stop(stop(r,6,'watch'),7,'watch'))
  assert.equal(r.leisure.days.at(-1).kind,'dance')
  const first=stop(r,8,'watch')
  const old=onReturn(r.hope,r.leisure,first.mind.journal.at(-1))
  assert.equal(old.aim,'window')
  assert.equal(first.hope.source,r.now)
  assert.equal(first.hope.aim,'garden')
  assert(me(first).taste.verse>.32)
  assert.match(thread(me(first)),/山茶旁更容易/)
  t.diagnostic('last subject alone '+old.aim+', remembered places '+first.hope.aim+' '+thread(me(first)))
  const fixed=me(first,at(17))
  assert(fixed.taste.verse<me(first).taste.verse)
  assert.equal(fixed.hope.aim,first.hope.aim)
})

test('two different dances can favour a real stop. New results weaken and reverse that pull',t=>{
  const movement=finish(stop(stop(fresh(),0,'watch'),1,'watch'))
  const r=finish(stop(stop(movement,9,'watch'),10,'watch'))
  assert.equal(r.leisure.days.at(-1).kind,'dance')
  assert(me(r).taste.dance>.32)
  const begun=step(r,event('roam','stretch',null,'mist'),at(11))
  const p=me(begun,begun.now+5000)
  const n=q=>rolls.filter(x=>wish(q,x,{...sun,weather:'mist'}).id==='watch').length
  const no={...p,taste:neutral}
  assert(n(p)>n(no)&&n(p)<400)
  assert(rolls.every(x=>wish(p,x,rain).id==='window'))
  const based=finish(stop(stop(stop(r,11,'window'),12,'prune'),13,'window'))
  const done=finish(stop(stop(based,14,'watch'),15,'window'))
  assert.equal(done.leisure.days.at(-1).kind,'dance')
  assert(me(done).taste.dance<me(r).taste.dance)
  const next=finish(stop(stop(done,16,'watch'),17,'window'))
  assert(me(next).taste.dance<0)
  t.diagnostic('pond choices on the same walk '+n(no)+' / '+n(p))
})

test('a dull return can suggest another route, a string of them can be left alone until a fresh detail',t=>{
  const start=mist(),again=stop(start,4,'window'),p=me(again,again.now+50000)
  assert.equal(p.rethink.other,'garden')
  assert.equal(p.rethink.pause,false)
  assert.match(thread(p),/花苞.*雾.*山茶/)
  assert.equal(outlook(p,sun,needs).returning,'garden')
  assert.equal(outlook(p,sun,{...needs,energy:.24}).returning,null)
  const ordinary={...p,rethink:null}
  const visits=v=>count(v,w=>w.topic==='garden')
  assert(visits(p)>visits(ordinary)&&visits(p)<400)
  const actions=v=>rolls.filter(x=>chance(v,x).practice?.kind==='verse').length
  assert(actions(p)>0&&actions(p)<actions(ordinary))
  const wait=stop(again,5,'window'),q=me(wait)
  assert(q.spark&&q.rethink.pause)
  assert.match(thread(q),/雾.*先留半句/)
  assert.equal(actions(q),0)
  assert.equal(outlook(q,sun,needs).returning,null)
  assert.equal(wait.hope.finished,null)
  assert.equal(wait.draft.at,start.draft.at)
  const later=stop(wait,6,'window')
  assert(me(later).rethink.pause&&!me(later).rethink.justPaused)
  const freshAir=stop(later,7,'water')
  assert(!me(freshAir).rethink)
  assert.equal(chance(me(freshAir),0).practice.draft,start.draft.at)
  const done=finish(freshAir)
  assert.equal(done.hope.finished,done.now)
  assert.match(recollection(me(done)),/雾/)
  t.diagnostic('garden after same view '+visits(ordinary)+' / '+visits(p)+', writing '+actions(ordinary)+' / '+actions(p)+' / '+actions(q))
  t.diagnostic(thread(p)+' '+thread(q)+' '+thread(me(done)))
})

test('a repeated gesture can move to a different stop. Night, shelter and time away are not failed attempts',()=>{
  const first=finish(stop(stop(fresh(),0,'prune'),1,'prune'))
  const turn=finish(stop(stop(stop(first,2,'prune'),3,'watch'),4,'watch'))
  const draft=stop(turn,5,'watch')
  const same=stop(draft,6,'watch')
  assert.equal(me(same).rethink.other,'window')
  assert.match(thread(me(same)),/池边.*窗前/)
  assert.equal(outlook(me(same,at(7)),sun,needs).returning,'window')
  assert.equal(outlook(me(same,at(7)),rain,needs).returning,null)
  const pause=stop(same,7,'watch')
  assert(me(pause).rethink.pause)
  assert(!chance(me(pause),0).practice)
  const resumed=stop(pause,8,'window')
  assert(!me(resumed).rethink)
  assert.equal(finish(resumed).hope.finished,resumed.now+15000)
  const fragment=mist()
  for(const r of [stop(fragment,4,'window','rain'),stop(fragment,4,'window','sun',act,300000),
    stop(fragment,3.3,'watch'),step(fragment,event('roam','stretch'),at(4))]){
    assert(!me(r).rethink)
    assert.deepEqual(me(r).taste,neutral)
  }
  const before=structuredClone(same)
  for(let i=0;i<100;i++){
    const r=act(same,{type:'sync'},at(12))
    assert.deepEqual(me(r).rethink,me(same).rethink)
    assert.equal(r.state,same.state)
    assert.equal(r.leisure,same.leisure)
  }
  assert.deepEqual(before,same)
  assert(!me(same,at(22)).rethink)
})

test('a place that used to help earns more patience. A new detail can still matter',()=>{
  const open=mist()
  const returns=r=>stop(stop(r,4,'window'),5,'window')
  const patient=returns(pastWindows(open))
  const plain=returns(open)
  assert.deepEqual(patient.draft,plain.draft)
  assert(me(plain).rethink.pause)
  assert(!me(patient).rethink.pause&&me(patient).taste.verse<-.32)
  assert(chance(me(patient),0).practice)
  assert(!chance(me(plain),0).practice)
  assert(!me(patient,at(12)).rethink.pause)
  const waiting=stop(patient,6,'window')
  assert(me(waiting).rethink.justPaused)
  const next=stop(waiting,7,'prune')
  assert(!me(next).rethink)
  assert.equal(me(next).spark.draft,open.draft.at)
  const same=stop(plain,5.25,'watch')
  assert.deepEqual(me(same).rethink,me(plain).rethink)
  const night=step(plain,event('roam','stretch'),at(6))
  const shelter=step(night,{...event('roam','window',night.now),night:true},night.now+12000)
  assert.deepEqual(me(shelter).rethink,me(plain).rethink)
})

test('no unused phrasing is a real obstacle. She can try a movement without inventing a line',t=>{
  const first=finish(stop(stop(fresh(),0,'prune'),1,'prune'))
  const before=pastWindows(stop(first,2,'prune'))
  const blocked=stop(before,3,'window')
  assert(!blocked.draft&&!blocked.hope.finished)
  assert.equal(blocked.leisure,before.leisure)
  const p=me(blocked,at(4))
  assert.equal(p.rethink.other,'watch')
  assert.equal(outlook(p,sun,needs).returning,'watch')
  assert.equal(outlook(p,rain,needs).returning,null)
  assert.match(thread(p),/写法.*池边/)
  const half=step(blocked,event('roam','stretch'),at(4))
  const walking=me(half,half.now+5000)
  const n=v=>count(v,w=>w.id==='watch')
  assert(n(walking)>n({...walking,rethink:null}))
  const turn=finish(stop(blocked,4,'watch'))
  assert.equal(turn.leisure.days.at(-1).kind,'dance')
  assert.equal(turn.hope.changed,turn.now)
  assert(!turn.hope.finished)
  t.diagnostic(thread(p)+' '+thread(me(turn)))
})

test('alternating routine care can stay in the letter without another announcement',()=>{
  let r=fresh()
  for(let d=0;d<6;d++)r=stop(r,d,d%2?'water':'prune')
  assert.equal(remark(me(r)),'')
  assert.match(reflection(me(r)),/山茶/)
  const later=stop(r,11,'water')
  assert.match(remark(me(later)),/山茶/)
})

test('both rooms read one decision, one accepted outcome, and the same blank slate after forgetting',async t=>{
  const home=await mkdtemp(join(tmpdir(),'whale-taste-'))
  let now=at(0)
  const open=()=>createArchive({home,clock:()=>now})
  const a=open(),b=open()
  t.after(async()=>{a.close();b.close();await rm(home,{recursive:true,force:true})})
  const call=db=>(r,e,time)=>{now=time;return db.update(e)}
  const read=db=>db.update({type:'sync'})
  const start=mist(read(a),call(a))
  const waiting=stop(stop(start,4,'window','sun',call(b)),5,'window','sun',call(a))
  a.close()
  assert(me(waiting).rethink.pause)
  assert.deepEqual(me(read(a)),me(read(b)))
  const ready=stop(read(b),6,'prune','sun',call(b))
  const {from,draft,kind}=me(ready).spark
  const winner=finish(ready,call(a))
  const stale={type:'practice',base:ready.state.version,from,draft,kind}
  assert(b.update(stale).conflict)
  assert(me(winner).taste.verse>0)
  assert.deepEqual(me(read(b)).taste,me(winner).taste)
  for(const type of ['forget','reset']){
    now+=5000
    const clear=a.update({type,base:read(a).state.edit})
    assert(!clear.conflict)
    assert(!me(clear).rethink&&!me(clear).hope)
    assert.deepEqual(me(read(b)).taste,neutral)
    assert(b.update(stale).conflict)
    assert.deepEqual(me(read(a)).taste,neutral)
  }
})
