import * as T from './three.js'
import {materials,buildTools} from './build.js'
import {furnish} from './interior.js'
import {contactPass} from './contact.js'
import {atmosphere} from './atmosphere.js'
import {createMotion,clear,smooth} from './motion.js'
import {roomUI} from './ui.js'
import {objectNames} from './props.js'
import {xiaoyu} from './xiaoyu.js'
import {roomTransport,bridgeTransport} from './link.js'
import {companion} from './companion.js'
import {createObserver} from './pond.js'
import {solarTerm} from './almanac.js'
import {createSoundscape,canSpeakLocal} from './soundscape.js'
import {createKeepsakeLayer} from './keepsakes.js'
import {createTeaFocus,focusPrompt} from './focus.js'
import {stampPostcardCanvas} from './gallery.js'
import {createCamelliaGrowthLayer} from './botany.js'

const $=id=>document.getElementById(id)
const views={
  home:['全景',[.532,1.381,3.945],[-.07,1.19,-1.83]],
  xiaoyu:['小屿',null,null],
  shelf:['书墙',[-3.21,1.824,1.018],[-5.51,1.748,-.952]],
  desk:['书案',[2.573,1.946,.24],[5.02,1.524,-1.24]],
  letters:['信箱',[3.69,1.79,2.733],[5.46,1.578,2.262]],
  bed:['卧室',[-2.36,1.938,.422],[-2.86,1.193,3.52]],
  garden:['水院',[.18,1.595,-5.74],[-1.245,1.07,-14.64]],
}
const targets=[],keys=new Set(),canvas=$('view')
const clamp=T.MathUtils.clamp
const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.026,160)
let ui, subject, lost=false, clockTimer=0
let renderer,finish,objects,pet,hemisphere,sun,fill,visible=false,frame=0,last=0,focus='home',transition=null
let yaw=0,pitch=0,press,drag=false
const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches
function invalidate(){
  if(renderer&&!lost&&visible&&!document.hidden&&!frame)frame=requestAnimationFrame(render)
}
let slow=false,slowFrames=0,probe=0
function sizeBuffer(){
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
  const scale=Math.min(devicePixelRatio,1.65,Math.sqrt((slow?850000:2500000)/(w*h)))
  renderer.setPixelRatio(scale)
  renderer.setSize(w,h,false)
  camera.aspect=w/h
}
function resize(){
  if(!renderer)return
  sizeBuffer()
  if(avatar&&focus==='home')moveTo('home',true)
  camera.updateProjectionMatrix()
  invalidate()
}
let climate,avatar,arc=0,polar=.074,autoOrbit=true,lastShadow=0,timer=0
const send=roomTransport(),bridge=bridgeTransport()
let life,keepsakeLayer,camelliaGrowth,soundscape,teaFocus,teaInterval=0,teaFocusActive=false,lastTeaPose=false
let currentAlmanac=solarTerm(),lastSkyData=null,waterAnimUntil=0
const _audioState={weather:'',wet:-1,wind:-1,indoor:null,focus:'',hidden:null}
const _audioPayload={weather:'sun',wet:0,wind:10,indoor:true,focus:'home',hidden:false}
const _pickRay=new T.Raycaster(),_pickNdc=new T.Vector2(),_pickSphere=new T.Sphere(),_pickPoint=new T.Vector3()
const _pondHit={pond:new T.Vector3()}
const _focusTarget=new T.Vector3(),_followOffset=new T.Vector3(),_followEye=new T.Vector3(),_renderDir=new T.Vector3(),_moveTarget=new T.Vector3()
const motion=createMotion({preferences:()=>life?.preferences()})
const observer=createObserver()
let attention
function syncAudio(){
  if(!soundscape)return
  const indoor=camera.position.z>=-4.98
  const weather=lastSkyData?.type||climate?.status?.weather||'sun'
  const wet=lastSkyData?.wet??0
  const wind=lastSkyData?.wind??10
  const hidden=document.hidden
  if(_audioState.weather===weather&&_audioState.wet===wet&&_audioState.wind===wind&&
     _audioState.indoor===indoor&&_audioState.focus===focus&&_audioState.hidden===hidden)return
  _audioState.weather=_audioPayload.weather=weather
  _audioState.wet=_audioPayload.wet=wet
  _audioState.wind=_audioPayload.wind=wind
  _audioState.indoor=_audioPayload.indoor=indoor
  _audioState.focus=_audioPayload.focus=focus
  _audioState.hidden=_audioPayload.hidden=hidden
  soundscape.update(_audioPayload)
}
function syncTeaSteam(){
  if(!climate?.setTeaSteam)return
  climate.setTeaSteam(teaFocusActive?.9:(lastTeaPose?.6:0))
}
function animatePet(dt,frameTime=0,speechLevel=soundscape?.getSpeechLevel?.()||0){
  pet?.setSpeakingLevel?.(speechLevel)
  let remaining=dt
  const context=climate.status
  do{
    const step=Math.min(1/30,remaining)
    avatar=motion.tick(step,context)
    remaining-=step
    if(remaining<=1e-8)attention=observer.observe(avatar,context,objects.yard,frameTime)
    avatar.gaze=attention?.gaze
    avatar.fish=attention?.fish
    pet.update(avatar,step)
  }while(remaining>1e-8)
  const teaPose=avatar.pose==='tea'
  if(teaPose!==lastTeaPose){
    lastTeaPose=teaPose
    syncTeaSteam()
  }
  objects.cover(avatar.pose==='sleep'?smooth(.647,1,avatar.settle):0)
  subject.point.copy(pet.target)
  ui.pose(avatar)
  life?.see(avatar)
}
// A station has an open side. Keep the camera on it while the actor turns,
// and interpolate angles on the shortest arc rather than crossing her face.
const approachViews={tea:1.76,work:-.079,read:.034,letter:-.089}
const vantage={read:1.08,letter:-1.29,work:-.82,tea:.48,water:2.39,inspect:2.56,prune:2.47,rest:1.09,watch:-.78,window:.55,sleep:Math.PI}
let angleMode='follow',orbitGoal=0,slopeGoal=.074,orbitMoving=false,orbitNear=.026,plantZoom=0,pondView=0
function focusPoint(){
  _focusTarget.copy(pet.target)
  _focusTarget.z-=pondView*.98
  _focusTarget.y-=pondView*.22
  return _focusTarget
}
const difference=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
function angleChoice(mode){
  angleMode=mode;autoOrbit=mode==='follow'
  for(const b of $('angles').children)b.setAttribute('aria-pressed',String(b.dataset.angle===mode))
}
function follow(dt=0,snap=false){
  const center=pet.target
  const nearPlant=autoOrbit&&(avatar.pose==='inspect'||avatar.pose==='prune')
  const bank=autoOrbit&&avatar.pose==='watch'&&avatar.goal==='watch'
  const length=Math.min(3.07,2.23*Math.max(1,.68/camera.aspect,1+.092*clamp((540-innerHeight)/150,0,1)))
  if(autoOrbit){
    const walking=avatar.pose==='walk'
    orbitGoal=walking?clamp(-center.x*.38,-1.05,1.05):vantage[avatar.pose]??avatar.yaw
    if(avatar.contact&&Object.hasOwn(approachViews,avatar.pose)){
      orbitGoal=T.MathUtils.lerp(approachViews[avatar.pose],orbitGoal,avatar.contact.turn)
    }
    slopeGoal=walking?.392:({sleep:1.365,water:.43,inspect:.56,prune:.51,watch:.38,window:.12,tea:.143,read:.122,letter:.182,work:.165})[avatar.pose]??.072
    if(bank){
      orbitGoal=(center.x<0?1:-1)*(camera.aspect<.88?.57:1.26)
      slopeGoal=camera.aspect<.88?.86:.67
    }
  }else if(angleMode!=='drag'){
    orbitGoal=avatar.yaw+({front:0,side:Math.PI/2,back:Math.PI})[angleMode]
    slopeGoal=avatar.pose==='sleep'?({front:1.18,side:.75,back:1.06})[angleMode]:.215
  }
  const k=snap||reduced||angleMode==='drag'?1:1-Math.exp(-dt*5.86)
  arc+=difference(arc,orbitGoal)*k
  polar+=(slopeGoal-polar)*k
  plantZoom+=(Number(nearPlant)-plantZoom)*k
  pondView+=(Number(bank)-pondView)*k
  orbitMoving=Math.abs(difference(arc,orbitGoal))+Math.abs(polar-slopeGoal)+Math.abs(Number(nearPlant)-plantZoom)+Math.abs(Number(bank)-pondView)>.001
  if(!orbitMoving){arc=orbitGoal;polar=slopeGoal}
  const dx=Math.sin(arc),dz=Math.cos(arc)
  const distanceTo=(span,speed)=>speed>0?Math.max(0,span)/speed:Infinity
  const court=center.z< -4.98
  let space=Math.min(distanceTo(5.74-center.x,dx),distanceTo(center.x+5.21,-dx),
    distanceTo(4.78-center.z,dz),distanceTo(center.z+7.6,-dz))
  const cross=(-4.98-center.z)/dz
  if(cross>0&&Math.abs(center.x+dx*cross)>.74)space=Math.min(space,Math.max(0,cross-.24))
  if(!court&&center.x>3.35&&center.z<.7&&center.z> -3.29)space=Math.min(space,distanceTo(4.48-center.x,dx))
  // Lift the automatic camera near a wall. During a chosen orbit keep the
  // requested side visible, even if a cabinet sits directly behind the lens.
  const rise=space<length*.786?Math.acos(clamp(space/(length*.786),0,1)):-1
  const elevation=Math.max(polar,autoOrbit?rise:Math.min(.39,rise))
  _followOffset.set(Math.cos(elevation)*dx,Math.sin(elevation),Math.cos(elevation)*dz)
  const distance=Math.min(T.MathUtils.lerp(length,1.84,plantZoom),distanceTo(3.53-center.y,_followOffset.y),distanceTo(center.y-.12,-_followOffset.y))
  _followEye.copy(center).addScaledVector(_followOffset,distance)
  const floor=(_followEye.y-.065)/Math.max(.01,_followOffset.y+Math.cos(elevation)*Math.tan(camera.fov*Math.PI/360))
  orbitNear=autoOrbit?.026:Math.max(.026,Math.min(floor,distance-.64))
  return _followEye
}
// Hide a foreground cabinet as a whole when looking through its back.
// Restore it immediately on leaving the orbit or returning to the open side.
function frameStation(){
  let hidden
  if(focus==='xiaoyu'&&!autoOrbit){
    const {x,z}=camera.position
    const id=avatar.contact?.id
    if(id==='read'&&x< -5.15||id==='work'&&x>4.37||id==='letter'&&x>4.9||
       id==='tea'&&z<1.28&&Math.hypot(x+.25,z-.22)<1.84)hidden=id
  }
  for(const id in objects.stations){
    const part=objects.stations[id],show=id!==hidden
    if(part.visible===show)continue
    part.visible=show
    renderer.shadowMap.needsUpdate=true
  }
}
function setFocus(id){
  focus=id
  ui.focus(id)
}
function moveTo(id,instant=false){
  const [,from,to]=views[id]
  angleChoice('follow')
  const end=id==='xiaoyu'?follow(0,true).clone():new T.Vector3(...from)
  const target=id==='xiaoyu'?_moveTarget.copy(focusPoint()):_moveTarget.set(...to)
  // Widen the portrait composition around the tea table and the welcome
  // station. The landscape framing deliberately stays centred on the gate.
  const portrait=id==='home'?clamp((1.06-camera.aspect)/.62,0,1):0
  if(portrait){
    end.z+=.59*portrait
    target.x+=1.12*portrait
    target.y-=.2*portrait
  }
  const direction=target.sub(end).normalize()
  const angle=Math.atan2(-direction.x,-direction.z)
  const destYaw=yaw+Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))
  const destPitch=Math.asin(direction.y)
  const fov=id==='home'?65+portrait*6:id==='xiaoyu'?52:62
  transition={start:performance.now(),from:camera.position.clone(),end,yaw,pitch,destYaw,destPitch,fov,initial:camera.fov}
  if(instant||reduced){camera.position.copy(end);yaw=destYaw;pitch=destPitch;camera.fov=fov;transition=null}
  setFocus(id);syncAudio();invalidate()
}
function manual(){
  transition=null
  if(focus!=='free')setFocus('free')
}
function walk(dx,dz){
  const p=camera.position
  if(clear(p.x+dx,p.z))p.x+=dx
  if(clear(p.x,p.z+dz))p.z+=dz
}
// Measure delivery of the very next paint, excluding all intentional idle
// time. A single shader compilation or resize should not reduce quality.
function samplePaint(){
  if(slow||probe)return
  const submitted=performance.now()
  probe=requestAnimationFrame(()=>{
    probe=0
    if(document.hidden||!visible||lost)return
    slowFrames=performance.now()-submitted>110?slowFrames+1:0
  })
}
function fitBudget(){
  if(slow||slowFrames<2)return
  slow=true
  sizeBuffer()
  // Keep the building's sun shadows and the character's contact shading.
  // Exclude moving casters so that a cached shadow never lags behind a hand.
  for(const child of scene.children){
    if(child.userData.dynamic)child.traverse(node=>{node.castShadow=false})
  }
  renderer.shadowMap.needsUpdate=true
}
function render(t){
  frame=0
  if(!renderer||!climate||lost||!visible||document.hidden)return
  fitBudget()
  const frameTime=last?(t-last)/1000:.016
  const dt=clamp(frameTime,0,.4)
  last=t
  const speechLevel=soundscape?.getSpeechLevel?.()||0
  const wind=lastSkyData?.wind??10
  objects.yard.update(reduced?0:t*.001,wind)
  camelliaGrowth?.update?.(reduced?0:t*.001,wind)
  if(avatar.mode!=='pause')animatePet(dt,frameTime,speechLevel)
  if(focus==='xiaoyu'&&!transition){
    camera.position.copy(follow(dt))
    _renderDir.copy(focusPoint()).sub(camera.position).normalize()
    yaw=Math.atan2(-_renderDir.x,-_renderDir.z);pitch=Math.asin(_renderDir.y)
  }
  const moving=avatar.mode!=='pause'&&(avatar.pose==='walk'||avatar.settle<1||avatar.leaving||
    avatar.practice?.kind==='dance'||['wave','bow','stretch','welcome'].includes(avatar.pose)&&avatar.age<4.4)
  if(!slow&&sun.intensity>.03&&avatar.mode!=='pause'&&t-lastShadow>(moving?100:630)){
    renderer.shadowMap.needsUpdate=true;lastShadow=t
  }
  if(transition){
    const m=transition,f=clamp((t-m.start)/800,0,1),a=f*f*(3-2*f)
    camera.position.lerpVectors(m.from,m.end,a)
    camera.position.y+=Math.sin(a*Math.PI)*Math.min(.6,m.from.distanceTo(m.end)*.15)
    yaw=m.yaw+(m.destYaw-m.yaw)*a;pitch=m.pitch+(m.destPitch-m.pitch)*a
    camera.fov=m.initial+(m.fov-m.initial)*a
    if(f>=1)transition=null
  }
  if(keys.size){
    const x=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const z=Number(keys.has('KeyS'))-Number(keys.has('KeyW'))
    const d=Math.min(dt,.08)*2.65/Math.max(1,Math.hypot(x,z))
    yaw+=(Number(keys.has('ArrowLeft'))-Number(keys.has('ArrowRight')))*dt*1.71
    pitch=clamp(pitch+(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown')))*dt*1.45,-1.37,1.37)
    walk((Math.cos(yaw)*x+Math.sin(yaw)*z)*d,(-Math.sin(yaw)*x+Math.cos(yaw)*z)*d)
  }
  camera.near=focus==='xiaoyu'&&!transition?orbitNear:.026
  // Leave a little room below her face for the folded-in letter on a phone.
  const letter=focus==='xiaoyu'&&autoOrbit&&!$('memory').hidden&&!$('chrome').hidden&&
    innerWidth<=410&&innerHeight>490&&innerHeight<681
  camera.rotation.set(pitch-(letter?.047:0),yaw,0,'YXZ')
  camera.updateProjectionMatrix()
  frameStation()
  syncAudio()
  climate.draw(reduced?0:t*.001,slow)
  if(finish)finish(scene,camera,slow)
  else renderer.render(scene,camera)
  samplePaint()
  clearTimeout(timer)
  const active=avatar.mode!=='pause'
  const speaking=speechLevel>0
  const waterActive=performance.now()<waterAnimUntil
  const immediate=keys.size||transition||moving||speaking||active&&avatar.contact||focus==='xiaoyu'&&orbitMoving
  if(immediate)invalidate()
  else if(active||waterActive||!reduced&&(climate.wet||focus==='garden'))
    timer=setTimeout(invalidate,climate.wet||focus==='xiaoyu'||waterActive?22:47)
}
function pick(e){
  _pickNdc.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2)
  _pickRay.setFromCamera(_pickNdc,camera)
  let closest=Infinity,chosen
  for(const [id,{node}] of Object.entries(pet.items.props)){
    if(avatar.contact?.id===id||_pickRay.ray.distanceToPoint(node.position)>.36)continue
    const hit=_pickRay.intersectObject(node,true)[0]
    if(hit&&hit.distance<closest){closest=hit.distance;chosen=id}
  }
  if(keepsakeLayer){
    for(const target of keepsakeLayer.targets){
      if(!target.visible||_pickRay.ray.distanceToPoint(target.position)>.24)continue
      const hit=_pickRay.intersectObject(target,true)[0]
      if(hit&&hit.distance<closest){
        const kid=hit.object?.userData?.keepsake||target.userData?.keepsake
        if(kid){closest=hit.distance;chosen={keepsake:kid}}
      }
    }
  }
  if(chosen)return chosen
  for(const target of targets){
    _pickSphere.set(target.point,target.radius)
    const point=_pickRay.ray.intersectSphere(_pickSphere,_pickPoint)
    const d=point?.distanceTo(camera.position)
    if(d<closest){closest=d;chosen=target.id}
  }
  const pond=objects?.yard?.pond
  if(pond){
    const hit=_pickRay.intersectObject(pond,false)[0]
    if(hit&&hit.distance<closest&&hit.point.z<-7.8&&Math.abs(hit.point.x)<7.4){
      closest=hit.distance
      _pondHit.pond.copy(hit.point)
      chosen=_pondHit
    }
  }
  return chosen
}
function act(key,source){
  if(key==='pause'&&avatar.mode==='pause')motion.resume()
  else motion.select(key)
  life?.select(key,source)
  if(key!=='pause'&&key!=='auto'){
    if(focus!=='xiaoyu')moveTo('xiaoyu')
    else if(key!==avatar.goal)angleChoice('follow')
  }
  // Commit the mode immediately, even if a second click precedes the next frame.
  animatePet(0)
  last=0
  invalidate()
}
function controls(){
  const pointers=new Map()
  let lastHover=0
  const span=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
  canvas.onpointerdown=e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return
    ui.close()
    canvas.setPointerCapture(e.pointerId)
    $('home').focus({preventScroll:true})
    press={x:e.clientX,y:e.clientY}
    pointers.set(e.pointerId,press);drag=pointers.size>1
  }
  canvas.onpointermove=e=>{
    const old=pointers.get(e.pointerId)
    if(!old){
      if(!$('memory').hidden||document.querySelector('.sheet:not([hidden])')){
        canvas.style.cursor='grab'
        return
      }
      const now=performance.now()
      if(now-lastHover<32)return
      lastHover=now
      canvas.style.cursor=pick(e)?'pointer':'grab'
      return
    }
    const before=pointers.size===2?span():0
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>4)drag=true
    if(!drag)return
    if(focus==='xiaoyu'){
      transition=null
      if(angleMode!=='drag'){angleChoice('drag');orbitGoal=arc;slopeGoal=polar}
    }else manual()
    if(before)camera.fov=clamp(camera.fov+(before-span())*.13,31,88)
    else{
      const speed=camera.fov*Math.PI/180/Math.min(innerWidth,innerHeight)
      if(focus==='xiaoyu'){
        orbitGoal-=(e.clientX-old.x)*speed*1.48;slopeGoal=clamp(slopeGoal+(e.clientY-old.y)*speed,-.242,1.32)
      }else{yaw+=(e.clientX-old.x)*speed;pitch=clamp(pitch+(e.clientY-old.y)*speed,-1.37,1.37)}
    }
    invalidate()
  }
  canvas.onpointerup=e=>{
    pointers.delete(e.pointerId)
    if(!drag&&$('chrome').hidden){ui.toggleChrome();return}
    const id=!drag&&pick(e)
    if(id&&typeof id==='object'&&id.keepsake)life?.openKeepsake?.(id.keepsake)
    else if(id&&typeof id==='object'&&id.pond){
      const pt=id.pond
      const pan=clamp(pt.x/5,-.7,.7)
      climate.ripple?.(pt.x,pt.z,1)
      objects.yard.attractFish?.(pt.x,pt.z)
      soundscape.playRipple?.(.85,pan)
      if(focus==='garden'&&(climate.status?.night||climate.status?.dusk)){
        if(objects.yard.launchLantern?.(pt.x,pt.z)){
          soundscape.playChime?.('lantern',pan)
          waterAnimUntil=Math.max(waterAnimUntil,performance.now()+32500)
        }
      }
      waterAnimUntil=Math.max(waterAnimUntil,performance.now()+6500)
      invalidate()
    }else if(Object.hasOwn(objectNames,id))act(id,'object')
    else if(id)moveTo(id)
  }
  canvas.onlostpointercapture=canvas.onpointercancel=e=>pointers.delete(e.pointerId)
  canvas.addEventListener('wheel',e=>{
    if(window.parent!==window&&!document.fullscreenElement&&!e.shiftKey&&document.activeElement!==$('home'))return
    e.preventDefault();transition=null;camera.fov=clamp(camera.fov+e.deltaY*.035,31,88);invalidate()
  },{passive:false})
  function down(code){manual();keys.add(code);invalidate()}
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);down(b.dataset.key)}
    b.onlostpointercapture=b.onpointerup=b.onpointercancel=()=>keys.delete(b.dataset.key)
  }
  window.onkeydown=e=>{
    if(e.code==='Escape'){
      if($('chrome').hidden)ui.toggleChrome()
      else if(!document.querySelector('.sheet:not([hidden])'))life?.fold()
      else ui.close(true)
      return
    }
    if(e.altKey||e.metaKey||e.ctrlKey||e.target.matches('input,select,textarea')||$('inkForm')?.hidden===false)return
    if(e.code==='KeyH'&&!e.repeat)ui.toggleChrome()
    if(/^Key[WASD]$|^Arrow(Left|Right|Up|Down)$/.test(e.code)){e.preventDefault();down(e.code)}
    else if(e.code==='KeyR')moveTo('home')
  }
  window.onkeyup=e=>keys.delete(e.code)
  window.onblur=()=>{keys.clear();pointers.clear()}
  window.addEventListener('pagehide',()=>{clearInterval(teaInterval);teaInterval=0;soundscape?.stopSpeech?.(true)})
  window.addEventListener('resize',resize)
  document.addEventListener('visibilitychange',syncVisibility)
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    syncVisibility()
  }).observe(canvas)
}

function syncVisibility(){
  observer.reset()
  attention=null
  clearTimeout(timer)
  clearTimeout(clockTimer)
  if(frame)cancelAnimationFrame(frame)
  if(probe)cancelAnimationFrame(probe)
  probe=0
  slowFrames=0
  frame=0
  last=0
  keys.clear()
  syncAudio()
  if(!visible||document.hidden||lost)return
  function tick(){
    ui.syncClock()
    clockTimer=setTimeout(tick,60000-Date.now()%60000+10)
  }
  tick()
  invalidate()
}
async function init(){
  $('portrait').src=window.roomAssets?.pet||'../ds-hero.webp'
  $('retry').onclick=()=>location.reload()
  const assets=await materials()
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.14
  finish=contactPass(renderer,camera)
  scene.background=new T.Color(0x9ed4e9)
  hemisphere=new T.HemisphereLight();scene.add(hemisphere)
  sun=new T.DirectionalLight();sun.castShadow=true
  sun.target.position.set(0,.83,-3.22);scene.add(sun.target)
  Object.assign(sun.shadow.camera,{near:.2,far:50,top:10.5,bottom:-10.5,right:10.5,left:-10.5})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.setScalar(2048);sun.shadow.bias=-.00015;sun.shadow.normalBias=.009
  scene.add(sun)
  fill=new T.DirectionalLight(0xe6efff,.6);fill.position.set(2,3,5);scene.add(fill)
  const tools=buildTools(assets.paint)
  objects=furnish(scene,tools,targets)
  pet=await xiaoyu(scene,tools)
  subject=targets.find(target=>target.id==='xiaoyu')
  climate=atmosphere({renderer,scene,camera,objects,pet,sun,hemisphere,fill})
  keepsakeLayer=createKeepsakeLayer(scene)
  camelliaGrowth=createCamelliaGrowthLayer(scene)
  soundscape=createSoundscape()
  function stopTeaTimer(){
    if(teaInterval){clearInterval(teaInterval);teaInterval=0}
  }
  function tickTeaFocus(){
    const st=teaFocus.tick()
    ui?.teaFocus?.(st)
    if(!st.active){
      stopTeaTimer()
      teaFocusActive=false
      syncTeaSteam()
    }
  }
  teaFocus=createTeaFocus({
    onComplete(preset){
      stopTeaTimer()
      teaFocusActive=false
      syncTeaSteam()
      ui?.teaFocus?.(teaFocus.status())
      soundscape?.playBell?.()
      ui?.hint(focusPrompt('done',preset,currentAlmanac,lastSkyData?.type||climate?.status?.weather||'sun'),7000)
      invalidate()
    },
  })
  ui=roomUI({
    views, move:moveTo, act, resize,
    onSoundToggle(){
      const enabled=soundscape.toggle()
      syncAudio()
      return enabled
    },
    onGuqinToggle(){
      const on=soundscape.toggleGuqin()
      ui?.guqin?.(on)
      if(on&&!soundscape.enabled)ui?.hint('已开启古琴清音，点右上角听雨声后一同响起',3800)
      return on
    },
    onTeaFocus(action,arg){
      if(action==='start'){
        if(!teaFocus.start(arg))return
        teaFocusActive=true
        syncTeaSteam()
        stopTeaTimer()
        teaInterval=setInterval(tickTeaFocus,1000)
        ui?.teaFocus?.(teaFocus.status())
        ui?.hint(focusPrompt('start',arg,currentAlmanac,lastSkyData?.type||climate?.status?.weather||'sun'),5600)
      }else if(action==='toggle'){
        const st=teaFocus.status()
        if(!st.active)return
        if(st.paused){
          teaFocus.resume()
          teaFocusActive=true
          stopTeaTimer()
          teaInterval=setInterval(tickTeaFocus,1000)
        }else{
          teaFocus.pause()
          teaFocusActive=false
          stopTeaTimer()
        }
        syncTeaSteam()
        ui?.teaFocus?.(teaFocus.status())
      }else if(action==='cancel'){
        teaFocus.cancel()
        teaFocusActive=false
        stopTeaTimer()
        syncTeaSteam()
        ui?.teaFocus?.(teaFocus.status())
      }
      invalidate()
    },
    async onLiveWeather(city){
      if(!bridge)return {ok:false,fallback:true}
      try{return await bridge({action:'weather',city})}
      catch{return {ok:false,fallback:true}}
    },
    onLantern(){
      if(!(climate.status?.night||climate.status?.dusk))return
      if(focus!=='garden')moveTo('garden')
      const lx=(Math.random()-.5)*2.6
      const lz=-9.3-Math.random()*2.8
      const pan=clamp(lx/5,-.7,.7)
      if(objects.yard.launchLantern?.(lx,lz)){
        climate.ripple?.(lx,lz,.9)
        objects.yard.attractFish?.(lx,lz)
        soundscape.playChime?.('lantern',pan)
        waterAnimUntil=Math.max(waterAnimUntil,performance.now()+32500)
        invalidate()
      }else{
        ui.hint('池面已有三盏水灯，待远灯渐隐再放吧')
      }
    },
    onSnapshot(){
      if(!renderer)return
      if(finish)finish(scene,camera,slow)
      else renderer.render(scene,camera)
      const now=Date.now()
      const d=new Date(now+8*3600000)
      const y=d.getUTCFullYear(),m=d.getUTCMonth()+1,day=d.getUTCDate()
      const dateIso=`${y}-${String(m).padStart(2,'0')}-${String(day).padStart(2,'0')}`
      const dateText=`${y}年${m}月${day}日`
      const postcard=stampPostcardCanvas(canvas,{
        title:'听雨斋',
        term:currentAlmanac?.term||'',
        houLabel:currentAlmanac?.houLabel||'',
        dateText,
      })
      if(postcard&&typeof postcard.toBlob==='function'&&typeof URL?.createObjectURL==='function'){
        const filename=`鲸屿留影-${dateIso}.png`
        postcard.toBlob(blob=>{
          if(!blob)return
          const url=URL.createObjectURL(blob)
          try{
            const a=document.createElement('a')
            a.href=url;a.download=filename;a.hidden=true
            document.body?.appendChild?.(a)
            a.click?.()
            a.remove?.()
            setTimeout(()=>URL.revokeObjectURL?.(url),1500)
          }catch(err){
            URL.revokeObjectURL?.(url)
            throw err
          }
        },'image/png')
      }
      ui?.hint?.('已留下一张水院小影',4000)
    },
    onStyleChange(mode){
      if(!finish?.setStyle){
        ui?.hint?.('当前设备暂不支持画意滤镜')
        return null
      }
      finish.setStyle(mode)
      const actual=finish.getStyle?.()||mode
      invalidate()
      return actual
    },
    orbit(mode){transition=null;angleChoice(mode);invalidate()},
    onSky(sky,almanacInfo){
      currentAlmanac=almanacInfo||solarTerm(sky.time)
      lastSkyData=sky.data
      climate.setSeason?.(currentAlmanac)
      climate.apply(sky)
      ui?.lantern?.(climate.status)
      syncAudio()
      life?.refresh()
      invalidate()
    },
  })
  ui.lantern?.(climate.status)
  ui.guqin?.(soundscape.guqin)
  ui.teaFocus?.(teaFocus.status())
  if(!finish?.setStyle){
    if($('artStyleRow'))$('artStyleRow').hidden=true
    if($('artStyles'))$('artStyles').hidden=true
  }else{
    ui.artStyle?.(finish.getStyle?.()||'natural')
  }
  life=companion({send,bridge,act,motion,ui,sky:()=>climate.status,
    almanac:()=>currentAlmanac,
    onKeepsakes(list){keepsakeLayer.sync(list);invalidate()},
    audio:{
      speakAudio:b64=>soundscape.speakAudio(b64),
      speakLocal:(text,opts)=>soundscape.speakLocal(text,opts),
      canSpeakLocal,
      stopSpeech:()=>soundscape.stopSpeech(),
      playChime:(kind,pan)=>soundscape.playChime(kind,pan),
    },
    display(growth,canvas){
      objects.personal(growth,canvas)
      camelliaGrowth?.sync?.(growth)
      // Both objects are part of the stationary room cached by contactPass.
      // Mark it stale even when the camera is fixed or the other entrance
      // advanced the save while the character was paused.
      renderer.shadowMap.needsUpdate=true
      invalidate()
    }})
  if(reduced)motion.select('pause')
  animatePet(.016)
  controls()
  resize()
  $('status').hidden=true
  $('chrome').hidden=false
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    lost=true
    soundscape?.stopSpeech?.(true)
    syncVisibility()
    $('status').hidden=false
    $('notice').textContent='画面已暂停，正在恢复…'
    $('retry').hidden=false
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    lost=false
    finish?.reset?.()
    climate?.invalidate?.()
    renderer.shadowMap.needsUpdate=true
    ui.syncClock(true)
    $('status').hidden=true
    syncVisibility()
  })
  window.addEventListener('pageshow',()=>{
    if(teaFocusActive&&!teaInterval){
      tickTeaFocus()
      if(teaFocusActive)teaInterval=setInterval(tickTeaFocus,1000)
      invalidate()
    }
  })
}
init().catch(error=>{
  $('notice').textContent='水院无法打开，请检查浏览器是否支持 WebGL 2 和硬件加速。'
  $('retry').hidden=false
  console.error('鲸屿房间',error)
})
