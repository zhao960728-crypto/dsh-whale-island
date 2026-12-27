import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {connectLife} from '../lib/room/link.js'
import {emptyLife,habits} from '../lib/room/life.js'
import {emptyInterests,profile,validInterests} from '../lib/room/interests.js'
import {advanceRoom,emptyNotebook,validNotebook,pondPlan,validCommand} from '../lib/room/notebook.js'
import {emptyCharacter,validCharacter,disposition,readCharacter,subjectFor,original} from '../lib/room/character.js'
import {nextPursuit,reflection,wondering,thought} from '../lib/room/wishes.js'
import {createDirector} from '../lib/room/behavior.js'

const day=86400000,hour=3600000,first=Date.parse('2026-08-01T09:00:00+08:00')
const scene={hour:9,weather:'sun',night:false},wet={...scene,weather:'rain'}
const needs=[72,22,42,53],well={thirst:.22,still:.1,tired:false}
const page=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),character:emptyCharacter()})
const me=(x,now=x.now)=>profile(x.mind,x.state,now,x.notebook,x.character)
function act(x,event,now){
  const clone=structuredClone(x)
  const base=['pursuit','own'].includes(event.type)?x.state.version:x.state.edit
  const y=advanceRoom(x.state,x.mind,x.notebook,event.type==='sync'?event:{...event,base},now,x.character)
  assert.deepEqual(clone,x)
  assert(!y.conflict,JSON.stringify(event))
  assert(validCharacter(y.character)&&validInterests(y.mind)&&validNotebook(y.notebook))
  assert.deepEqual(readCharacter(y.character,y.mind,y.notebook),y.character)
  return y
}
function step(x,at,topic,kind,motif='pond',fish,bank='west'){
  const sky=['rain','snow','mist'].includes(motif)?motif:'sun'
  return act(x,{type:'pursuit',topic,kind,needs,sky,motif,night:motif==='lamp',
    began:x.mind.idea?.at??null,...(fish?{fish,bank}:{})},at)
}
function visit(x,at,fish,bank=fish==='gold'?'east':'west'){
  return step(step(x,at,'roam','stretch'),at+15000,'roam','watch','pond',fish,bank)
}
function sketch(x,at,motif='pond',duration=12000){
  const a=step(x,at,'paint',['pond','sunrise','sunset'].includes(motif)?'watch':'window',motif)
  return step(a,at+duration,'paint','work',motif)
}
function lived(varied,n=9){
  let r=page()
  for(let i=0;i<n;i++)r=visit(r,first+day*i,varied&&i%2?'redcap':'gold')
  return r
}

test('identical habits, actual outcomes on different shores, different decisions after the very same surprise',()=>{
  function withMistake(varied){
    let r=lived(varied,10)
    // The last three visits and the mistaken guess are the same. The
    // influence of the earlier visits is no longer a habit or fish guess.
    r=visit(r,first+day*24,'orange','west')
    r=visit(r,first+day*25,'orange','east')
    r=visit(r,first+day*26,'gold','east')
    assert.equal(r.notebook.sightings.at(-1).expected,'orange')
    return r
  }
  const varied=withMistake(true),familiar=withMistake(false)
  assert.deepEqual(varied.notebook.sightings.slice(-3),familiar.notebook.sightings.slice(-3))
  const now=first+day*27
  const a=me(varied,now),b=me(familiar,now)
  assert.deepEqual(a.pattern,b.pattern)
  assert(a.lean>.23&&b.lean<-.23)
  assert.equal(pondPlan(a.notebook,0,now,a.character).bank,'west')
  assert.equal(pondPlan(b.notebook,0,now,b.character).bank,'east')
  assert.match(wondering(a),/另一边/)
  assert.match(wondering(b),/多等/)
  function walk(r,info=scene){
    const s=step(r,now,'roam','stretch')
    return createDirector(()=>.18,()=>({personal:me(s)})).choose(info,'stretch')
  }
  const left=walk(varied),right=walk(familiar)
  assert.equal(left.wish.bank,'west')
  assert.equal(right.wish.bank,'east')
  assert(right.dwell>left.dwell)
  assert.equal(walk(varied,wet).id,'window')
  assert.equal(walk(familiar,wet).id,'window')
})

test('the same view prompts different self-chosen questions, followed by different compositions and real comparisons',()=>{
  const at=first+day*10
  const one=sketch(lived(true),at,'mist'),two=sketch(lived(false),at,'mist')
  assert.deepEqual(one.notebook.cards,two.notebook.cards)
  assert.deepEqual(me(one).pattern,me(two).pattern)
  assert.equal(me(one).intention.mode,'frame')
  assert.equal(me(two).intention.mode,'light')
  assert.match(thought(me(one)),/鱼.*芦苇/)
  assert.match(thought(me(two)),/锦鲤.*雾/)
  assert.doesNotMatch(thought(me(sketch(page(),at,'mist'))),/锦鲤|鱼/)
  for(const r of [one,two]){
    const wish=r.character.wish
    const p=me(r,at+day)
    const choice=nextPursuit(p,scene,well,'welcome',()=>0)
    assert.equal(choice.study,true)
    const started=step(r,at+day,'paint','watch')
    assert.deepEqual(started.character,r.character)
    const planned=nextPursuit(me(started,at+day+1000),scene,well,'watch',()=>0)
    const done=step(started,at+day+20000,'paint','work')
    const card=done.notebook.cards.at(-1)
    assert.deepEqual({...planned.card,at:card.at},card)
    assert.deepEqual(original(done.character,done.notebook,card),r.notebook.cards[0])
    assert.equal(card.style,wish.mode==='frame'?'reed':'open')
    assert.equal(done.character.wish.finished,card.at)
    assert.equal(wondering(me(done)), '')
    assert.equal(me(done).intention,null)
    assert.equal(original(done.character,done.notebook,r.notebook.cards[0]),null)
    assert.match(reflection(me(done)),wish.mode==='frame'?/芦苇/:/山/)
    assert.equal(done.state.edit,0)
    assert.deepEqual(done.state.days,[])
  }
})

test('the same succession of new fish is also rewarding when it comes to a place she stayed at',()=>{
  let moving=page(),staying=page()
  for(let i=0;i<9;i++){
    const fish=i%2?'orange':'redcap'
    moving=visit(moving,first+day*i,fish,i%2?'east':'west')
    staying=visit(staying,first+day*i,fish,'west')
  }
  assert.deepEqual(moving.mind,staying.mind)
  assert.deepEqual(moving.notebook.sightings.map(s=>s.fish),staying.notebook.sightings.map(s=>s.fish))
  assert(me(moving).lean>.5&&me(staying).lean<-.23)
  const a=sketch(moving,first+day*10,'mist'),b=sketch(staying,first+day*10,'mist')
  assert.equal(me(a).intention.mode,'frame')
  assert.equal(me(b).intention.mode,'light')
  assert.doesNotMatch(thought(me(b)),/记得那尾/)
})

test('her question survives other work, closing the room and an interrupted answer, without requiring the user to help',()=>{
  const at=first+10*day
  let x=sketch(lived(true),at)
  const initial=x.character.wish
  const firstCard=x.notebook.cards[0]
  x=sketch(x,at+hour,'mist')
  assert.deepEqual(x.character.wish,initial)
  assert.equal(subjectFor(x.character,x.notebook,'snow',at+2*day),null)
  assert.equal(subjectFor(x.character,x.notebook,'pond',at+hour),null)
  const p=me(x,at+day)
  const d=createDirector(()=>0,()=>({personal:p}))
  const review=d.choose(wet,'read')
  assert.equal(review.id,'work')
  assert.deepEqual(review.review.card,firstCard)
  assert.notEqual(review.review.card.at,p.art.at)
  assert.equal(nextPursuit(p,scene,{...well,tired:true},'rest',()=>0),null)
  assert.equal(nextPursuit(p,scene,{...well,thirst:.9},'work',()=>0),null)
  assert.equal(d.priority({hour:23,night:true},'work').id,'sleep')
  const seen=step(x,at+7*day-1000,'paint','watch')
  const end=step(seen,at+7*day+hour,'paint','work')
  assert.equal(end.character.wish.finished,end.now)
  assert.deepEqual(original(end.character,end.notebook,end.notebook.cards.at(-1)),firstCard)
  assert.equal(me(end).intention,null)
  assert.equal(me(x,at+8*day).intention,null)
  assert.equal(me(x,at-1).intention,null)
})

test('two real days without a change in light can change her mind once, absence and repeated sync cannot',()=>{
  let r=sketch(page(),first)
  const waiting=structuredClone(r.character.wish)
  assert.equal(waiting.mode,'light')
  for(let i=1;i<=24;i++){
    const seen=act(r,{type:'sync'},first+i*4*hour)
    assert.deepEqual(seen.character.wish,waiting)
    assert.equal(seen.character.days.length,0)
  }
  r=sketch(r,first+day)
  assert.deepEqual(r.character.wish,waiting)
  r=sketch(r,first+2*day)
  assert.equal(r.character.wish.changed,r.now)
  assert.equal(r.character.wish.mode,'frame')
  assert.match(wondering(me(r)),/天色总也没换/)
  assert.equal(original(r.character,r.notebook,r.notebook.cards.at(-1)),null)
  const next=sketch(r,first+3*day)
  assert.equal(next.character.wish.finished,next.now)
  assert.equal(next.character.wish.changed,r.now)
  assert.equal(next.character.wish.from,waiting.from)
  assert.equal(next.notebook.cards.at(-1).style,'reed')
  assert.equal(next.character.days.at(-1).why,'newAngle')
  assert(me(next).lean>me(r).lean)
})

test('self-directed learning is capped per calendar day and responds slowly to contrary experiences',()=>{
  let r=lived(false,9)
  const familiar=me(r).lean
  assert(familiar<-.6)
  const neutral=me(r,r.now+day*65)
  assert.equal(neutral.lean,0)
  assert.equal(disposition(r.character,first-1),0)
  const dayNine=visit(r,first+9*day,'redcap')
  assert(me(dayNine).lean<0&&me(dayNine).lean>familiar)
  r=dayNine
  for(let d=10;d<90;d++){
    const at=first+d*day
    r=visit(r,at,d%2?'redcap':'gold')
    const before=r.character.days
    r=visit(r,at+hour,'orange')
    assert.deepEqual(r.character.days,before)
    assert(r.character.days.length<=24)
  }
  assert(me(r).lean>.75)
  assert.equal(r.character.days.length,24)
  assert(JSON.stringify(r.character).length<2048)
  assert.deepEqual(habits(r.state,r.now).favorite,{})
  assert.equal(r.state.book,null)
})

test('a finished thought is left alone when the same snow returns a few days later',()=>{
  const firstSnow=sketch(page(),first,'snow')
  const answer=sketch(firstSnow,first+day,'mist')
  const done=answer.character.wish
  assert.equal(done.finished,answer.now)
  assert.equal(done.motif,'snow')
  let r=visit(answer,first+day*5,'gold')
  r=sketch(r,first+day*5+hour,'snow')
  assert.deepEqual(r.character.wish,done)
  assert.equal(me(r).intention,null)
  r=visit(r,first+day*6,'redcap')
  r=sketch(r,first+day*6+hour,'sunset')
  assert.equal(r.character.wish.motif,'sunset')
  assert.equal(r.character.wish.from,r.now)
})

test('waiting for clear days can turn into a change of light, even with a full sketchbook',()=>{
  let r=sketch(lived(true),first+day*10,'pond')
  const card=r.notebook.cards.at(-1)
  assert.equal(r.character.wish.mode,'frame')
  // Twelve later sketches. Neither a shelter break nor a new
  // date alone should switch the question or evict the source drawing.
  for(let d=10;d<=12;d++){
    const scenes=['mist','snow','rain','lamp']
    if(d===10)scenes.push('sunrise','sunset')
    for(const [i,motif] of scenes.entries()){
      r=sketch(r,first+day*d+hour*(i+1),motif)
      if(d<12)assert.equal(r.character.wish.changed,null)
      if(r.character.wish.changed)break
    }
  }
  const changed=r.character.wish.changed
  assert.equal(changed,r.now)
  assert.equal(r.character.wish.mode,'light')
  assert.match(wondering(me(r)),/不等晴天/)
  r=sketch(r,r.now+hour,'snow')
  assert.equal(r.notebook.cards.length,12)
  assert.equal(r.notebook.cards[0].at,card.at)
  assert.equal(r.notebook.cards[1].motif,'snow')
  assert.equal(r.character.wish.finished,r.now)
  assert.equal(r.character.wish.changed,changed)
  assert.equal(r.character.days.at(-1).why,'keptView')
  assert(me(r).lean<disposition(r.character,changed))
  assert.deepEqual(original(r.character,r.notebook,r.notebook.cards.at(-1)),card)
})

test('a manual invitation, compulsory shelter, unfinished idea or automatic overnight continuation cannot create a trait',()=>{
  let r=page()
  for(let i=0;i<6;i++){
    const t=first+day*i
    r=act(r,{type:'share',kind:'watch',sky:'sun',from:null},t)
    r=step(r,t+10000,'roam','stretch','rain')
    r=step(r,t+25000,'roam','window','rain')
  }
  assert.deepEqual(r.character.days,[])
  const pending=step(r,first+day*7,'paint','window','lamp')
  assert.equal(pending.character.wish,null)
  const done=step(pending,first+day*8,'paint','work','lamp')
  assert.equal(me(done).lean,0)
  const rain=sketch(page(),first,'rain')
  const cleared=sketch(rain,first+day,'pond')
  assert.equal(cleared.notebook.cards.at(-1).from,rain.now)
  assert.deepEqual(cleared.character.days,[])
  const continued=sketch(rain,first+day,'pond',day)
  assert.equal(continued.notebook.cards.at(-1).from,rain.now)
  assert.deepEqual(continued.character.days,[])
  assert.equal(habits(done.state,done.now).favorite.watch,6)
  assert.equal(me(done).view,null)
})

test('letting go preserves the painting and a current action without reviving a former plan',()=>{
  const base=sketch(lived(true),first+10*day)
  const a=step(base,first+day*11,'paint','watch')
  const b=act(a,{type:'forget'},a.now+2000)
  assert.deepEqual(b.mind.idea,a.mind.idea)
  assert.deepEqual(b.notebook.cards,base.notebook.cards)
  assert.deepEqual(b.character,emptyCharacter(b.now+1))
  const end=step(b,b.now+5000,'paint','work')
  assert.equal(end.character.wish,null)
  assert.equal(end.character.days.length,0)
  assert.equal(me(end).lean,0)
  assert.equal(original(end.character,end.notebook,end.notebook.cards.at(-1)),null)
  const reset=act(end,{type:'reset'},end.now+10)
  assert.deepEqual(reset.character,emptyCharacter())
  assert.deepEqual(reset.notebook,emptyNotebook())
})

test('a legacy second walk in the same morning can supply the first clear observation once',()=>{
  const a=step(step(page(),first,'roam','stretch'),first+15000,'roam','watch')
  const b=visit(a,first+hour,'gold')
  assert.deepEqual(a.character.days,[])
  assert.equal(a.character.anchor,b.character.anchor)
  const recovered=readCharacter(a.character,b.mind,b.notebook)
  assert.deepEqual(recovered,b.character)
  assert.equal(readCharacter(recovered,b.mind,b.notebook),recovered)
  assert.equal(recovered.days[0].why,'firstLook')
})

test('two rooms can take turns on one idea, a stale answer cannot count twice, previews stay local',async t=>{
  const home=await mkdtemp(join(tmpdir(),'whale-two-rooms-'))
  let at=first
  const clock=()=>at
  const archives=[createArchive({home,clock}),createArchive({home,clock})]
  t.after(async()=>{for(const a of archives)a.close();await rm(home,{recursive:true,force:true})})
  const connect=a=>connectLife(e=>a.update(e),()=>{},clock)
  const [a,b]=archives.map(connect)
  const preview=connectLife(null,()=>{},clock)
  const start={type:'pursuit',topic:'paint',kind:'window',began:null,motif:'mist',sky:'mist',night:false,needs}
  assert(await a.sync())
  assert(await a.request(start))
  assert(await b.sync())
  at+=15000
  const finish={...start,kind:'work',began:first}
  assert(await b.request(finish))
  assert.equal(await a.request(finish),false)
  assert.deepEqual(a.character,b.character)
  assert.equal(a.character.wish.from,at)
  assert.equal(a.notebook.cards.length,1)
  archives.forEach(a=>a.close())
  at+=day
  const reopened=connect(archives[0])
  assert(await reopened.sync())
  assert.deepEqual(reopened.character,b.character)
  const water={...start,kind:'watch',motif:'pond',sky:'sun',fish:'gold',bank:'east'}
  assert(await reopened.request(water))
  assert(await b.sync())
  const answer={...finish,sky:'sun',motif:'pond',began:at}
  at+=15000
  assert(await b.request(answer))
  assert.equal(await reopened.request(answer),false)
  assert.equal(reopened.character.wish.finished,at)
  assert.equal(reopened.character.days.length,1)
  assert.equal(reopened.notebook.cards.length,2)
  assert.deepEqual(reopened.character,b.character)
  assert.deepEqual(original(reopened.character,reopened.notebook,b.notebook.cards[1]),a.notebook.cards[0])
  assert.equal(preview.character.wish,null)
  assert(await preview.request(start))
  at+=10000
  assert(await preview.request({...finish,began:at-10000}))
  assert.equal(preview.character.wish.from,at)
  assert(await b.request({type:'forget'}))
  assert(await reopened.sync())
  assert.equal(reopened.character.wish,null)
  assert.equal(reopened.character.days.length,0)
  assert.equal(reopened.notebook.cards.length,2)
  assert.equal(preview.notebook.cards.length,1)
  assert.equal(preview.character.wish.from,at)
})

test('clients can neither submit a personality nor silently replace a damaged or unknown character record',async t=>{
  const x=sketch(lived(true),first+10*day)
  const c=x.character
  for(const patch of [{schema:2},{since:-1},{label:'test'},{days:[...c.days,c.days.at(-1)]},
      {days:[{at:first,why:'happy'}]},{days:[{at:first,why:'toString'}]},
      {wish:{...c.wish,mode:'user'}},{wish:{...c.wish,motif:'bud'}},
      {wish:{...c.wish,changed:c.wish.from+hour}},{wish:{...c.wish,finished:c.wish.from+10*day}},
      {wish:{...c.wish,finished:c.wish.from}},{wish:{...c.wish,changed:-1}}]){
    assert.equal(validCharacter({...c,...patch}),false)
  }
  assert.equal(validCommand({type:'sync',character:c}),false)
  const link=connectLife(async()=>({...x,character:{...c,schema:2}}),()=>{})
  assert.equal(await link.sync(),false)
  assert.equal(link.status,'offline')
  const home=await mkdtemp(join(tmpdir(),'whale-character-'))
  const archive=createArchive({home,clock:()=>first})
  archive.update({type:'read',base:0,sky:'sun',page:0})
  const db=new DatabaseSync(join(home,'xiaoyu.sqlite'))
  t.after(async()=>{db.close();archive.close();await rm(home,{recursive:true,force:true})})
  const before=db.prepare('SELECT data FROM life').get().data
  db.exec("UPDATE character_memory SET data='{}'")
  assert.throws(()=>archive.update({type:'reset',base:1}),/个人记忆/)
  assert.equal(db.prepare('SELECT data FROM life').get().data,before)
  assert.equal(db.prepare('SELECT data FROM character_memory').get().data,'{}')
})
