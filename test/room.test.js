import {test} from 'node:test'
import assert from 'node:assert/strict'
import {solarPosition,chinaTime,midnight,roomSky,cities,conditions} from '../lib/room/climate.js'
import {places,activities,createMotion,clear,route} from '../lib/room/motion.js'
import {createDirector,moodMotion,sheltered} from '../lib/room/behavior.js'

const noon=Date.parse('2026-12-13T12:00:00+08:00')

test('Hangzhou solar direction follows the seasonal arc and local day independently of host timezone',()=>{
  const p=solarPosition(noon)
  assert.ok(Math.abs(p.sunrise-1797115599000)<120000)
  assert.ok(Math.abs(p.sunset-1797152402000)<120000)
  assert.ok(p.altitude>36&&p.altitude<37&&p.direction[2]<0)
  assert.equal(chinaTime(midnight(noon)),'00:00')
  assert.ok(solarPosition(p.sunrise).direction[0]<0)
  assert.ok(solarPosition(p.sunset).direction[0]>0)
  assert.ok(solarPosition(midnight(noon)).altitude<0)
  const summer=solarPosition(Date.parse('2024-06-21T12:00:00+08:00'))
  assert.ok(summer.altitude>82&&summer.sunset-summer.sunrise>p.sunset-p.sunrise)
  assert.notEqual(solarPosition(noon,'nanjing').sunset,p.sunset)
})

test('city, solar presets, manual times and weather work with a fixed offline clock',()=>{
  assert.equal(Object.keys(cities).length,4)
  assert.equal(Object.keys(conditions).length,6)
  for(const city of Object.keys(cities)){
    const solar=solarPosition(noon,city)
    const sky=time=>roomSky({city,time},noon)
    assert.equal(sky('now').time,noon)
    assert.equal(sky('dawn').time,solar.sunrise+23*60000)
    assert.equal(sky('dusk').time,solar.sunset-23*60000)
    assert.equal(chinaTime(sky('day').time),'14:00')
    assert.equal(chinaTime(sky('night').time),'21:00')
    assert.ok(sky('night').pos.altitude<0)
    for(const [minute,clock] of [[0,'00:00'],[428,'07:08'],[1439,'23:59']]){
      const {time,pos}=sky(minute)
      assert.equal(chinaTime(time),clock)
      assert.ok(Math.abs(Math.hypot(...pos.direction)-1)<1e-6)
    }
    for(const weather of Object.keys(conditions)){
      const {data}=roomSky({city,weather},noon)
      assert.equal(data.type,weather)
      assert.ok(data.cloud>=0&&data.cloud<=1)
      assert.equal(data.wet>0,['snow','rain','storm'].includes(weather))
    }
  }
})

test('all stations are reachable without cutting the tea table, studio, couch or courtyard wall',()=>{
  assert.ok(!clear(-.25,.22)&&!clear(1.8,-5)&&!clear(0,-8))
  for(const a of Object.values(places))for(const b of Object.values(places)){
    let [x,z]=a
    const path=route(a,b)
    assert.ok(path)
    for(const [tx,tz] of path){
      for(let k=0;k<=125;k++)assert.ok(clear(x+(tx-x)*k/125,z+(tz-z)*k/125,.30))
      x=tx;z=tz
    }
    assert.deepEqual([x,z],b.slice(0,2))
  }
})

test('gait follows distance, turning mid-route remains continuous, pause freezes motion',()=>{
  const motion=createMotion({random:()=>.5})
  motion.select('read')
  let s=motion.tick(0)
  for(let i=0;i<160;i++){
    if(i===70)motion.select('letter')
    const next=motion.tick(1/30)
    const distance=Math.hypot(next.x-s.x,next.z-s.z)
    assert.ok(distance<.04&&clear(next.x,next.z,.3))
    assert.ok(Math.abs((next.stride-s.stride)*.31/Math.PI-distance)<.0011)
    s=next
  }
  assert.equal(s.pose,'walk')
  assert.ok(s.stride>1)
  motion.select('pause')
  assert.deepEqual(motion.tick(0),motion.tick(3600,{hour:23}))
  assert.equal(motion.resume(),'letter')
  for(let n=0;n<500;n++)s=motion.tick(1/30)
  assert.equal(s.pose,'letter')
  assert.equal(s.contact.phase,'use')
})

test('bedtime, waking and manual overrides are controlled by the room clock',()=>{
  const m=createMotion({random:()=>.5})
  const late={hour:23,night:true},early={hour:7,weather:'sun'}
  const run=(info,steps)=>{
    let s
    for(let i=0;i<steps;i++)s=m.tick(1/30,info)
    return s
  }
  assert.equal(run(late,1).goal,'sleep')
  const sleeping=run(late,30*160)
  assert.equal(sleeping.pose,'sleep')
  assert.equal(sleeping.settle,1)
  assert.equal(sleeping.mood,'tired')
  assert.equal(run(early,1).goal,'stretch')
  assert.equal(run(early,30*13).pose,'stretch')
  m.select('rest')
  assert.equal(run(late,30*25).pose,'rest')
  m.select('auto')
  assert.equal(run(late,1).goal,'sleep')
  m.select('wave')
  assert.equal(run(late,30*20).pose,'wave')
})

test('automatic plans turn indoors in bad weather and keep gentle motion',()=>{
  const director=createDirector(()=>.5)
  assert.equal(sheltered({weather:'sun'}),false)
  for(const weather of ['rain','snow','storm']){
    const info={hour:15,weather}
    assert.equal(sheltered(info),true)
    assert.equal(director.priority(info,'watch').id,'window')
    const choice=director.choose(info,'tea',['watch','water','window'])
    assert.equal(choice.id,'window')
    assert.ok(activities[choice.id]&&choice.reason)
  }
  for(const mood of ['calm','happy','focused','tired']){
    const dyn=moodMotion(mood)
    assert.ok(Object.values(dyn).every(v=>Number.isFinite(v)&&v>0))
  }
  assert.deepEqual(moodMotion('unknown'),moodMotion('calm'))
})
