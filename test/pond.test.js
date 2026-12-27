import {test} from 'node:test'
import assert from 'node:assert/strict'
import {banks,createObserver,visibleFish} from '../lib/room/pond.js'
import {clear,route,places} from '../lib/room/motion.js'

const inPlace=([x,z,yaw])=>({x,z,yaw,pose:'watch',goal:'watch',mode:'auto',
  leaving:false,settle:1,wish:{topic:'paint'}})
const koi=(id,x,z)=>({id,position:{x,y:-.353,z}})
const sun={weather:'sun',night:false}
const orange=koi('orange',-1,-9)
const white=koi('redcap',-1.4,-10.4)
const yard={shoal:[white,orange],covers:[]}
const look=(obs,s,frames=8,info=sun,area=yard,dt=.1)=>{
  let answer
  for(let i=0;i<frames;i++)answer=obs.observe(s,info,area,dt)
  return answer
}

test('both sides of the bridge have a clear path from every station and back',()=>{
  for(const bank of Object.values(banks)){
    assert.ok(clear(...bank.slice(0,2),.315))
    for(const origin of [...Object.values(places),...Object.values(banks)]){
      assert.ok(route(origin,bank))
      assert.ok(route(bank,origin))
    }
  }
})

test('gaze is based on the person, the bridge, nearby leaves and the direction of the fish',()=>{
  const s=inPlace(banks.west)
  assert.ok(visibleFish(s,orange,[]))
  for(const [x,z] of [[.27,-9.55],[1.1,-9.11],[-1,-13],[-1,-6],[1,-7.5]]){
    assert.equal(visibleFish(s,koi('orange',x,z),[]),null)
  }
  assert.equal(visibleFish({...s,yaw:0},white,[]),null)
  assert.equal(visibleFish(s,orange,[{x:-.99,z:-8.86,y:-.24,r:.22}]),null)
  assert.equal(visibleFish(s,orange,[{x:-.96,z:-8.18,y:.29,r:.21}]),null)
  assert.ok(visibleFish(s,orange,[{x:-.13,z:-8.18,y:.29,r:.21}]))
  assert.equal(visibleFish(inPlace(banks.east),white,[]),null)
})

test('nearer koi wins even when another was expected, first identification persists for this visit only',()=>{
  const obs=createObserver(),s=inPlace(banks.west)
  s.wish.guess='redcap'
  const start=look(obs,s,6)
  assert.equal(start.gaze.fish,'orange')
  assert.equal(start.fish,null)
  assert.equal(look(obs,s,2).fish,'orange')
  const next=look(obs,s,10,sun,{shoal:[white],covers:[]})
  assert.equal(next.fish,'orange')
  assert.equal(next.gaze.fish,'redcap')
  assert.equal(look(obs,s,2,sun,{shoal:[],covers:[]}).gaze,null)
  s.wish={topic:'roam'}
  assert.equal(look(obs,s,1).fish,null)
  assert.equal(look(obs,s,9,sun,{shoal:[white],covers:[]}).fish,'redcap')
})

test('artificial substeps, hidden time, pause, interruption and shelter do not identify a fish',()=>{
  const obs=createObserver(),s=inPlace(banks.west)
  for(const dt of [0,1,4,600])assert.equal(look(obs,s,25,sun,yard,dt).fish,null)
  assert.equal(look(obs,s,2,sun,yard,.4).fish,null)
  for(const state of [{mode:'pause'},{pose:'walk'},{goal:'window'},{leaving:true},{settle:.998}]){
    assert.equal(look(obs,{...s,...state}),null)
    assert.equal(look(obs,s,4).fish,null)
  }
  for(const weather of ['mist','rain','snow','storm']){
    assert.equal(look(obs,s,8,{weather}),null)
    assert.equal(look(obs,s,5,{weather:'cloud'}).fish,null)
  }
  assert.equal(look(obs,s,12,{weather:'sun',night:true}),null)
  assert.equal(look(obs,{...s,mode:'watch'},35).fish,null)
  assert.equal(look(obs,{...s,wish:null},35).fish,null)
  assert.equal(look(obs,s,10).fish,'orange')
  obs.reset()
  assert.equal(look(obs,s,4).fish,null)
})
