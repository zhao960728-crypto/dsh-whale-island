import * as T from './three.js'
import {group} from './build.js'
import {floorAt,smooth} from './motion.js'
import {moodMotion} from './behavior.js'
import {practiceLength} from './leisure.js'
import {BONES,PALM_OFFSET,loadCostume} from './tailor.js'
import {makeProps} from './props.js'

const {sin,cos,PI,exp,acos,sqrt,max,min,hypot}=Math
const {clamp,lerp}=T.MathUtils
const scale=1.42
const gestureNames=['welcome','wave','think','stretch','bow','watch','window','walk','rest','sleep','read','tea','work','letter','water','inspect','prune']
const calmPoses=new Set(['think','read','work','letter','water','window','rest','sleep','tea','watch'])
const neutralEyePoses=new Set(['welcome','think','read','walk','work','tea','letter','water','window'])

const bonePos=Object.fromEntries(BONES.map(([name,,pos])=>[name,new T.Vector3(...pos)]))
const spring=(state,k,target,rate,dt)=>{
  // Analytic critically damped response, stable even after a slow render frame.
  const d=state[k]-target,a=state[k+'V']+rate*d,b=exp(-rate*dt)
  state[k]=target+(d+a*dt)*b
  state[k+'V']=(state[k+'V']-a*dt*rate)*b
  return state[k]
}
function animationState(){
  return {yaw:0,yawV:0,swing:0,swingV:0,lag:0,lagV:0,floor:0,calm:0,
    arc:0,arcV:0,sway:0,swayV:0,bend:0,bendV:0,
    gazeYaw:0,gazeYawV:0,gazeDip:0,gazeDipV:0,
    listenPitch:0,listenPitchV:0,listenYaw:0,listenYawV:0,listenRoll:0,listenRollV:0,
    windSway:0,windSwayV:0,windGust:0,windGustV:0,windTail:0,windTailV:0,
    speakLevel:0,speakLevelV:0,
    breathPhase:0,tailPhase:0,earPhase:0,
    breathFreq:1,breathAmp:1,tailFreq:1,tailAmp:1,earFreq:1,earAmp:.32}
}

// Start from her usual stretch. The elbows open, one hand leads, then the
// other takes over. Keep both feet planted and ease out even on interruption.
function dance(state,take,age,dt,expression,pauseAt){
  let arc=0,sway=0,bend=0
  if(take){
    const u=clamp((age-.32)/(practiceLength(take)-.65),0,1)
    // Keep the ends of the movement fixed. The gap between two clauses
    // can move, while her energy changes how she gets to the next beat.
    const hold=pauseAt??(take.form===2?.485:0)
    const phase=hold?.5*(smooth(0,hold-.065,u)+smooth(hold+.065,1,u)):
      u+.07*expression*sin(PI*u)
    const angle=phase*PI*(2+take.level)
    const lead=take.form===1?-1:1
    arc=smooth(0,.21,u)*(1-smooth(take.form===0?.64:.78,1,u))
    sway=arc*lead*sin(angle)*(1+.095*expression)
    bend=arc*(.5+.5*cos(angle*2-.48))*(1+.15*expression)
  }
  spring(state,'arc',arc,16,dt)
  spring(state,'sway',sway,14,dt)
  spring(state,'bend',bend,14,dt)
}

// Legs: normalized thigh-to-ankle Y span is 0.147 (0.212 -> 0.065).
// Supports crisp contralateral walk stride (cos(stride) phase aligns leg & opposite arm swing).
function legStep(leg,phase,strength,dip,sit,t,plant,hipRise){
  const cycle=(phase/PI+(leg.side<0?0:1))%2
  const swing=max(0,cycle-1)
  const forward=cycle<1?1-2*cycle:-cos(swing*PI)
  const z=forward*strength*.050,raise=.024*sin(swing*PI)**2*strength+leg.pivot
  // The rig's shin is not vertical at bind time. At a planted stance
  // solve for its actual ankle position, including the pelvis breathing.
  const u=leg.knee.position,v=leg.ankle.position
  const L=lerp(.0654,leg.upper,plant),R=lerp(.0845,leg.lower,plant)
  const y=lerp(.147,-u.y-v.y+hipRise,plant)-dip-raise
  const targetZ=z+plant*(u.z+v.z)
  const d=clamp(hypot(y,targetZ),.022,L+R)
  const knee=PI-acos(clamp((L*L+R*R-d*d)/(2*L*R),-1,1))+plant*(leg.a-leg.b)
  const hip=-Math.atan2(targetZ,y)-acos(clamp((L*L+d*d-R*R)/(2*L*d),-1,1))-plant*leg.a
  leg.hip.rotation.x=lerp(hip,-1.28,sit)
  leg.knee.rotation.x=lerp(knee,1.18+.09*sin(t*2.14+leg.side),sit)
  leg.ankle.rotation.set(lerp(-hip-knee+.15*strength*sin(2*swing*PI),.15,sit),lerp(-leg.side*.045,leg.side*.020,strength),0)
  return {z,raise}
}

const chestOrigin=bonePos.Chest
function armSolver(bones,side){
  // side < 0 (-X): anatomical R arm (points on welcome); side > 0 (+X): anatomical L arm (hand on hip).
  const prefix=side<0?'R':'L'
  const clavicle=bones[prefix+'_Clavicle']
  const upper=bones[prefix+'_Upperarm']
  const forearm=bones[prefix+'_Forearm']
  const hand=bones[prefix+'_Hand']
  const palmOffset=PALM_OFFSET[prefix]
  const clavRest=clavicle.position.clone()
  const upperRest=upper.position.clone()
  const uRest=forearm.position.clone()
  const fRest=hand.position.clone()
  const L=uRest.length(),R=fRest.length(),H=palmOffset.length()
  const uUnit=uRest.clone().normalize()
  const fUnit=fRest.clone().normalize()
  const hUnit=palmOffset.clone().normalize()
  const palmNormalRest=new T.Vector3(0,-.82,.57).normalize()
  palmNormalRest.addScaledVector(hUnit,-palmNormalRest.dot(hUnit)).normalize()

  const p=new T.Vector3(),dir=new T.Vector3(),pole=new T.Vector3(),reach=new T.Vector3()
  const elbowVec=new T.Vector3(),uDir=new T.Vector3(),fDir=new T.Vector3(),fDirLocal=new T.Vector3()
  const hDirLocal=new T.Vector3(),goal=new T.Vector3(),base=new T.Vector3(),ease=new T.Vector3()
  const shoulder=new T.Vector3(),clavShift=new T.Vector3(),palmGoal=new T.Vector3()
  const curPalm=new T.Vector3(),projCur=new T.Vector3(),projGoal=new T.Vector3()
  const invQ=new T.Quaternion(),rotAlign=new T.Quaternion(),rotTwist=new T.Quaternion()
  const tip=new T.Vector3()
  let started=false

  return function solve({weights:w,t,gait,stride,age,contact,item,worldToChest,dt,breath=sin(t*2.28),inhale=0,stretch,lead,arc,sway,bend,expression}){
    const s=side,i=s<0?0:1
    const welcomeEnv=w.welcome*(1-smooth(2.2,3.4,age))
    const waveEnv=w.wave*(1-smooth(2.2,3.3,age))
    const thinkEnv=w.think*smooth(0,.45,age)*(1-smooth(3.6-expression,5-expression,age))
    const bowEnv=w.bow*smooth(.08,1.14,age)*(1-smooth(1.66,2.92,age))
    const hello=waveEnv*(.5+.5*sin(5.92*t))
    const point=s<0?welcomeEnv:0,hip=s>0?min(1,welcomeEnv+thinkEnv*.65+waveEnv*.75):0
    const rest=w.rest+w.sleep,thinking=s<0?thinkEnv:0,wave=s<0?waveEnv:0
    const watch=w.watch*(.5+.5*sin(t*.7))

    // Natural relaxed arms-down baseline hugging the A-line skirt sides (never floating 45° out).
    base.set(s*.188,.254+breath*.002,.046)
    base.lerp(p.set(s*.135,.340,.092),hip)
    base.lerp(p.set(-.262,.484,.112),point)
    base.lerp(p.set(-.076,.468+breath*.002,.148),thinking)
    base.lerp(p.set(-.214-.038*hello,.534+.020*hello,.122),wave)
    // A familiar lead hand can return in an ordinary stretch, without
    // repeating the dance or recording another practice.
    const raise=lead&&lead!==s?w.stretch*(.5-.5*cos(clamp((age-.45)/(4.3-.3*expression),0,1)*PI*2)):stretch
    base.lerp(p.set(s*.218,.562,.088),raise)
    base.x+=s*(.086*arc-.042*bend)+.016*sway
    base.y+=.132*arc+.105*s*sway
    base.z+=.045*arc+.056*bend
    base.lerp(p.set(s*.125,.288+.020*w.sleep,.096-.028*w.sleep),rest)
    base.lerp(p.set(s*.082,.332,.112),bowEnv)
    base.lerp(p.set(s*.185,.256+.003*watch,.050+.006*watch),w.watch)
    base.lerp(p.set(s*.184,.256+breath*.002,.052),w.window)
    const tend=w.prune*smooth(.1,1.4,age)*(1-smooth(5.2,6.7,age))
    base.lerp(p.set(-.074,.465,.147),s<0?w.inspect*smooth(.1,1.2,age):0)
    base.lerp(p.set(s*.078+.026*cos(age*2.9),s<0?.444+.037*sin(age*3.3):.348,
      s<0?.312:.269),tend)
    base.lerp(p.set(s*.294,.357,.058),inhale)
    // Contralateral walk swing around natural shoulder vertical line (Z=.044).
    base.lerp(p.set(s*.188,.255+.012*sin(stride)**2,.044+s*.044*cos(stride)),gait)
    base.sub(chestOrigin)

    if(item&&contact){
      const handle=item.hands[i]
      handle.getWorldPosition(goal).applyMatrix4(worldToChest)
      base.lerp(goal,contact.reach)
    }
    if(!started){ease.copy(base);started=true}
    ease.lerp(base,max(contact?.reach||0,1-exp(-dt*19)))

    shoulder.copy(clavRest).add(upperRest)
    clavShift.copy(ease).sub(shoulder)
    const distRaw=clavShift.length()
    const clavAmount=distRaw>1e-5?min(.032,max(0,distRaw-(L+R)*.80)*.72)*(contact?.reach||max(raise,arc)):0
    clavicle.position.copy(clavRest).addScaledVector(clavShift.normalize(),clavAmount)
    shoulder.copy(clavicle.position).add(upperRest)

    // Rest hand hangs smoothly downward along skirt edge; raise only during active gestures/grips.
    dir.copy(ease).sub(shoulder).normalize()
    const raised=max(point,wave,thinking,hip,item?contact?.reach||0:0,raise,arc)
    dir.lerp(p.set(s*.42,-.90,.08).normalize(),(1-clamp(raised,0,1))*.82)
    dir.lerp(p.set(0,.94,.34).normalize(),wave*.82)
    dir.lerp(p.set(-.88,.34,.32).normalize(),point)
    if(item)dir.lerp(p.set(-s*.42,-.04,.91).normalize(),max(contact.reach*.55,contact.grip*.88))
    if(thinking>.001)dir.lerp(p.set(.42,.68,.60).normalize(),thinking*.76)
    if(hip>.001)dir.lerp(p.set(-s*.64,-.54,.55).normalize(),hip*.92)
    dir.normalize()

    reach.copy(ease).sub(shoulder).addScaledVector(dir,-H)
    const stretchHand=smooth(L+R-.018,L+R,reach.length())
    dir.lerp(p.copy(ease).sub(shoulder).normalize(),stretchHand*(1-.85*point)).normalize()
    reach.copy(ease).sub(shoulder).addScaledVector(dir,-H)
    const d=clamp(reach.length(),.018,L+R-.00002)
    reach.setLength(d)

    const along=(d*d+L*L-R*R)/(2*d),out=sqrt(max(0,L*L-along*along))
    pole.set(s*(.62+1.05*hip-.20*point),-.86+.44*hip+.78*point,-.72+.28*hip-.32*point)
    pole.addScaledVector(reach,-pole.dot(reach)/(d*d)).setLength(out).addScaledVector(reach,along/d)
    uDir.copy(pole).normalize()
    fDir.copy(reach).sub(pole).normalize()

    // Anti-kink wrist guard for free gestures: keep forearm->hand bend smooth (while keeping item grips exact).
    const freeWeight=item?1-clamp(contact?.reach||0,0,1):1
    if(freeWeight>.01){
      const ang=acos(clamp(dir.dot(fDir),-1,1)),maxAng=lerp(.32,.62,hip)
      if(ang>maxAng){
        p.copy(fDir).lerp(dir,maxAng/ang).normalize()
        dir.lerp(p,freeWeight).normalize()
      }
    }

    upper.quaternion.setFromUnitVectors(uUnit,uDir)
    invQ.copy(upper.quaternion).invert()
    forearm.quaternion.setFromUnitVectors(fUnit,fDirLocal.copy(fDir).applyQuaternion(invQ))

    invQ.multiplyQuaternions(upper.quaternion,forearm.quaternion).invert()
    hDirLocal.copy(dir).applyQuaternion(invQ).normalize()
    rotAlign.setFromUnitVectors(hUnit,hDirLocal)

    // Palms face softly inward toward the dress (thumbs forward) when relaxed.
    palmGoal.set(-s*.92,-.32,.16)
    if(item)palmGoal.lerp(p.set(-s*.90,-.22,.36),max(contact.reach*.5,contact.grip*.9))
    if(wave>.01)palmGoal.lerp(p.set(0,-.15,.98),wave)
    if(point>.01)palmGoal.lerp(p.set(-.22,-.94,.24),point)
    if(hip>.01)palmGoal.lerp(p.set(-s*.85,-.42,-.28),hip)
    palmGoal.applyQuaternion(invQ).normalize()
    curPalm.copy(palmNormalRest).applyQuaternion(rotAlign)
    projCur.copy(curPalm).addScaledVector(hDirLocal,-curPalm.dot(hDirLocal))
    projGoal.copy(palmGoal).addScaledVector(hDirLocal,-palmGoal.dot(hDirLocal))
    if(projCur.lengthSq()>1e-6&&projGoal.lengthSq()>1e-6){
      projCur.normalize();projGoal.normalize()
      rotTwist.setFromUnitVectors(projCur,projGoal)
      hand.quaternion.multiplyQuaternions(rotTwist,rotAlign)
    }else{
      hand.quaternion.copy(rotAlign)
    }

    hand.updateWorldMatrix(true,false)
    return tip.copy(palmOffset).applyMatrix4(hand.matrixWorld)
  }
}

export async function xiaoyu(scene,tools,encoded){
  const costume=await loadCostume(encoded)
  const items=makeProps(scene,tools)
  const {bones,rootBone,mesh}=costume
  const rimWarmth={value:.28}
  const mat=mesh.material
  if(mat){
    const prevCompile=mat.onBeforeCompile
    mat.customProgramCacheKey=()=>'whale-xiaoyu-glb-v3'
    mat.onBeforeCompile=(shader,renderer)=>{
      prevCompile?.(shader,renderer)
      shader.uniforms.rimWarmth=rimWarmth
      shader.fragmentShader='uniform float rimWarmth;\n'+shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        float rimF=pow(1.-clamp(abs(dot(normalize(vNormal),normalize(vViewPosition))),0.,1.),2.4);
        reflectedLight.directDiffuse+=max(diffuseColor.rgb,vec3(.02))*vec3(1.,.91,.80)*rimF*rimWarmth;`
      )
    }
  }
  const actor=group(scene),body=group(actor)
  actor.userData.dynamic=true
  body.scale.setScalar(scale)
  body.add(rootBone,mesh)

  const arms=[-1,1].map(side=>armSolver(bones,side))
  const legs=[
    {side:1,hip:bones.L_Thigh,knee:bones.L_Calf,ankle:bones.L_Foot,pivot:0},
    {side:-1,hip:bones.R_Thigh,knee:bones.R_Calf,ankle:bones.R_Foot,pivot:0},
  ]
  for(const leg of legs){
    const u=leg.knee.position,v=leg.ankle.position
    leg.upper=hypot(u.y,u.z);leg.lower=hypot(v.y,v.z)
    leg.a=Math.atan2(-u.z,-u.y);leg.b=Math.atan2(-v.z,-v.y)
  }
  const pelvisRest=bones.Pelvis.position.clone()
  const waistRest=bones.Waist.position.clone()
  const chestRest=bones.Chest.position.clone()
  const neckRest=bones.Neck.position.clone()

  const foot=group(scene);foot.userData.dynamic=true
  tools.shadow(foot,0,0,0,1.08,.70)
  const spots=legs.map(({side})=>tools.shadow(foot,side*.088,.002,0,.25,.35))

  const target=new T.Vector3(),hands=[],inverse=new T.Matrix4()
  const state=animationState(),weights=Object.fromEntries(gestureNames.map(id=>[id,0]))
  let started=false, speakingTarget=0

  function update(input,dt){
    if(started&&input.mode==='pause')return
    const {pose,x,z,yaw,stride,speed,elapsed:t,settle,age,turnRate=0,mood='calm'}=input
    const contact=input.contact
    dt=clamp(dt,0,.12)
    const w=weights,ease=started?1-exp(-dt*10):1
    for(const id of gestureNames)w[id]=lerp(w[id],Number(id===pose),ease)
    const dyn=moodMotion(mood),smoothMood=started?1-exp(-dt*4):1
    state.breathFreq=lerp(state.breathFreq,dyn.breathFreq,smoothMood)
    state.breathAmp=lerp(state.breathAmp,dyn.breathAmp,smoothMood)
    state.tailFreq=lerp(state.tailFreq,dyn.tailFreq,smoothMood)
    state.tailAmp=lerp(state.tailAmp,dyn.tailAmp,smoothMood)
    state.earFreq=lerp(state.earFreq,dyn.earFreq,smoothMood)
    state.earAmp=lerp(state.earAmp,dyn.earAmp,smoothMood)
    if(started){
      state.breathPhase+=dt*2.28*state.breathFreq
      state.tailPhase+=dt*state.tailFreq
      state.earPhase+=dt*state.earFreq
    }else{
      state.breathPhase=t*2.28*state.breathFreq
      state.tailPhase=t*state.tailFreq
      state.earPhase=t*state.earFreq
    }

    const rest=pose==='rest'?smooth(0,1,settle):0,sleep=pose==='sleep'?settle:0
    const mount=smooth(0,.58,sleep),recline=smooth(.41,1,sleep)
    const sit=rest+smooth(.11,.42,sleep)*(1-recline)
    const reach=contact?contact.reach*(1-contact.lift):0
    const approach=(pose==='tea'?.225:pose==='work'?.175:pose==='read'?.185:pose==='letter'?.205:.195)*reach
    const tiptoe=(pose==='letter'||pose==='work')?.055*reach*(1-smooth(.35,.85,contact?.lift||0)):0
    const ground=floorAt(x,z)
    state.floor=started?lerp(state.floor,ground,1-exp(-dt*22)):ground
    const rise=.22*rest+1.09*mount+.073*recline+tiptoe
    actor.position.set(x-.435*rest+.353*mount+sin(yaw)*approach,state.floor+rise,z-.226*rest+1.115*mount+.325*recline+cos(yaw)*approach)
    actor.rotation.y=yaw

    const gait=clamp(speed*1.15,0,1)
    const take=pose==='stretch'&&input.practice?.kind==='dance'&&input.practice
    const expression=input.expression??0
    dance(state,take,age,dt,expression,input.pauseAt)
    const {arc,sway,bend}=state
    const dip=.012*gait*cos(stride)**2+.008*bend
    body.position.y=-scale*dip+.11*sin(PI*mount)
    body.rotation.x=-PI/2*recline

    const breath=sin(state.breathPhase)*state.breathAmp,beat=contact?.beat||0,use=contact?.use||0
    const welcomeEnv=w.welcome*(1-smooth(2.2,3.4,age))
    const waveEnv=w.wave*(1-smooth(2.2,3.3,age))
    const bow=w.bow*smooth(.08,1.14,age)*(1-smooth(1.66,2.92,age))
    const stretch=take?0:w.stretch*(.5-.5*cos(min(1,age/(4.3-.3*expression))*PI*2))
    const nod=waveEnv*smooth(.15,.55,age)*(1-smooth(.58,1.16,age))
    const care=(w.inspect+w.prune)*smooth(.12,1.03,age)
    const practice=input.wish?.topic==='roam'&&input.wish.level>=2
    const inhale=practice?(w.window+w.watch)*smooth(0,1,age)*(.5-.5*cos(age*(1.36+.24*expression))):0
    const track=spring(state,'gazeYaw',clamp(input.gaze?.side??0,-.68,.68),10,dt)
    const dipHead=spring(state,'gazeDip',clamp(input.gaze?.down??0,-.22,.5),9,dt)
    const calmGoal=calmPoses.has(pose)?1:0
    state.calm=started?lerp(state.calm,calmGoal,1-exp(-dt*7.5)):calmGoal

    // Subtle contrapposto torso yaw for lifelike S-curve during welcome/wave/think, easing smoothly back to neutral.
    const bodyYaw=.15*welcomeEnv+.08*waveEnv-.06*w.think
    const hipRise=.002*breath+.008*stretch
    const calmScale=lerp(1,.68,state.calm)
    const chestBreath=sin(state.breathPhase-.35)*state.breathAmp*calmScale
    const speak=spring(state,'speakLevel',speakingTarget,12,dt)
    const speakEnv=speak>.01?smooth(.01,.08,speak):0
    bones.Pelvis.position.set(pelvisRest.x,pelvisRest.y+hipRise,pelvisRest.z)
    bones.Pelvis.rotation.set(0,bodyYaw,0)
    bones.Waist.rotation.set(.034*gait-.08*sit+.010*breath+(.078-.055*w.work)*reach+.48*bow-.095*stretch+.024*w.window+.218*care-.062*inhale+.22*dipHead,
      -.045*cos(stride)*gait+.05*welcomeEnv+.052*waveEnv*sin(t*2.93)+.022*w.window*sin(t*.62)+.24*track+.19*sway,
      .024*gait*cos(stride)+.112*sway,'YXZ')
    bones.Waist.position.set(waistRest.x,waistRest.y+.0025*breath+.006*stretch,waistRest.z)
    bones.Chest.position.set(chestRest.x,chestRest.y+.0014*chestBreath,chestRest.z)
    bones.Chest.rotation.set(-.014*chestBreath+.018*care+.028*bow+.012*speakEnv*sin(t*4.2),.014*welcomeEnv,0,'YXZ')

    // Keep resting eye-line horizontal across neutral poses; counter bodyYaw at neck so she looks naturally toward camera.
    bones.Neck.position.set(neckRest.x+.014*welcomeEnv,neckRest.y,neckRest.z)
    const lookDown=use*((w.read+w.work+w.letter)*.14+w.water*.18+w.tea*(.062-.15*beat))-.032*w.window+.016*w.window*cos(t*.52)+.19*care-.07*inhale
    const lookSide=.72*track+.145*w.watch*sin(t*.72)*max(0,1-3*dipHead)+.110*w.think*sin(t*.83)+.040*w.read*use*sin(t*2.43)+.132*w.window*sin(t*.61)+.132*care*sin(age*1.6)
    const pause=pose==='letter'&&input.practice?.kind==='verse'&&input.pauseAt?
      use*smooth(3.65,4.36,age)*(1-smooth(4.92,5.66,age)):0
    bones.Neck.rotation.set(lookDown-.135*pause+.65*dipHead+.096*nod+.128*rest+.012*welcomeEnv+.18*bow-.058*w.think-.115*stretch+
      .058*reach-.006*breath+.010*gait*cos(stride*2),
      lookSide-.24*welcomeEnv+clamp(turnRate*.040,-.17,.17)+.022*sin(t*.89)+.23*sway,
      -bones.Waist.rotation.z+.082*nod-.118*rest,'YXZ')

    // Subtle VRM-style gaze-limited head articulation & curious listening micro-tilt.
    const attentive=(w.watch+w.window+w.think+w.welcome+w.read*.45)*(1-recline)
    const freeTilt=(w.watch+w.wave+w.inspect+w.prune)*(1-recline)*(neutralEyePoses.has(pose)?0:1)
    const speakPitch=.028*speakEnv*(.4+.6*sin(t*5.6))
    const speakYaw=.016*speakEnv*sin(t*3.1)
    const lPitch=clamp(spring(state,'listenPitch',attentive*(.016*sin(t*.53)-.006*chestBreath)+.12*dipHead*w.watch,7.5,dt)+speakPitch,-.26,.26)
    const lYaw=clamp(spring(state,'listenYaw',attentive*.022*sin(t*.37+.5)+.16*track*(1-recline),7.5,dt)+speakYaw,-.34,.34)
    const lRoll=clamp(spring(state,'listenRoll',freeTilt*.028*sin(t*.47+.8)+attentive*.0035*sin(t*.43+1.2),7.5,dt),-.08,.08)
    bones.Head.rotation.set(lPitch,lYaw,lRoll,'YXZ')

    // Critically damped secondary breeze response when outdoors in the courtyard or near the open window.
    const outdoor=smooth(-4.6,-5.6,z)
    const breezeLevel=clamp(outdoor+w.window*.36,0,1)*(1-recline*.85)
    const gust=.55+.45*sin(t*.73)*cos(t*.41+.8)
    const windSway=spring(state,'windSway',breezeLevel*(.65*sin(t*2.15)+.35*sin(t*3.45+1.1))*gust,6.5,dt)
    const windGust=spring(state,'windGust',breezeLevel*(.6+.4*gust),4.5,dt)
    const windTail=spring(state,'windTail',windSway,5.2,dt)

    const twist=spring(state,'yaw',clamp(-turnRate*.062,-.22,.22),7,dt)
    const swing=spring(state,'swing',.128*gait*cos(stride)+.032*breath+.050*w.wave*sin(5.92*t)-.088*sway,9,dt)
    const lag=spring(state,'lag',-.168*gait-.155*bow+.016*cos(state.breathPhase),7,dt)

    bones.Hair_L.rotation.set(lag*.65+windGust*.05,twist*.45+bones.Neck.rotation.y*.22+windSway*.035,swing*.55+.025*breath+windSway*.068)
    bones.Hair_R.rotation.set(lag*.65+windGust*.05,twist*.45+bones.Neck.rotation.y*.22+windSway*.028,swing*.55-.025*breath+windSway*.058)

    // Whale tail curls gracefully out past the right (+X) skirt hem when standing, echoing ds-hero.webp.
    const tailShow=(1-recline)*(1-.6*sit)
    const tailBoost=(1+.42*(w.wave+w.welcome*.5))*(1-.6*recline)*state.tailAmp
    bones.TailBase.rotation.set(.18*tailShow+.075*tailBoost*sin(state.tailPhase*1.8)+windGust*.03,
      -.46*tailShow+twist*.65+.68*recline+.040*tailBoost*sin(state.tailPhase*2.1),
      -.16*tailShow+.052*tailBoost*sin(state.tailPhase*2.62)+swing*1.22+windSway*.048)
    bones.TailTip.rotation.set(.065*tailBoost*sin(state.tailPhase*1.8-.55)+windGust*.045,
      -.22*tailShow+.055*tailBoost*sin(state.tailPhase*2.1-.55),
      .048*tailBoost*sin(state.tailPhase*2.62-.55)+swing*.52+windTail*.068)

    const earBoost=(state.earAmp+.85*w.wave+.45*w.welcome)*(1-.75*recline)
    const earPitch=.028*earBoost*sin(state.earPhase*2.6)
    const earYaw=.040*earBoost*cos(state.earPhase*3.4)
    const earRoll=.055*earBoost*sin(state.earPhase*5.2)
    bones.EarFin_L.rotation.set(earPitch,earYaw,earRoll+windSway*.025)
    bones.EarFin_R.rotation.set(earPitch,-earYaw,-earRoll+windSway*.025)

    bones.Skirt.rotation.set(-.52*sit+.036*gait*cos(2*stride)+windGust*.046+.018*windSway,.068*gait*cos(stride)+twist*.50,-.18*swing-windSway*.055)

    // Eyelid & mouth uniforms (organic occasional double blink; happy closed eyes during stretch too).
    const blinkT=t+.32*sin(t*.746)
    const blinkPhase=blinkT%4.23
    const blink1=smooth(3.69,3.798,blinkPhase)*(1-smooth(3.829,3.981,blinkPhase))
    const doubleGate=smooth(.55,.8,sin(blinkT*.43))
    const blink2=smooth(4.01,4.075,blinkPhase)*(1-smooth(4.095,4.185,blinkPhase))*doubleGate
    const blink=max(blink1,blink2)
    costume.lid.value=max(blink,rest,recline,stretch*.88,bow*.82,w.tea*smooth(.82,1,beat))
    costume.calm.value=state.calm

    const item=items.update(input,actor)
    bones.Chest.updateWorldMatrix(true,false)
    inverse.copy(bones.Chest.matrixWorld).invert()
    const params={weights:w,t,gait,stride,age,contact,item,worldToChest:inverse,dt,breath,inhale,
      stretch,lead:input.wish?.lead,arc,sway,bend,expression}
    arms.forEach((solve,i)=>{hands[i]=solve(params)})

    foot.visible=rest+mount<.14&&tiptoe<.012
    foot.position.set(actor.position.x,ground,actor.position.z)
    foot.rotation.y=yaw
    legs.forEach((leg,i)=>{
      leg.pivot=.016*(1-gait)*smooth(.3,3,Math.abs(turnRate))*max(0,leg.side*sin(t*10.7))**2
      const {z:stepZ,raise}=legStep(leg,stride,gait,dip,sit,t,w.stretch*(1-gait),hipRise)
      spots[i].position.z=stepZ*scale+.025
      spots[i].scale.setScalar(1-raise*8)
    })

    // Track the station during a reach, not every shift of her weight.
    if(contact)target.set(x,ground+.715,z)
    else target.set(actor.position.x,actor.position.y+.715-.52*recline,actor.position.z+.65*recline)
    started=true
  }

  return {
    actor,
    target,
    update,
    items,
    hands,
    head:bones.Head,
    neck:bones.Neck,
    setLight(v){
      costume.setLight(v)
      const level=clamp(Number(v)||0,0,1)
      rimWarmth.value=clamp(.42-level*.22,.18,.42)
      if(mat){
        mat.emissive?.setRGB(1,.96-.04*(1-level),.91-.08*(1-level))
        mat.emissiveIntensity=Math.max(.026,Math.min(.112,(.58-level)*.25))
      }
    },
    setSpeakingLevel(level=0){speakingTarget=clamp(Number(level)||0,0,1)},
  }
}
