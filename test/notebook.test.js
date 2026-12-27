import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {emptyLife,validLife} from '../lib/room/life.js'
import {emptyInterests,profile,validInterests} from '../lib/room/interests.js'
import {advanceRoom,cardFor,emptyNotebook,expectation,pairedWith,sighting,surprise,validCommand,validNotebook} from '../lib/room/notebook.js'
import {discovery,nextPursuit,reflection,wondering} from '../lib/room/wishes.js'
import {connectLife} from '../lib/room/link.js'

const day=86400000,hour=3600000
const first=Date.parse('2026-08-12T10:00:00+08:00')
const sun={weather:'sun',hour:10,night:false}
const blank=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),now:first})
const me=(o,at=o.now)=>profile(o.mind,o.state,at,o.notebook)
const choose=(p,weather=sun,r=.01)=>nextPursuit(p,weather,{still:.15,thirst:.18},'welcome',()=>r)
function command(o,kind,motif='pond',fish,topic='paint'){
  const sky=['mist','snow','rain'].includes(motif)?motif:'sun'
  return {type:'pursuit',topic,kind,motif,base:o.state.version,began:o.mind.idea?.at??null,
    sky,night:false,needs:[71,19,36,44],...fish?{fish,bank:fish==='gold'?'east':'west'}:{}}
}
function change(o,at,action){
  const before=structuredClone(o)
  const r=advanceRoom(o.state,o.mind,o.notebook,action,at)
  assert.deepEqual(o,before)
  assert.equal(r.conflict,false)
  assert.ok(validLife(r.state)&&validInterests(r.mind)&&validNotebook(r.notebook))
  return r
}
function paint(o,at,motif='pond',fish){
  const kind=['bud','flower','sprout'].includes(motif)?'inspect':motif==='pond'?'watch':'window'
  const pending=change(o,at,command(o,kind,motif,fish))
  return change(pending,at+12000,command(pending,'work',motif))
}
function walk(o,at,fish){
  const start=change(o,at,command(o,'stretch','pond',null,'roam'))
  return change(start,at+12000,command(start,'watch','pond',fish,'roam'))
}

test('only an identifiable koi at a reachable bank in a clear voluntary observation is admissible',()=>{
  const good=command(blank(),'watch','pond','gold')
  assert.ok(validCommand(good))
  for(const change of [{bank:'west'},{fish:'redcap'},{fish:'unknown'},{bank:undefined},
      {sky:'rain'},{sky:'storm'},{sky:'snow'},{sky:'mist'},{night:true},{motif:'lamp'},{motif:'rain'},
      {kind:'window'},{kind:'work',began:0},{at:first},{level:2},{type:'share'}]){
    assert.equal(validCommand({...good,...change}),false,JSON.stringify(change))
  }
  for(const bad of [{type:'sync',fish:'gold',bank:'east'}, {type:'forget',base:0,bank:'east'},
    {type:'share',base:0,kind:'watch',from:null,sky:'sun',fish:'redcap',bank:'west'}]){
    assert.equal(validCommand(bad),false)
  }
})

test('the first clear sighting of a date counts once, predictions can be disproved and change the next trip',()=>{
  let o=walk(blank(),first,'gold')
  o=paint(o,first+hour,'pond','orange')
  assert.equal(o.notebook.sightings.length,1)
  assert.equal(o.notebook.sightings[0].fish,'gold')
  assert.equal(expectation(o.notebook,0,first+day),null)
  assert.equal(discovery(me(o),o.mind.journal.at(-1).observed),'')
  o=walk(o,first+day,'gold')
  assert.equal(expectation(o.notebook,0,first+2*day),'gold')
  assert.match(wondering(me(o,first+2*day)),/金色/)
  const wish=choose(me(o,first+2*day))
  assert.equal(wish.bank,'east')
  assert.equal(wish.guess,'gold')
  assert.match(wish.reason,/金色/)
  const seen=change(o,first+2*day,{...command(o,'watch','pond','orange'),bank:'east'})
  assert.match(discovery(me(seen),seen.now),/金色.*橘白/)
  o=change(seen,seen.now+12000,command(seen,'work'))
  assert.equal(o.notebook.cards.at(-1).fish,'orange')
  assert.match(wondering(me(o)),/桥那边/)
  assert.equal(surprise(o.notebook,0,o.now).bank,'east')
  const next=me(o,first+3*day)
  assert.equal(expectation(o.notebook,0,next.now),null)
  assert.equal(choose(next).bank,'west')
  assert.equal(choose(next).guess,null)
  assert.match(choose(next).reason,/猜错/)
  assert.equal(choose(next,{weather:'rain',hour:10}).bank,undefined)
  assert.equal(choose(next,{...sun,night:true}).bank,undefined)
  assert.equal(surprise(o.notebook,0,first+10*day),null)
  o=walk(o,first+3*day,'orange')
  assert.equal(expectation(o.notebook,0,first+4*day),'orange')
  assert.equal(expectation(o.notebook,0,first+18*day),null)
  assert.equal(o.state.edit,0)
  assert.deepEqual(o.state.days,[])
  assert.equal(o.state.book,null)
})

test('three confirmations from one bank lead her to test the other side instead of reinforcing a loop',()=>{
  let o=blank()
  for(let i=0;i<3;i++)o=walk(o,first+i*day,'gold')
  assert.equal(o.notebook.sightings[2].expected,'gold')
  assert.match(discovery(me(o),o.now),/猜中/)
  const tomorrow=me(o,first+3*day)
  const w=choose(tomorrow)
  assert.equal(w.bank,'west')
  assert.equal(w.guess,null)
  assert.match(w.reason,/总站在/)
  assert.match(wondering(tomorrow),/换个地方/)
  o=walk(o,tomorrow.now,'redcap')
  const last=o.notebook.sightings.at(-1)
  assert.equal(last.contrast,'gold')
  assert.equal(last.expected,null)
  assert.match(discovery(me(o),o.now),/换到这边.*白底红斑/)
  assert.equal(surprise(o.notebook,0,o.now),null)
})

test('no sighting is invented by a missed look, a manual visit or a later encounter',()=>{
  let o=change(blank(),first,{type:'share',kind:'watch',from:null,sky:'sun',base:0})
  o=paint(o,first+day)
  o=walk(o,first+2*day)
  assert.equal(o.notebook.sightings.length,0)
  assert.equal(o.notebook.cards[0].fish,null)
  o=walk(o,first+3*day,'redcap')
  assert.equal(o.notebook.cards[0].fish,null)
  assert.equal(sighting(o.notebook,0,first+3*day),null)
  assert.equal(o.state.days.length,1)
  assert.equal(o.state.edit,1)
})

test('a clear view answers a rainy study through fog, even after resuming the drawing on another day',()=>{
  const rain=paint(blank(),first,'rain')
  const source=rain.notebook.cards.at(-1)
  const mist=paint(rain,first+day,'mist')
  assert.match(wondering(me(mist)),/倒影/)
  assert.match(choose(me(mist,first+2*day)).reason,/没有雨点/)
  const pending=change(mist,first+2*day,command(mist,'watch','pond','redcap'))
  const plan=choose(me(pending,pending.now+18*hour),{weather:'snow',hour:8})
  assert.equal(plan.id,'work')
  assert.equal(plan.card.seed,source.seed)
  assert.equal(plan.card.fish,'redcap')
  const o=change(pending,pending.now+18*hour,command(pending,'work'))
  const p=me(o),latest=cardFor(o.notebook,p.art)
  assert.deepEqual(pairedWith(o.notebook,latest),source)
  assert.equal(latest.seed,source.seed)
  assert.equal(latest.fish,'redcap')
  assert.match(reflection(p),/水纹.*红斑/)
  assert.equal(wondering(p),'')
  assert.equal(wondering(me(mist,first+9*day)),'')
  const sameDay=paint(paint(rain,first+hour,'mist'),first+2*hour,'pond')
  assert.equal(sameDay.notebook.cards[2].from,source.at)
  assert.equal(wondering(me(sameDay)),'')
})

test('the same stem connects new leaves, bud and blossom across intervening subjects',()=>{
  let o=blank()
  for(const [i,motif] of ['sprout','bud','flower'].entries()){
    const at=first+i*day
    const g=change(o,at,command(o,'inspect','pond',null,'garden'))
    o=change(g,at+12000,command(g,'water','pond',null,'garden'))
    o=paint(o,at+60000,motif)
    const card=o.notebook.cards.at(-1)
    assert.equal(card.seed,first+60000)
    if(i>0)assert.equal(pairedWith(o.notebook,card).motif,i===1?'sprout':'bud')
    if(i===1)o=paint(o,at+hour,'snow')
  }
  assert.match(reflection(me(o)),/上回还是花苞/)
  assert.equal(wondering(me(o)),'')
})

test('repeated subjects vary their composition and comments beyond day three, with bounded records',()=>{
  let o=blank(),priorLine='',priorStyle=''
  for(let d=0;d<68;d++){
    o=walk(o,first+d*day,'gold')
    o=paint(o,first+d*day+hour,'mist')
    const line=reflection(me(o)),{style,fish}=o.notebook.cards.at(-1)
    assert.notEqual(style,priorStyle)
    assert.notEqual(line,priorLine)
    assert.equal(fish,null)
    assert.doesNotMatch(line,/鱼|锦鲤/)
    priorLine=line;priorStyle=style
  }
  assert.equal(o.notebook.sightings.length,12)
  assert.equal(o.notebook.cards.length,12)
  assert.ok(JSON.stringify(o.notebook).length<4096)
})

test('a full notebook forgets old recipes without reopening an answered question or losing an unanswered one',()=>{
  for(const answered of [true,false]){
    let o=paint(blank(),first,'rain')
    const source=o.notebook.cards[0]
    if(answered)o=paint(o,first+day,'pond')
    o=paint(o,first+day+10*hour,'lamp')
    for(let d=2;d<=5;d++){
      for(const [index,motif] of ['mist','sunset','lamp'].entries()){
        o=paint(o,first+d*day+index*5*hour,motif)
        assert.equal(wondering(me(o)).includes('倒影'),!answered)
      }
    }
    assert.equal(o.notebook.cards.length,12)
    assert.ok(!o.notebook.cards.some(c=>c.motif==='pond'))
    const result=paint(o,first+6*day,'pond')
    const pair=pairedWith(result.notebook,result.notebook.cards.at(-1))
    assert.deepEqual(pair,answered?null:source)
  }
  // Earlier sunshine does not answer a later rainy study on the same date.
  const rainLater=paint(paint(blank(),first,'pond'),first+hour,'rain')
  assert.match(wondering(me(rainLater)),/倒影/)
  assert.match(wondering(me(paint(rainLater,first+hour*2,'mist'))),/倒影/)
})

test('forgetting releases a guess and a question while preserving work, resetting clears the whole notebook',()=>{
  const o=paint(walk(walk(blank(),first,'gold'),first+day,'gold'),first+2*day,'rain')
  const dropped=change(o,o.now+1000,{type:'forget',base:o.state.edit})
  assert.deepEqual(dropped.notebook.cards,o.notebook.cards)
  assert.deepEqual(dropped.notebook.sightings,[])
  assert.equal(wondering(me(dropped)),'')
  assert.equal(expectation(dropped.notebook,0,first+4*day),null)
  const next=paint(dropped,first+3*day)
  assert.equal(next.notebook.cards.at(-1).from,null)
  const reset=change(next,next.now+1000,{type:'reset',base:next.state.edit})
  assert.deepEqual(reset.notebook,emptyNotebook())
  assert.deepEqual(reset.mind,emptyInterests())
})

test('bad recipes, unexpected fields and duplicate dates cannot enter a client or replace saved data',async t=>{
  const {notebook:n}=paint(blank(),first,'pond','gold')
  for(const field of [{style:'unknown'},{at:-1},{fish:'purple'},{seed:NaN},{observed:first+20000},{level:4},{from:null,path:'file'}]){
    assert.equal(validNotebook({...n,cards:[{...n.cards[0],...field}]}),false)
  }
  assert.equal(validNotebook({...n,sightings:[...n.sightings,...n.sightings]}),false)
  assert.equal(validNotebook({...n,sightings:[{...n.sightings[0],bank:'west'}]}),false)
  assert.equal(validNotebook({...n,cards:Array(13).fill(n.cards[0])}),false)
  const home=await mkdtemp(join(tmpdir(),'whale-note-'))
  const host=createArchive({home,clock:()=>first})
  const result=host.update(command(blank(),'watch','pond','gold'))
  const db=new DatabaseSync(join(home,'xiaoyu.sqlite'))
  t.after(async()=>{db.close();host.close();await rm(home,{recursive:true,force:true})})
  db.exec("UPDATE notebook SET data='{}'")
  assert.throws(()=>host.update({type:'reset',base:0}),/观察记录/)
  assert.equal(db.prepare('SELECT data FROM notebook').get().data,'{}')
  assert.equal(db.prepare('SELECT data FROM life').get().data,JSON.stringify(result.state))
  const client=connectLife(async()=>({...result,notebook:{}}),()=>{})
  assert.equal(await client.sync(),false)
  assert.equal(client.status,'offline')
})

test('two host connections finish once, share the same recipe and cannot replay a stale observation',async t=>{
  const home=await mkdtemp(join(tmpdir(),'whale-notes-'))
  let now=first
  const clock=()=>now
  const a=createArchive({home,clock}),b=createArchive({home,clock})
  t.after(async()=>{a.close();b.close();await rm(home,{recursive:true,force:true})})
  const event=command(blank(),'watch','pond','redcap')
  const one=a.update(event)
  const collision=b.update({...event,fish:'orange'})
  assert.ok(collision.conflict)
  assert.deepEqual(collision.notebook,one.notebook)
  now+=19000
  const finish=command(one,'work')
  const done=b.update(finish)
  assert.equal(a.update(finish).conflict,true)
  assert.equal(done.notebook.cards.length,1)
  assert.equal(done.notebook.cards[0].fish,'redcap')
  a.close()
  assert.deepEqual(a.update({type:'sync'}),done)
  const clear=a.update({type:'reset',base:0})
  assert.deepEqual(clear.notebook,emptyNotebook())
  assert.equal(b.update(event).conflict,true)
  assert.deepEqual(b.update({type:'sync'}),clear)
})
