import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createDirector} from '../lib/room/behavior.js'
import {createMotion} from '../lib/room/motion.js'
import {emptyLife} from '../lib/room/life.js'
import {emptyInterests,profile} from '../lib/room/interests.js'
import {advanceRoom,emptyNotebook} from '../lib/room/notebook.js'
import {emptyCharacter} from '../lib/room/character.js'
import {emptyLeisure,validLeisure} from '../lib/room/leisure.js'
import {outlook,pauseBefore,resumePlan,appetite} from '../lib/room/plans.js'
import {invitation,phrasing,recollection} from '../lib/room/voice.js'
import {remark,reflection} from '../lib/room/wishes.js'

const day=86400000,t0=Date.parse('2026-10-09T08:15:00+08:00')
const sun={hour:8.25,weather:'sun',night:false},rain={...sun,weather:'rain'}
const fresh=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),
  character:emptyCharacter(),leisure:emptyLeisure(),now:t0})
const me=(r,t=r.now)=>profile(r.mind,r.state,t,r.notebook,r.character,r.leisure)
function change(r,event,now){
  const base=['practice','pursuit'].includes(event.type)?r.state.version:r.state.edit
  const next=advanceRoom(r.state,r.mind,r.notebook,{...event,base},now,r.character,r.leisure)
  assert(!next.conflict)
  return next
}
function outing(r,d,topic='roam'){
  const at=t0+d*day
  const e={type:'pursuit',motif:'pond',topic,sky:'sun',night:false,needs:[61,36,45,52]}
  const garden=topic==='garden'
  const a=change(r,{...e,kind:garden?'inspect':'stretch',began:null},at)
  return change(a,{...e,kind:garden?'prune':'watch',began:at},at+16000)
}
function finish(r){
  const {kind,from}=me(r).spark
  return change(r,{type:'practice',kind,from},r.now+15000)
}
const needs={energy:.41,thirst:.8,still:.1,interest:.2,cheer:.51}
const tired={kind:'think',at:t0,needs:[41,80,0,65],sky:'sun'}

function rainyStop(r,d,topic,delay=0){
  const at=t0+d*day+delay
  const e={type:'pursuit',motif:'rain',topic,sky:'rain',night:false,needs:[61,36,45,52]}
  const [first,second]={roam:['stretch','window'],garden:['inspect','prune'],paint:['window','work']}[topic]
  const a=change(r,{...e,kind:first,began:null},at)
  return change(a,{...e,kind:second,began:at},at+13000)
}

test('on familiar rainy days the order of real experiences shapes what comes to mind',()=>{
  const first=rainyStop(fresh(),0,'roam')
  assert.match(remark(me(first)),/雨/)
  const again=rainyStop(first,1,'roam')
  assert.equal(remark(me(again)),'')
  assert.match(reflection(me(again)),/雨/)
  const pair=(r,d,topic,gap)=>rainyStop(rainyStop(r,d,topic),d,'roam',gap)
  const leaves=pair(again,2,'garden',60000)
  assert.match(remark(me(leaves)),/花盆|叶子/)
  const sunThenRain=rainyStop(outing(again,2,'garden'),2,'roam',60000)
  assert.equal(remark(me(sunThenRain)),'')
  const repeated=pair(leaves,3,'garden',60000)
  assert.equal(remark(me(repeated)),'')
  const study=pair(repeated,4,'paint',60000)
  assert.match(remark(me(study)),/水纹/)
  const tooLate=pair(study,5,'garden',610000)
  assert.equal(remark(me(tooLate)),'')
  const returning=me(tooLate,t0+6*day)
  assert(outlook(returning,rain,needs).familiarSky)
  assert(!outlook(returning,sun,needs).familiarSky)
  const outside=outing(tooLate,6)
  assert.match(remark(me(outside)),/池塘|水边/)
})

test('a new stage of the plant still merits a remark, routine care stays in the letter',()=>{
  let r=fresh()
  for(const [d,stage] of [/嫩叶/,/花苞/,/花开/].entries()){
    r=rainyStop(r,d,'garden')
    assert.match(remark(me(r)),stage)
  }
  r=rainyStop(rainyStop(r,3,'garden'),4,'garden')
  assert.equal(remark(me(r)),'')
  assert.match(reflection(me(r)),/山茶/)
  const dayFive=rainyStop(r,5,'roam')
  const back=rainyStop(dayFive,5,'garden',60000)
  assert.match(remark(me(back)),/窗前/)
  const washed=change(back,{type:'forget'},back.now+1000)
  assert(!outlook(me(washed,t0+6*day),rain,needs).familiarSky)
})

test('one real desire survives a rest and thirst, picking up the intended subject even after a different draw',()=>{
  const r=outing(fresh(),0,'garden')
  const before=structuredClone(r)
  let now=r.now+60000,roll=0
  const actor=createDirector(()=>roll,()=>({personal:me(r,now)}))
  actor.restore({...tired,at:now},now)
  const rest=actor.choose(sun,'welcome')
  assert.equal(rest.id,'rest')
  assert.equal(rest.later.topic,'paint')
  assert(!rest.wish)
  assert.match(rest.reason,/山茶/)
  actor.sense(30,sun,'rest',true);now+=30000
  const drink=actor.choose(sun,'rest')
  assert.equal(drink.id,'tea')
  assert.equal(drink.later.topic,'paint')
  actor.sense(6,sun,'tea',true);now+=6000
  roll=.999
  const next=actor.choose(sun,'tea')
  assert.equal(next.wish.topic,'paint')
  assert.equal(next.wish.motif,'sprout')
  assert.equal(next.id,'inspect')
  assert.deepEqual(r,before)
})

test('a short plan is conditional on the same day, history, bookmark and a still available subject',()=>{
  const r=outing(fresh(),0,'garden'),now=r.now+60000,p=me(r,now)
  const wish={topic:'paint',id:'inspect',motif:'sprout',began:null}
  const pause=pauseBefore(p,wish,'window',needs)
  assert.equal(resumePlan(me(r,now+60000),pause,'rest'),pause)
  assert.equal(resumePlan(me(r,now+300001),pause,'rest'),null)
  assert.equal(resumePlan(me(r,now-1),pause,'rest'),null)
  assert.equal(resumePlan(p,pause,'tea'),null)
  const read=change(r,{type:'read',page:0,sky:'sun'},now+1000)
  const clear=change(r,{type:'forget'},now+1000)
  const other=outing(r,.001)
  for(const q of [read,clear,other])assert.equal(resumePlan(me(q),pause,'rest'),null)
  const late=r.now+36*3600000-60000
  const ending=pauseBefore(me(r,late),wish,'think',needs)
  assert.equal(resumePlan(me(r,late+45000),ending,'rest'),null)
  const midnight=Date.parse('2026-10-09T23:59:50+08:00')
  const last=pauseBefore(me(r,midnight),wish,'think',needs)
  assert.equal(resumePlan(me(r,midnight+11000),last,'rest'),null)
})

test('manual intervention cancels a detour, pause preserves it, and the weather is checked again',()=>{
  const r=fresh()
  function actor(){
    let roll=0,now=t0
    const m=createMotion({preferences:()=>({personal:me(r,now)}),random:()=>roll})
    m.restore({...tired,needs:[42,15,0,52]},now)
    function reach(match,info=sun){
      for(let i=0;i<1400;i++){
        now+=100
        const s=m.tick(.1,info)
        if(match(s))return s
      }
      assert.fail('missing expected decision')
    }
    const s=reach(a=>a.later&&a.pose==='rest'&&a.settle===1)
    assert.equal(s.later.topic,'paint')
    roll=.98
    return {m,reach}
  }
  const a=actor()
  a.m.select('pause')
  const frozen=a.m.tick(.2,sun)
  assert.deepEqual(a.m.tick(50,rain),frozen)
  a.m.resume()
  const next=a.reach(s=>s.wish,rain)
  assert.equal(next.wish.topic,'paint')
  assert.equal(next.goal,'window')
  assert.equal(next.wish.motif,'rain')
  const b=actor()
  b.m.select('letter')
  b.reach(s=>s.pose==='letter'&&s.settle===1)
  b.m.select('auto')
  assert.equal(b.reach(s=>s.wish).wish.topic,'roam')
  const c=actor()
  c.reach(s=>s.goal==='sleep',{night:true,hour:23,weather:'sun'})
  assert.equal(c.reach(s=>s.wish).wish.topic,'roam')
  assert.deepEqual(r,fresh())
})

test('the same memories lead to different uses of free time as energy and curiosity change',t=>{
  const r=outing(fresh(),0),now=t0+day
  const sample=(energy,cheer,interest)=>{
    const tally={paint:0,roam:0,garden:0,pause:0,quiet:0}
    for(let i=0;i<300;i++){
      let seed=i*21847+1969
      const dice=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
      const d=createDirector(dice,()=>({personal:me(r,now)}))
      d.restore({...tired,at:now,needs:[energy,26,interest,cheer]},now)
      const plan=d.choose(sun,'welcome')
      tally[plan.wish?.topic??(plan.later?'pause':'quiet')]++
    }
    return tally
  }
  const eager=sample(85,84,24),absorbed=sample(85,51,97),low=sample(39,28,21)
  t.diagnostic(JSON.stringify({eager,absorbed,low}))
  assert(eager.roam>absorbed.roam)
  assert(absorbed.paint>eager.paint)
  assert(low.pause&&low.quiet>eager.quiet)
  assert.equal(low.paint+low.roam+low.garden,0)
})

test('an indoor lap remembers both the route and the pause after it, only on arrival',()=>{
  const r=fresh()
  const d=createDirector(()=>.99999,()=>({personal:me(r)}))
  const choose=()=>d.choose(sun,'read')
  const lap=choose()
  assert.equal(lap.id,'walk')
  d.sense(.1,sun,'walk',false,null,'walk')
  assert.equal(choose().id,'walk')
  d.sense(2,sun,lap.stop,true,null,'walk')
  d.sense(2,sun,'tea',true)
  const next=choose()
  assert.notEqual(next.id,'walk')
  assert.notEqual(next.id,lap.stop)
  d.sense(2,sun,'window',true)
  d.sense(2,sun,'watch',true)
  const later=choose()
  assert.equal(later.id,'walk')
  assert.equal(later.stop,'think')
  d.sense(2,sun,'think',true)
  assert.equal(choose().stop,'watch')
})

test('a stretch of walking brings on thirst sooner than sitting, with the same starting needs',()=>{
  const r=fresh()
  const after=pose=>{
    const d=createDirector(()=>0,()=>({personal:me(r)}))
    d.choose(sun,'welcome')
    d.sense(130,sun,pose,true)
    return d.needs()
  }
  const walk=after('walk'),think=after('think'),rest=after('rest')
  assert(walk[1]>think[1]&&think[1]>rest[1])
  assert(walk[0]<rest[0])
})

test('a finished look at a drawing lasts until the light or the drawing changes',()=>{
  const e={type:'pursuit',topic:'paint',motif:'pond',sky:'sun',night:false,needs:[74,15,57,66]}
  const start=change(fresh(),{...e,kind:'watch',began:null},t0)
  const art=change(start,{...e,kind:'work',began:t0},t0+18000)
  const before=structuredClone(art)
  let now=t0+360000
  const d=createDirector(()=>0,()=>({personal:me(art,now)}))
  const review=()=>d.choose(sun,'read')
  const picture=review().review
  assert.equal(picture.at,art.now)
  d.sense(1,sun,'work',false,picture)
  assert.equal(review().review.at,picture.at)
  d.sense(4,sun,'work',true,picture)
  for(const stop of ['think','window','tea']){
    d.sense(10,sun,stop,true)
    now+=10000
  }
  assert.notEqual(review().id,'work')
  assert.equal(d.choose(rain,'read').review.at,picture.at)
  d.restore(null,now)
  assert.equal(review().review.at,picture.at)
  assert.deepEqual(art,before)
})

test('enthusiasm changes with actual practice and a new subject, then fades without farming an absence',()=>{
  const once=finish(outing(outing(fresh(),0),1))
  const twice=finish(outing(outing(once,2),3))
  const l=twice.leisure
  const appetiteAt=(offset,cue='path')=>appetite(l,'dance',twice.now+offset*day,cue)
  assert(validLeisure(l))
  assert(appetiteAt(2)<0)
  assert(appetiteAt(2,'window')>appetiteAt(2))
  assert(appetiteAt(7)>0)
  assert(appetiteAt(15)<appetiteAt(7))
  assert.equal(appetiteAt(21),0)
  assert.equal(appetiteAt(-5),0)
  const during=outlook(me(twice,twice.now+2*day),sun,needs)
  const later=outlook(me(twice,twice.now+7*day),sun,needs)
  assert(during.pull.roam<later.pull.roam)
  assert(during.pauses.walk<later.pauses.walk)
  const step={kind:'dance',score:1,cue:'path'}
  assert(during.practiceNow(step)<later.practiceNow(step))
  assert(during.practiceNow(step)<during.practiceNow({...step,cue:'window'}))
  assert.equal(l.days.length,2)
  assert.equal(me(twice,twice.now+7*day).spark,null)
  const forgot=change(twice,{type:'forget'},twice.now+day)
  assert.equal(appetite(forgot.leisure,'dance',twice.now+3*day),0)
})

test('a line can bring her to the letter before the real place, but a lively afternoon can take her straight there',t=>{
  const r=finish(outing(outing(fresh(),0,'garden'),1,'garden'))
  const original=structuredClone(r),at=t0+day*2
  const decide=(cheer,interest,roll)=>{
    let now=at
    const p=()=>me(r,now)
    const d=createDirector(()=>roll,()=>({personal:p()}))
    d.restore({...tired,at,needs:[76,17,interest,cheer]},at)
    const first=d.choose(sun,'welcome')
    if(first.id!=='letter')return {first}
    d.sense(12,sun,'letter',true)
    now+=12000
    return {first,then:d.choose(sun,first.id)}
  }
  const pairs=Array.from({length:100},(_,i)=>[decide(47,93,(i+.5)/100),decide(91,25,(i+.5)/100)])
  const match=pairs.find(([a,b])=>a.first.later?.topic==='garden'&&b.first.id==='inspect'&&b.first.wish?.topic==='garden')
  assert(match)
  const [absorbed,cheerful]=match
  assert.equal(absorbed.first.later.topic,'garden')
  assert.equal(absorbed.first.id,'letter')
  assert.match(absorbed.first.reason,/花苞把一句话含在嘴里/)
  assert.equal(absorbed.then.wish.topic,'garden')
  assert.equal(absorbed.then.id,'inspect')
  assert.equal(cheerful.first.id,'inspect')
  assert.deepEqual(r,original)
  assert.equal(r.state.book,null)
  t.diagnostic(absorbed.first.reason+' → '+absorbed.then.id)
})

test('phrasing comes from a recent, completed line and is not made up for an old or single-clause sentence',()=>{
  const two=outing(outing(fresh(),0,'garden'),1,'garden')
  const grow=r=>outing(outing(r,3),4)
  const single=grow(finish(two))
  assert.equal(phrasing(me(single)),null)
  const poem=finish(outing(two,2,'garden'))
  assert.equal(phrasing(me(poem,poem.now+day)),null)
  const words=recollection(me(poem)).slice(1).split('，')[0]
  const r=grow(poem)
  const p=me(r)
  assert.equal(p.spark.kind,'dance')
  const beat=phrasing(p)
  assert.equal(beat.words,words)
  assert(invitation(p).includes(words))
  const plan=createDirector(()=>0,()=>({personal:p})).choose(sun,'watch')
  assert.equal(plan.pauseAt,beat.pause)
  assert(beat.pause>=.36&&beat.pause<=.64)
  const seventh=outing(outing(poem,8),9)
  const beforeMidnight=me(seventh,seventh.now+15*3600000)
  const nextMorning=me(seventh,seventh.now+16*3600000)
  assert.equal(nextMorning.spark.kind,'dance')
  assert.deepEqual(phrasing(beforeMidnight),beat)
  assert.equal(phrasing(nextMorning),null)
  const old=outing(outing(poem,10),11)
  assert.equal(phrasing(me(old)),null)
  const performed=finish(r)
  assert.deepEqual(performed.leisure.days[0],poem.leisure.days[0])
  assert.deepEqual(performed.notebook,emptyNotebook())
})

test('a pause she learnt dancing can carry into the next verse, without creating an extra practice',()=>{
  const first=finish(outing(outing(fresh(),0),1))
  const again=finish(outing(outing(first,2),3))
  assert.equal(again.leisure.days.at(-1).form,2)
  assert.equal(phrasing(me(again,again.now+day)),null)
  const r=outing(outing(again,4,'garden'),5,'garden')
  const p=me(r)
  assert.equal(p.spark.kind,'verse')
  assert.equal(phrasing(p).pause,.5)
  assert.match(invitation(p),/停一停/)
  assert.equal(p.leisure.days.length,2)
  assert.equal(finish(r).leisure.days.length,3)
})
