import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createMotion} from '../lib/room/motion.js'
import {createDirector} from '../lib/room/behavior.js'
import {applyEvent,emptyLife,habits} from '../lib/room/life.js'
import {connectLife} from '../lib/room/link.js'

const t0=Date.parse('2026-12-11T11:20:00+08:00')
const sun={hour:9,weather:'sun'},rain={hour:13,weather:'rain'}

test('putting down the book returns to a real voluntary movement, respecting pause and night',()=>{
  const prefer={rain:'window',preferred:'window',favorite:{window:3}}
  const actor=createMotion({random:()=>.48,preferences:()=>prefer})
  actor.select('read')
  const advance=(clock,n)=>{
    let frame
    for(let i=0;i<n;i++)frame=actor.tick(.05,clock)
    return frame
  }
  const reading=advance(rain,520)
  assert.equal(reading.pose,'read')
  assert.equal(reading.settle,1)
  actor.select('pause')
  actor.release()
  assert.equal(advance(rain,60).mode,'pause')
  assert.equal(actor.resume(),'auto')
  const first=advance(rain,1)
  assert.equal(first.leaving,true)
  assert.equal(first.goal,'window')
  assert.match(first.reason,/听听雨/)
  let reached=false
  for(let i=0;i<680&&!reached;i++){
    const f=advance(rain,1)
    reached=f.pose==='window'&&f.settle===1
  }
  assert.ok(reached)
  assert.equal(advance({hour:23,night:true,weather:'rain'},1).goal,'sleep')
  assert.equal(advance({hour:23,night:true,weather:'rain'},650).pose,'sleep')
  assert.equal(advance(sun,1).goal,'stretch')
})

test('own needs are restored briefly, relax after an absence and never imply a day together',()=>{
  const actor=createMotion()
  const saved={kind:'water',sky:'sun',needs:[32,61,90,22],at:t0}
  actor.restore(saved,t0)
  assert.deepEqual(actor.needs(),saved.needs)
  actor.restore(saved,t0+3*86400000)
  assert.deepEqual(actor.needs(),[77,26,42,54])
  actor.restore(null,t0)
  assert.deepEqual(actor.needs(),[68,24,38,51])
  const {state}=applyEvent(emptyLife(),{type:'own',kind:'water',sky:'sun',needs:saved.needs,base:0},t0)
  assert.equal(state.edit,0)
  assert.deepEqual(state.days,[])
  assert.equal(state.book,null)
  assert.equal(state.last,null)
  assert.equal(habits(state,t0).preferred,null)
})

test('snow cannot produce a false rain memory or a rain-only suggestion',()=>{
  const preferences=()=>({rain:'window',preferred:null,favorite:{}})
  let point=0
  const d=createDirector(()=>point,preferences)
  for(let i=0;i<100;i++){
    point=(i+.25)/100
    assert.doesNotMatch(d.choose({hour:14,weather:'snow'},'read').reason,/雨/)
  }
})

test('a quick switch can continue a quiet activity, without repeating a chore or overriding a person',()=>{
  function enter(kind,clock,after=12000,manual=false){
    const actor=createMotion({random:()=>.4})
    if(manual)actor.select('read')
    actor.restore({kind,needs:[55,36,22,61],at:t0,sky:'sun'},t0+after,clock)
    return actor.tick(.01,clock).goal
  }
  assert.equal(enter('window',rain),'window')
  assert.equal(enter('tea',sun),'tea')
  assert.equal(enter('tea',sun,130000),'welcome')
  assert.equal(enter('watch',rain),'welcome')
  assert.equal(enter('water',sun),'welcome')
  assert.equal(enter('sleep',sun),'welcome')
  assert.equal(enter('window',rain,7000,true),'read')
  assert.equal(enter('tea',{hour:23,weather:'sun',night:true}),'sleep')
})

test('two clients cannot revive a cleared memory or turn a shared page twice',async()=>{
  let server=emptyLife()
  const send=async e=>{
    const reply=applyEvent(server,e,t0)
    server=reply.state
    return reply
  }
  const a=connectLife(send,()=>{}),b=connectLife(send,()=>{})
  await Promise.all([a.sync(),b.sync()])
  await a.request({type:'read',page:0,sky:'rain'})
  await b.sync()
  const next={type:'next',page:0,sky:'rain'}
  assert.deepEqual(await Promise.all([a.request(next),b.request(next)]),[true,false])
  assert.equal(b.state.book.page,1)
  assert.equal(await b.request({type:'reset'}),true)
  assert.equal(await a.request({type:'share',from:1,kind:'tea',sky:'sun'}),false)
  assert.equal(a.state.book,null)
  assert.deepEqual(a.state.days,[])
  assert.deepEqual(a.state,b.state)
})

test('file preview forgets everything on reload and cannot write a real save',async()=>{
  const open=()=>connectLife(null,()=>{},()=>t0)
  const a=open()
  assert.equal(a.status,'preview')
  await a.request({type:'read',page:0,sky:'rain'})
  assert.equal(a.state.book.page,0)
  assert.deepEqual(open().state,emptyLife())
})
