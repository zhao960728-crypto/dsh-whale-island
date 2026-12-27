import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../lib/room/three.js'
import {xiaoyu} from '../lib/room/xiaoyu.js'
import {batch,buildTools} from '../lib/room/build.js'
import {createMotion,places,docks,activities} from '../lib/room/motion.js'
import {practiceLength} from '../lib/room/leisure.js'

const step=1/30
function advance(m,until,onFrame=()=>{}){
  for(let i=0;i<1400;i++){
    const s=m.tick(step)
    onFrame(s)
    if(until(s))return s
  }
  assert.fail('activity did not settle')
}

test('interruptions release the current object at its own dock before walking, even across pause',()=>{
  const ids=Object.keys(docks)
  for(const [j,id] of ids.entries())for(const progress of [.23,.38,.56,.81,1]){
    const m=createMotion()
    m.select(id)
    const before=advance(m,s=>s.pose===id&&s.settle>=progress)
    const next=ids[(j+1)%ids.length]
    m.select(next)
    const first=m.tick(step)
    assert.equal(first.contact.phase,'return')
    assert.ok(first.settle<before.settle)
    m.select('pause')
    const paused=m.tick(step)
    assert.deepEqual(m.tick(600,{hour:23}),paused)
    assert.equal(m.resume(),next)
    let prev=first.settle
    const released=advance(m,s=>s.settle===0,s=>{
      assert.equal(s.pose,id)
      assert.equal(s.speed,0)
      assert.deepEqual([s.x,s.z],places[id].slice(0,2))
      assert.ok(s.settle<prev)
      prev=s.settle
    })
    assert.equal(released.contact.lift,0)
    assert.equal(released.contact.grip,0)
    advance(m,s=>s.pose===next&&s.settle===1)
  }
})

test('automatic visits include every prop, space out watering and respect manual selections',()=>{
  let seed=211
  const m=createMotion({random:()=>((seed=seed*16807%2147483647)/2147483647)}),seen=new Set()
  let lastWater=-Infinity,previous
  for(let i=0;i<30*620;i++){
    const s=m.tick(step)
    if(s.pose==='walk'||s.leaving||s.settle!==1||s.pose===previous)continue
    previous=s.pose;seen.add(s.pose)
    if(s.pose==='water'){
      assert.ok(s.elapsed-lastWater>=180)
      lastWater=s.elapsed
    }
  }
  for(const id of [...Object.keys(docks),'watch','window','rest','stretch','think','bow'])assert.ok(seen.has(id),id)
  assert.equal(m.tick(step,{night:true}).goal,'sleep')
  m.select('wave')
  assert.equal(m.tick(step,{night:true}).goal,'wave')
})

// Only the canvas and image decoder are substituted. Load the real mesh, skin,
// inverse bind matrices and prop geometry through the same path as the browser.
async function rig(t){
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async()=>new T.Texture())
  const original=globalThis.document
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original})
  globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})}
  const palette=new Map()
  const tools=buildTools(color=>{
    if(color?.isMaterial)return color
    if(!palette.has(color))palette.set(color,new T.MeshStandardMaterial({color}))
    return palette.get(color)
  })
  const scene=new T.Scene()
  const glb=await readFile(new URL('../lib/room/xiaoyu.glb',import.meta.url))
  const pet=await xiaoyu(scene,tools,'data:model/gltf-binary;base64,'+glb.toString('base64'))
  const face=scene.getObjectByName('XiaoyuModel')
  assert.ok(face?.isSkinnedMesh)
  assert.equal(face.geometry.attributes.position.count,42978)
  assert.equal(face.skeleton.bones.length,27)
  return {scene,pet,face}
}

test('a small improvised dance shifts weight smoothly, feet stay planted and both hands return',async t=>{
  const {pet,face}=await rig(t)
  const bone=id=>face.skeleton.getBoneByName(id)
  const feet=['L_Foot','R_Foot'].map(bone)
  const [x,z,yaw]=places.stretch
  const motion=createMotion()
  motion.select('stretch')
  const base=advance(motion,s=>s.pose==='stretch'&&s.age>=5)
  const frame=(practice,age,lead)=>{
    const wish=lead?{topic:'roam',lead}:null
    pet.update({...base,pose:'stretch',mode:'auto',x,z,yaw,elapsed:age+12,age,practice,wish},step)
    pet.actor.updateMatrixWorld(true)
  }
  for(let i=0;i<45;i++)frame(null,6)
  const pos=o=>o.getWorldPosition(new T.Vector3())
  const anchors=feet.map(pos)
  const floor=pos(bone('Pelvis')).y
  let peak=0,slide=0,range=0,down=0,samples=0
  for(const form of [0,1,2])for(const level of [0,1,2]){
    const piece={kind:'dance',level,form}
    let low=0,high=0,firstSide=0
    const previous=pet.hands.map(h=>h.clone())
    for(let i=0;i<(practiceLength(piece)+1)*30;i++){
      const age=i*step
      frame(piece,age)
      const [a,b]=pet.hands,delta=b.y-a.y
      assert(Number.isFinite(delta)&&a.distanceTo(b)>.18)
      if(!firstSide&&Math.abs(delta)>.08)firstSide=Math.sign(delta)
      low=Math.min(low,delta);high=Math.max(high,delta)
      down=Math.max(down,floor-pos(bone('Pelvis')).y)
      for(let j=0;j<2;j++){
        slide=Math.max(slide,pos(feet[j]).distanceTo(anchors[j]))
        peak=Math.max(peak,pet.hands[j].distanceTo(previous[j]))
        previous[j].copy(pet.hands[j])
      }
      samples++
      if(i===65){
        const frozen=pet.hands.map(h=>h.clone())
        pet.update({...base,mode:'pause',practice:piece},5)
        assert.deepEqual(pet.hands,frozen)
      }
    }
    assert.equal(firstSide,form===1?-1:1)
    assert(low<-.1&&high>.1)
    assert(Math.abs(pet.hands[0].y-pet.hands[1].y)<.003)
    range=Math.max(range,high-low)
  }
  for(const lead of [-1,1,0]){
    for(let i=0;i<170;i++){
      frame(null,i*step,lead)
      const delta=pet.hands[1].y-pet.hands[0].y
      if(i===42)assert(lead?delta*lead>.025:Math.abs(delta)<.003,'ordinary stretch lead '+lead+': '+delta)
    }
    assert(Math.abs(pet.hands[0].y-pet.hands[1].y)<.003)
  }
  t.diagnostic('dance samples '+samples+', largest palm step '+peak.toFixed(4)+' m, ankle drift '+slide.toFixed(5)+' m, dip '+down.toFixed(4)+' m, hand height range '+range.toFixed(3)+' m')
  assert(peak<.048&&slide<.003&&down>.006)
})

test('a remembered line moves the pause, and a remembered dance lifts her eyes while reading',async t=>{
  const {pet,face}=await rig(t)
  const bone=id=>face.skeleton.getBoneByName(id)
  const feet=['L_Foot','R_Foot'].map(bone)
  const pos=o=>o.getWorldPosition(new T.Vector3())
  const m=createMotion()
  m.select('stretch')
  const base=advance(m,s=>s.pose==='stretch'&&s.age>=5)
  const pose=(s,age,options={})=>{
    pet.update({...s,mode:'auto',age,elapsed:age+12,...options},step)
    pet.actor.updateMatrixWorld(true)
  }
  for(let i=0;i<50;i++)pose(base,6)
  const anchors=feet.map(pos)
  let peak=0,slide=0,frames=0,hold=0
  const atFirstBeat=[]
  for(const form of [0,1,2])for(const level of [0,1,2])for(const expression of [-1,1]){
    for(const pauseAt of [.36,.64]){
      const practice={kind:'dance',level,form}
      const duration=practiceLength(practice)
      const previous=pet.hands.map(h=>h.clone())
      let start=null
      for(let i=0;i<(duration+1)*30;i++){
        const age=i*step,u=(age-.32)/(duration-.65)
        pose(base,age,{practice,expression,pauseAt})
        const delta=pet.hands[1].y-pet.hands[0].y
        if(form===1&&level===0&&expression===1&&u>=.36&&u<.36+step/(duration-.65))atFirstBeat.push(delta)
        if(u>=pauseAt&&u<=pauseAt+.06){
          if(start===null)start=delta
          hold=Math.max(hold,Math.abs(delta-start))
        }
        for(let j=0;j<2;j++){
          slide=Math.max(slide,pos(feet[j]).distanceTo(anchors[j]))
          peak=Math.max(peak,pet.hands[j].distanceTo(previous[j]))
          previous[j].copy(pet.hands[j])
        }
        frames++
      }
      assert(start!==null)
      assert(Math.abs(pet.hands[0].y-pet.hands[1].y)<.003)
    }
  }
  t.diagnostic('phrase frames '+frames+', largest palm step '+peak.toFixed(4)+' m, ankle drift '+slide.toFixed(5)+' m, pause motion '+hold.toFixed(4)+' m')
  assert(peak<.048&&slide<.003&&hold<.035)
  // At the same frame the shorter opening has arrived at its pause.
  // The longer one must still be mid-gesture, even on the same dance.
  assert.equal(atFirstBeat.length,2)
  assert(Math.abs(atFirstBeat[0]-atFirstBeat[1])>.08,JSON.stringify(atFirstBeat))
  m.select('letter')
  const paper=advance(m,s=>s.pose==='letter'&&s.age>=4.6)
  for(let i=0;i<45;i++)pose(paper,4.6)
  const neck=bone('Neck'),plain=neck.rotation.x
  pose(paper,4.6,{practice:{kind:'verse'},pauseAt:.5})
  assert(plain-neck.rotation.x>.1)
  pose(paper,6,{practice:{kind:'verse'},pauseAt:.5})
  assert(Math.abs(neck.rotation.x-plain)<.02)
})

// Locate the shader's eye centres in the GLB's front-facing rest geometry.
// Interpolate the skinned triangle again after each pose change.
function eyeCentre(face,x){
  const {attributes:{position},index}=face.geometry
  const target=new T.Vector3(x,.628,0)
  const weights=new T.Vector3()
  const triangle=[new T.Vector3(),new T.Vector3(),new T.Vector3()]
  const sample=new T.Vector3()
  for(let i=0;i<index.count;i+=3){
    const indices=[0,1,2].map(j=>index.getX(i+j))
    if(indices.some(k=>position.getZ(k)<.12))continue
    indices.forEach((k,j)=>triangle[j].set(position.getX(k),position.getY(k),0))
    if(!T.Triangle.getBarycoord(target,...triangle,weights)||Math.min(...weights)<-1e-6)continue
    return out=>{
      out.set(0,0,0)
      indices.forEach((k,j)=>out.addScaledVector(face.getVertexPosition(k,sample),weights.getComponent(j)))
      return out.applyMatrix4(face.matrixWorld)
    }
  }
  assert.fail('eye is outside the face mesh')
}

test('eye line stays level, the hands track moving grips and every item is returned',async t=>{
  const {scene,pet,face}=await rig(t)
  const m=createMotion(),v=new T.Vector3()
  let maxRoll=0,maxError=0,contacts=0
  const left=eyeCentre(face,-.0735),right=eyeCentre(face,.0735)
  const origin=new T.Vector3()
  const objects=Object.values(pet.items.props)
  const previous=objects.map(item=>item.home.clone())
  const cameras=new Map()
  const check=s=>{
    pet.update(s,step)
    if(s.contact){
      const key=s.contact.id
      if(!cameras.has(key))cameras.set(key,pet.target.clone())
      assert.ok(pet.target.equals(cameras.get(key)),key+' camera follows the reach')
    }
    if(['welcome','think','read','walk','work','tea','letter','water','window'].includes(s.pose)){
      pet.actor.updateMatrixWorld(true)
      const eyeLine=right(v).sub(left(origin)).normalize()
      const roll=Math.abs(Math.asin(eyeLine.y))*180/Math.PI
      maxRoll=Math.max(maxRoll,roll)
      assert.ok(roll<1,s.pose+' eye line '+roll)
    }
    for(const [i,{node,home,orientation,hands}] of objects.entries()){
      assert.ok(node.position.distanceTo(previous[i])<.079,'object teleported '+node.name)
      previous[i].copy(node.position)
      if(s.contact?.id!==node.name){
        assert.ok(node.position.equals(home))
        assert.ok(node.quaternion.equals(orientation))
      }else if(s.contact.grip===1){
        for(let j=0;j<2;j++){
          const error=pet.hands[j].distanceTo(hands[j].getWorldPosition(v))
          assert.ok(error<.004,node.name+' grip error '+error)
          maxError=Math.max(maxError,error)
          contacts++
        }
      }
    }
  }
  for(const id of ['welcome','think',...Object.keys(docks),'window','rest','sleep','wave','bow','welcome']){
    m.select(id)
    advance(m,s=>s.pose===id&&s.age>=(docks[id]?6.7:3.8),check)
    m.select('pause')
    const frozen=m.tick(step)
    const snapshot=()=>[...pet.actor.position,...pet.hands[0],...pet.neck.quaternion,...pet.hands[1]]
    const before=snapshot()
    pet.update(frozen,.2)
    assert.deepEqual(snapshot(),before)
    m.resume()
  }
  const idleOrUnknown=m.tick(step)
  assert.ok(Object.hasOwn(activities,idleOrUnknown.pose))
  assert.notEqual(idleOrUnknown.pose,'idle')
  assert.ok(contacts>1800)
  t.diagnostic('Sampled '+contacts+' palm targets. Peak error '+(maxError*1000).toFixed(3)+' mm. Peak neutral eye roll '+maxRoll.toFixed(2)+' degrees.')
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{
    assert.ok(o.matrixWorld.elements.every(Number.isFinite))
    if(o.material?.vertexColors)assert.equal(o.geometry.attributes.color.count,o.geometry.attributes.position.count)
  })
  for(const {node} of objects)assert.deepEqual(scene.getObjectsByProperty('name',node.name),[node])
})

test('spatial batches conserve geometry and keep transparent surfaces in one draw order',()=>{
  const root=new T.Group()
  root.position.set(1,0,0)
  const opaque=new T.MeshBasicMaterial()
  const glass=new T.MeshBasicMaterial({transparent:true,opacity:.5})
  const geometry=new T.SphereGeometry(.5,96,64)
  const positions=[-8,-7,8]
  const expected=new T.Box3()
  for(const material of [opaque,glass]){
    for(const x of positions){
      const item=new T.Mesh(geometry,material)
      item.position.set(x,1,1)
      item.scale.set(1,.8,.9)
      root.add(item)
    }
  }
  expected.setFromObject(root)
  batch(root)
  assert.equal(root.children.filter(m=>m.material===opaque).length,2)
  assert.equal(root.children.filter(m=>m.material===glass).length,1)
  const count=root.children.reduce((sum,m)=>sum+m.geometry.index.count,0)
  assert.equal(count,geometry.index.count*positions.length*2)
  const actual=new T.Box3().setFromObject(root)
  assert.ok(expected.min.distanceTo(actual.min)<1e-6)
  assert.ok(expected.max.distanceTo(actual.max)<1e-6)
})

test('watering can clears the plant stand and stays away from chin and torso across the full cycle',async t=>{
  const {pet}=await rig(t)
  const potNode=pet.items.props.water.node
  const potMeshes=[]
  potNode.traverse(obj=>{if(obj.isMesh)potMeshes.push(obj)})
  assert.ok(potMeshes.length>0)
  const standBox=new T.Box3(new T.Vector3(2.64,.442,-4.14),new T.Vector3(3.02,.488,-3.80))
  const potBox=new T.Box3()
  const v=new T.Vector3()
  function measurePot(){
    potNode.updateMatrixWorld(true)
    potBox.makeEmpty()
    for(const mesh of potMeshes){
      const pos=mesh.geometry.attributes.position
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld)
        potBox.expandByPoint(v)
      }
    }
    return potBox
  }
  const m=createMotion()
  m.select('water')
  const firstAtWater=advance(m,s=>s.pose==='water')
  pet.update(firstAtWater,0)
  const docked=measurePot()
  assert.ok(Math.abs(docked.min.y-.488)<.002,'docked bottom '+docked.min.y)

  let liftFrames=0,heldFrames=0
  for(let i=0;i<320;i++){
    const s=m.tick(step)
    if(i===210)m.select('welcome')
    pet.update(s,step)
    if(s.contact?.id==='water'&&s.contact.lift>.08){
      const box=measurePot()
      assert.equal(box.intersectsBox(standBox),false,'pot intersected stand at lift='+s.contact.lift.toFixed(3))
      liftFrames++
    }
    if(s.contact?.id==='water'&&s.contact.lift===1){
      const box=measurePot()
      assert.ok(box.max.y<.70,'pot top too high '+box.max.y.toFixed(3))
      assert.ok(pet.actor.position.z-box.max.z>=.14,'pot too close to torso '+(pet.actor.position.z-box.max.z).toFixed(3))
      heldFrames++
    }
  }
  assert.ok(liftFrames>40&&heldFrames>40)
})
