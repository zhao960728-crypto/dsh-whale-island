import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyLife,habits} from '../lib/room/life.js'
import {advanceRoom,emptyNotebook} from '../lib/room/notebook.js'
import {emptyInterests,profile,validInterests} from '../lib/room/interests.js'
import {nextPursuit,routineLine} from '../lib/room/wishes.js'
import {createDirector} from '../lib/room/behavior.js'

const start=Date.parse('2026-09-03T08:03:00+08:00'),day=86400000,hour=3600000
const sky={weather:'sun',hour:8,night:false},rain={...sky,weather:'rain'}
const fit={still:.12,tired:false,thirst:.2}
const fresh=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),now:start})
const me=(r,t=r.now)=>profile(r.mind,r.state,t,r.notebook)
function put(r,at,action){
  const base=action.type==='pursuit'?r.state.version:r.state.edit
  const x=advanceRoom(r.state,r.mind,r.notebook,{...action,base},at)
  assert.equal(x.conflict,false,JSON.stringify(action))
  assert(validInterests(x.mind))
  return x
}
function perform(r,at,topic,{stop='watch',weather='sun',motif='pond',fish,duration=12000}={}){
  const event={type:'pursuit',topic,motif,sky:weather,night:false,needs:[72,18,45,61]}
  const kind={roam:'stretch',garden:'inspect',paint:['bud','sprout','flower'].includes(motif)?'inspect':'window'}[topic]
  const a=put(r,at,{...event,kind,began:null})
  return put(a,at+duration,{...event,kind:{roam:stop,garden:'prune',paint:'work'}[topic],began:at,
    ...(fish?{fish,bank:fish==='gold'?'east':'west'}:{})})
}
function shareOf(p,topic,info=sky){
  let hits=0
  for(let i=0;i<1000;i++){
    const x=nextPursuit(p,info,fit,'welcome',()=>(i+.5)/1000)
    if(x?.topic===topic)hits++
  }
  return hits
}
function planWalk(r,at,roll,info=sky){
  const a=put(r,at,{type:'pursuit',topic:'roam',kind:'stretch',began:null,sky:info.weather,night:false,motif:'pond',needs:[78,23,50,53]})
  const p=me(a,at+2000)
  const director=createDirector(()=>roll,()=>({personal:p}))
  return director.choose(info,'stretch')
}

test('a routine strengthens one real morning at a time, fades, changes course and never owns the whole day',()=>{
  let r=fresh()
  const counts=[]
  for(let d=0;d<6;d++){
    const at=start+day*d
    const p=me(r,at)
    counts.push(shareOf(p,'roam'))
    assert.equal(p.ritual,d<3?null:'roam')
    if(d)assert(counts[d]>counts[d-1],String(counts))
    assert.equal(me(r,at+hour*6).pattern.opening.kind,null)
    assert.match(routineLine(p),d<3?/^$/:/走/)
    r=perform(r,at,'roam')
  }
  assert(counts.at(-1)<800)
  const later=me(r,start+day*18),old=me(r,start+day*34)
  assert(shareOf(later,'roam')<counts.at(-1))
  assert.equal(old.ritual,null)
  assert.equal(old.pattern.opening.pull,0)
  const former=me(r).pattern.opening.pull
  r=perform(r,start+day*6,'garden')
  assert(me(r).pattern.opening.pull<former)
  for(const d of [7,8])r=perform(r,start+day*d,'garden')
  assert.equal(me(r).ritual,'garden')
  assert.deepEqual(habits(r.state,r.now).favorite,{})
  assert.equal(r.state.edit,0)
})

test('the same first action leads to different choices because of what followed on earlier days',()=>{
  function past(second){
    let r=fresh()
    for(let i=0;i<4;i++){
      r=perform(r,start+i*day,'paint')
      r=perform(r,start+i*day+80000,second)
      r=perform(r,start+i*day+165000,second==='garden'?'roam':'garden')
    }
    const a=perform(r,start+4*day,'paint')
    return me(a,a.now+40000)
  }
  const wander=past('roam'),tend=past('garden')
  assert.equal(wander.ritual,tend.ritual)
  assert.equal(wander.view,tend.view)
  assert.equal(wander.pattern.following.habit,'roam')
  assert.equal(tend.pattern.following.habit,'garden')
  assert.match(routineLine(wander),/画.*走/)
  assert.match(routineLine(tend),/笔.*山茶/)
  const w=shareOf(wander,'roam'),t=shareOf(tend,'roam')
  assert(w>t+380&&w<950&&t>50,[w,t])
  const pick=p=>nextPursuit(p,sky,fit,'work',()=>.5)
  assert.equal(pick(tend).topic,'garden')
  assert.equal(pick(wander).topic,'roam')
  assert.match(pick(wander).reason,/画.*走/)
  assert.equal(profile(wander.mind,wander.state,wander.now+301000).pattern.following,null)
  assert.equal(nextPursuit(wander,sky,{...fit,tired:true},'work',Math.random),null)
  assert.equal(nextPursuit(wander,sky,{...fit,thirst:1},'work',Math.random),null)
})

test('a single outing may recall an actual drawing, without announcing a habit or inventing a fish',()=>{
  let r=perform(fresh(),start,'roam',{fish:'gold'})
  r=perform(r,start+60000,'paint')
  assert.equal(r.notebook.cards.at(-1).fish,'gold')
  const a=perform(r,start+day,'roam',{fish:'orange'})
  const p=me(a,a.now+42000)
  assert.equal(p.pattern.following.habit,null)
  assert.match(routineLine(p),/金色/)
  const choice=nextPursuit(p,sky,fit,'think',()=>0)
  assert.match(choice.reason,/金色.*橘白/)
  const noFish=perform(r,start+day,'roam')
  assert(shareOf(p,'paint')>shareOf(me(noFish,noFish.now+42000),'paint')+50)
  const sunGone=nextPursuit(p,rain,fit,'think',()=>0)
  assert.equal(sunGone.id,'window')
  assert.doesNotMatch(sunGone.reason,/金色|橘白/)
  const dropped=put(a,a.now+44000,{type:'forget'})
  assert.equal(routineLine(me(dropped)),'')
  assert.equal(dropped.notebook.cards.length,1)
  const empty=perform(perform(fresh(),start,'roam'),start+60000,'paint')
  assert.doesNotMatch(routineLine(me(perform(empty,start+day,'roam'))),/金色|锦鲤|那尾/)
})

test('one voluntary route per day, a lingering favourite, real alternatives and no weather-driven habit',()=>{
  let r=fresh()
  const original=planWalk(r,start,.8)
  for(let d=0;d<4;d++){
    const at=start+d*day
    r=perform(r,at,'roam',{stop:'window'})
    r=perform(r,at+hour,'roam',{stop:'watch'})
    r=perform(r,at+2*hour,'roam',{stop:'window',weather:'rain'})
    assert.equal(me(r).view,d<2?null:'window')
    assert.equal(r.mind.journal.at(-1).choice.at,at+12000)
  }
  const at=start+4*day
  const familiar=planWalk(r,at,.8)
  assert.equal(familiar.id,original.id)
  assert(familiar.dwell>original.dwell*1.3)
  assert.equal(planWalk(r,at,.38).id,'window')
  assert.equal(planWalk(r,at,.01).id,'watch')
  assert.equal(planWalk(r,at,.01,rain).id,'window')
  assert.equal(planWalk(r,at,.8,rain).dwell,planWalk(fresh(),at,.8,rain).dwell)
  let indoor=fresh()
  for(let d=0;d<5;d++)indoor=perform(indoor,start+d*day,'roam',{stop:'window',weather:'rain'})
  assert.equal(me(indoor).pattern.place.pull,0)
  assert.doesNotMatch(routineLine(me(indoor)),/喜欢在窗/)
})

test('absences, future completions, cross-day resumptions and manual visits are not evidence of a sequence',()=>{
  let r=fresh()
  for(let d=0;d<4;d++){
    const at=start+d*day
    r=perform(r,at-12*hour,'paint',{duration:12*hour,motif:d%2?'rain':'lamp'})
    r=perform(r,at+60000,'garden')
    r=put(r,at+120000,{type:'share',kind:'watch',from:null,sky:'sun'})
  }
  const p=me(r,start+day*4)
  assert.equal(p.ritual,null)
  assert.equal(p.view,null)
  assert.equal(p.pattern.opening.pull,0)
  assert.equal(me(r,start-hour*18).pattern.opening.pull,0)
  assert.equal(habits(r.state,p.now).favorite.watch,4)
  const today=perform(r,start+day*4,'paint')
  assert.equal(me(today).pattern.following.kind,null)
  let slow=fresh()
  for(let d=0;d<4;d++){
    const at=start+d*day
    slow=perform(slow,at,'garden')
    slow=perform(slow,at+hour,'roam')
  }
  const next=perform(slow,start+day*4,'garden')
  assert.equal(me(next).pattern.following.pull,0)
})

test('forgetting starts a clean preference even on the same date and does not remove artwork or alter the book',()=>{
  let r=put(fresh(),start-60000,{type:'read',page:0,sky:'sun'})
  for(let d=0;d<4;d++){
    r=perform(r,start+d*day,'roam')
    r=perform(r,start+d*day+60000,'paint')
  }
  assert.equal(me(r).pattern.following.habit,'paint')
  const before=structuredClone(r)
  const next=put(r,r.now+60000,{type:'forget'})
  assert.deepEqual(r,before)
  assert.deepEqual(next.state.book,before.state.book)
  assert.equal(me(next).pattern.opening.pull,0)
  assert.equal(me(next).pattern.place.pull,0)
  assert.equal(me(next).pattern.following,null)
  assert.deepEqual(next.notebook.cards,before.notebook.cards)
  const again=perform(next,next.now+hour,'roam',{stop:'window'})
  assert.equal(me(again).pattern.place.kind,'window')
  assert.equal(me(again).view,null)
  assert.equal(me(again).ritual,null)
  assert.equal(again.state.edit,2)
})

test('two departures are noticed before they become a new preference, old language also fades',()=>{
  for(const prior of ['window','watch']){
    const current=prior==='window'?'watch':'window'
    let r=fresh()
    for(let i=0;i<3;i++)r=perform(r,start+day*i,'roam',{stop:prior})
    assert.equal(me(r).view,prior)
    r=perform(r,start+day*3,'roam',{stop:current})
    assert.equal(me(r).view,prior)
    r=perform(r,start+day*4,'roam',{stop:current})
    assert.equal(me(r).view,null)
    assert.match(routineLine(me(r)),prior==='window'?/窗边.*这两回.*池边/:/池边.*这两回.*窗前/)
    assert.doesNotMatch(routineLine(me(r,r.now+day*8)),/两回/)
    r=perform(r,start+day*5,'roam',{stop:current})
    assert.equal(me(r).view,current)
    assert.equal(me(r).pattern.place.changedFrom,null)
  }
})

test('another study later in the day cannot turn an overnight painting into a morning ritual',()=>{
  let r=fresh()
  for(let i=0;i<8;i++){
    const at=start+day*i
    r=perform(r,at-hour*12,'paint',{duration:12*hour,motif:i%2?'rain':'lamp'})
    r=perform(r,at+hour,'paint',{motif:'pond'})
    r=perform(r,at+5*hour,'paint',{motif:'mist'})
  }
  const p=me(r,start+day*8)
  assert.equal(p.pattern.opening.pull,0)
  assert.equal(p.ritual,null)
  assert.equal(p.mind.journal.length,8)
  assert.equal(p.notebook.cards.length,12)
})

test('a fish seen only during the sketch does not become the reason for an earlier walk',()=>{
  let r=perform(fresh(),start,'roam',{stop:'window'})
  const event={type:'pursuit',topic:'paint',sky:'sun',night:false,needs:[65,24,49,56],motif:'pond'}
  r=put(r,start+60000,{...event,kind:'watch',began:null,fish:'gold',bank:'east'})
  r=put(r,start+72000,{...event,kind:'work',began:start+60000})
  assert.equal(r.notebook.cards.at(-1).fish,'gold')
  const a=perform(r,start+day,'roam',{fish:'orange'})
  const p=me(a,a.now+42000)
  assert.doesNotMatch(routineLine(p),/金色/)
  assert.doesNotMatch(nextPursuit(p,sky,fit,'think',()=>0).reason,/金色/)
})

test('a plan started in the rain or before forgetting cannot train a preference for the window',()=>{
  for(const wet of [true,false]){
    const event={type:'pursuit',topic:'roam',motif:wet?'rain':'pond',night:false,needs:[68,22,43,58]}
    let r=put(fresh(),start,{...event,kind:'stretch',sky:wet?'rain':'sun',began:null})
    if(!wet)r=put(r,start+2000,{type:'forget'})
    r=put(r,start+13000,{...event,kind:'window',sky:'sun',began:start})
    assert.equal(me(r).pattern.place.pull,0)
    assert.equal(me(r).last.kind,'window')
    if(!wet)assert.equal(me(r).pattern.opening.pull,0)
  }
})
