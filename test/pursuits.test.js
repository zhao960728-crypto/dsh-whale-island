import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyLife,habits} from '../lib/room/life.js'
import {advance,emptyInterests,profile,motifFor,practiced} from '../lib/room/interests.js'
import {nextPursuit} from '../lib/room/wishes.js'
import {createMotion,clear,places} from '../lib/room/motion.js'
import {createDirector} from '../lib/room/behavior.js'

const t0=Date.parse('2026-06-02T08:45:00+08:00')
const sun={hour:8.75,night:false,weather:'sun'}
const storm={hour:14,night:false,weather:'storm'}
const night={hour:23,night:true,weather:'sun'}
const idle={tired:false,thirst:.25,still:.05}
const day=86400000

function room(n=.01){
  let state=emptyLife(),mind=emptyInterests(),now=t0
  const personal=()=>profile(mind,state,now)
  const preferences=()=>({...habits(state,now),personal:personal()})
  const actor=createMotion({random:()=>n,preferences})
  function step(info=sun){
    now+=50
    const s=actor.tick(.05,info)
    assert.ok(clear(s.x,s.z))
    return s
  }
  function waitFor(check,info=sun,limit=90){
    let s
    for(let i=0;i<limit*20;i++){
      s=step(info)
      if(check(s))return s
    }
    assert.fail(JSON.stringify(s))
  }
  function record(s,info=sun){
    const {topic,began,motif}=s.wish
    assert.equal(s.pose,s.goal)
    assert.equal(s.mode,'auto')
    assert.equal(s.settle,1)
    assert(s.age>=(began===null?3.7:6.2))
    const event={type:'pursuit',topic,motif,began,kind:s.pose,sky:info.weather,night:info.night,needs:actor.needs(),base:state.version}
    const result=advance(state,mind,event,now)
    assert.equal(result.conflict,false)
    mind=result.mind
    state=result.state
    return personal()
  }
  return {actor,step,record,waitFor,personal,preferences}
}
const start=s=>s.wish?.began===null&&!s.leaving&&s.pose===s.goal&&s.settle===1&&s.age>=3.7
const end=s=>s.wish?.began!=null&&!s.leaving&&s.pose===s.goal&&s.settle===1&&s.age>=6.2

test('a whole choice travels to each station before it can count, even during a turn indoors',()=>{
  for(const [roll,topic,initial,finish] of [[.01,'paint','watch','work'],[.48,'garden','inspect','water'],[.98,'roam','stretch','window']]){
    const r=room(roll)
    const first=r.waitFor(start)
    assert.equal(first.pose,initial)
    assert(Math.hypot(first.x-places[initial][0],first.z-places[initial][1])<.005)
    const {idea}=r.record(first)
    assert.equal(idea.topic,topic)
    assert.equal(r.personal().mind.journal.length,0)
    const done=r.waitFor(end)
    assert.equal(done.pose,finish)
    assert.equal(done.wish.began,idea.at)
    const p=r.record(done)
    assert.equal(p.last.topic,topic)
    assert.equal(p.idea,null)
    assert.equal(practiced(p.mind,topic),1)
    assert.equal(p.state.book,null)
    assert.deepEqual(p.state.days,[])
    assert.equal(p.state.edit,0)
  }
})

test('interrupting a study, pausing it and calling her back preserve one observation',()=>{
  const r=room(.05)
  r.record(r.waitFor(start,storm),storm)
  const s=r.waitFor(s=>s.pose==='work'&&s.settle===1,storm)
  const at=s.wish.began
  r.actor.select('pause')
  const freeze=r.step()
  for(let i=0;i<60;i++)assert.deepEqual(r.step(),freeze)
  r.actor.resume()
  r.actor.select('letter')
  const reading=r.waitFor(s=>s.pose==='letter'&&s.settle===1)
  assert.equal(reading.wish,null)
  assert.equal(r.personal().mind.journal.length,0)
  r.actor.release()
  const done=r.waitFor(end)
  assert.equal(done.pose,'work')
  assert.equal(done.wish.began,at)
  assert.equal(done.wish.motif,'rain')
  const p=r.record(done)
  assert.equal(p.last.motif,'rain')
  assert.equal(p.last.observed,at)
  assert.equal(p.mind.journal.length,1)
})

test('weather changes during approach are respected, including a sudden shower on the way to the can',()=>{
  const walk=room(.01)
  walk.waitFor(s=>s.goal==='watch'&&s.pose==='walk')
  const sheltered=walk.waitFor(start,storm)
  assert.equal(sheltered.pose,'window')
  assert.equal(sheltered.wish.topic,'paint')
  const care=room(.48)
  care.record(care.waitFor(start))
  care.waitFor(s=>s.goal==='water'&&s.age<1)
  const dry=care.waitFor(end,storm)
  assert.equal(dry.pose,'prune')
  assert.equal(dry.contact,null)
  const p=care.record(dry,storm)
  assert.equal(p.mind.watered,0)
  assert.equal(p.last.kind,'prune')
})

test('late night preempts a personal project and morning wakes her up with it still in mind',()=>{
  const r=room()
  const p=r.record(r.waitFor(start))
  const sleep=r.waitFor(s=>s.pose==='sleep'&&s.settle===1,night)
  assert.equal(sleep.wish,undefined)
  assert.equal(r.personal().idea.at,p.idea.at)
  assert.equal(r.personal().mind.journal.length,0)
  const done=r.waitFor(end,sun)
  assert.equal(done.wish.began,p.idea.at)
  assert.equal(done.pose,'work')
})

test('a new observation at the current station never inherits its old elapsed time',()=>{
  const r=room()
  r.actor.select('watch')
  r.waitFor(s=>s.pose==='watch'&&s.age>18)
  r.actor.select('auto')
  const early=r.step()
  assert.equal(early.wish.topic,'paint')
  assert.equal(early.pose,'watch')
  assert(early.age<.1)
  assert.equal(r.personal().idea,null)
  const arrival=r.waitFor(start)
  assert(arrival.age>=3.7)
})

test('a practiced time of day increases the odds without scripting her or teaching the user a preference',()=>{
  function counts(p,info,needs=idle){
    const votes={paint:0,garden:0,roam:0}
    for(let i=0;i<1000;i++){
      const choice=nextPursuit(p,info,needs,'welcome',()=>(i+.5)/1000)
      votes[choice.topic]++
    }
    return votes
  }
  const young=profile(emptyInterests(),emptyLife(),t0)
  const sunny=counts(young,sun),wet=counts(young,storm),still=counts(young,sun,{...idle,still:.95})
  assert(sunny.garden>sunny.paint)
  assert(wet.paint>wet.roam&&wet.paint>wet.garden)
  assert(still.roam>sunny.roam)
  assert.equal(nextPursuit(young,sun,{...idle,thirst:1},'welcome',Math.random),null)
  assert.equal(nextPursuit(young,sun,{...idle,tired:true},'welcome',Math.random),null)
  const entries=[1,2,3].map(d=>({topic:'roam',at:t0-day*d,observed:t0-day*d-10000,times:[t0-day*d],
    choice:{kind:'watch',at:t0-day*d},kind:'watch',motif:'pond'})).reverse()
  const old=profile({...emptyInterests(),journal:entries},emptyLife(),t0)
  const grown=counts(old,sun)
  assert(grown.roam>sunny.roam*1.5&&grown.garden>0&&grown.paint>0)
  assert.equal(habits(old.state,t0).preferred,null)
  assert.equal(old.ritual,'roam')
})

test('revisiting art is separate from a second sketch of the same scene',()=>{
  const r=room()
  r.record(r.waitFor(start))
  const p=r.record(r.waitFor(end))
  const later=profile(p.mind,p.state,p.now+360000)
  assert.equal(nextPursuit(later,sun,idle,'welcome',()=>0).topic,'garden')
  assert.equal(nextPursuit(later,storm,idle,'welcome',()=>0).topic,'paint')
  const director=createDirector(()=>0,()=>({...r.preferences(),personal:later}))
  const decision=director.choose(sun,'read')
  assert.equal(decision.id,'work')
  assert.equal(decision.review.observed,p.last.observed)
  assert.equal(decision.wish,undefined)
  assert.match(decision.reason,/画里/)
  assert.equal(later.mind.journal.length,1)
  for(const [info,motif] of [[sun,'pond'],[storm,'rain'],[night,'lamp'],[{...sun,dawn:true},'sunrise'],
    [{...sun,dusk:true},'sunset'],[{...night,weather:'snow'},'snow'],[{...sun,weather:'mist'},'mist']]){
    assert.equal(motifFor(info),motif)
  }
})
