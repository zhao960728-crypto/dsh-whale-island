import {createDirector,sheltered} from './behavior.js'
import {banks} from './pond.js'
// Metres. In each action the first facing direction is the approach direction.
// An item belongs to a single world-space dock, both before and after use.
export const docks={
  tea:[.143,.683,1.011,Math.PI],
  read:[-5.322,.776,1.055,-Math.PI/2],
  letter:[5.04,.862,2.256,Math.PI/2],
  work:[4.476,.882,-.413,Math.PI/2],
  water:[2.83,.729,-3.83,Math.PI]
}
export const places={
  welcome:[1.18,.92,-.24],think:[1.18,.92,-.18],wave:[1.18,.92,-.2],
  read:[-4.93,1.055,-Math.PI/2],work:[4.112,-.413,Math.PI/2],letter:[4.636,2.256,Math.PI/2],
  rest:[-1.729,-.786,1.09],sleep:[-2.813,1.75,Math.PI],
  watch:banks.west,tea:[.143,1.477,Math.PI],
  water:[2.83,-3.421,Math.PI],stretch:[1.685,1.632,-.39],bow:[1.18,.92,-.24],
  inspect:[3.45,-3.36,-2.88],prune:[3.24,-3.405,2.94],
  window:[-1.47,-3.53,Math.PI],walk:[2.69,-2.87,-.6]
}
export const activities={auto:'随心',welcome:'指引',wave:'招手',think:'思考',walk:'散步',read:'阅读',
  work:'看平板',letter:'读信',tea:'品茶',water:'浇花',rest:'小憩',sleep:'入睡',watch:'观景',window:'临窗',stretch:'伸展',bow:'鞠躬',pause:'暂停'}
export const smooth=(a,b,v)=>{
  const k=Math.max(0,Math.min(1,(v-a)/(b-a)))
  return k*k*k*(k*(k*6-15)+10)
}
const turnTo={read:1.035,work:-.74,letter:-1.31,tea:.515,water:Math.PI}
export function contactState(pose,progress,age,variation=0){
  if(!Object.hasOwn(docks,pose))return null
  const reach=smooth(.06,.358,progress),grip=smooth(.275,.363,progress)
  const lift=smooth(.366,.68,progress),turn=smooth(.605,.98,progress)
  const use=smooth(.81,1,progress)
  // Keep the contact itself deterministic while varying the intervals
  // between sips and pages. Monotonic phase avoids reversing a moving leaf.
  const seconds=Math.max(0,age-2.85)
  const t=seconds*(1+.1*Math.sin(variation))+.34*(Math.sin(seconds*.67+variation)-Math.sin(variation))
  let beat=0
  if(pose==='read')beat=smooth(1.05,2.45,t%4.9)
  if(pose==='tea')beat=smooth(.3,1.58,t%4.85)*(1-smooth(2.13,3.52,t%4.85))
  if(pose==='letter')beat=smooth(.08,1.18,t)*(1-smooth(4.2,5.88,t))
  if(pose==='work')beat=(.5+.5*Math.sin(t*6.86))**3
  if(pose==='water')beat=smooth(.18,1.14,t)*(1-smooth(2.46,3.78,t))
  const phase=reach<1?'reach':lift===0?'grasp':lift<1?'lift':turn<1?'turn':'use'
  return {id:pose,reach,grip,lift,turn,use,beat:beat*use,phase}
}
export const floorAt=(x,z)=>Math.abs(x)<2.18&&Math.abs(z+.12)<2.465?.053:0
export function clear(x,z,r=.18){
  const zx=z+1.243,xx=x+2.61
  if(Math.abs(x)>5.86-r||z>4.89-r||z< -7.55+r)return false
  if(Math.abs(z+4.98)<r+.19&&Math.abs(x)>.86-r)return false
  if(z< -5.11)return Math.abs(z+7.084)>.12+r||Math.abs(Math.abs(x)-2.51)>.1+r
  return !(x>2.57-r&&x<3.92+r&&z< -3.748+r&&z> -4.34-r)&&
    !(x< -5.28+r&&z> -3.79-r&&z<2.73+r)&&
    !(x< -1.52+r&&z>2.345-r)&&!(z>3.91-r&&x< -1+r)&&
    !(z>4.21-r&&x>.57-r&&x<3.51+r)&&!(x>4.5-r&&z> -3.32-r&&z<.7+r)&&
    Math.hypot(x-4,z+1.61)>.48+r&&!(x>5.06-r&&z>.97-r&&z<3.63+r)&&
    Math.hypot(x+.25,z-.22)>.993+r&&Math.hypot(x+3.93,z+2.21)>.257+r&&
    Math.hypot(Math.abs(x)-4.86,z+3.88)>.36+r&&
    !(Math.abs(.462*xx-.887*zx)<1.56+r&&Math.abs(.887*xx+.462*zx)<.63+r)
}
const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])
const radius=.315
function direct(p,q){
  const count=Math.ceil(dist(p,q)/.07)
  for(let n=0;n<=count;n++){
    const a=n/(count||1)
    if(!clear(p[0]+(q[0]-p[0])*a,p[1]+(q[1]-p[1])*a,radius))return false
  }
  return true
}
// A small visibility graph keeps the route deterministic and avoids per-frame searches.
const nodes=[[0,-5.66],[0,-4.26],[-1.48,-3.53],[-3.38,-3.28],[-4.48,-2.96],[-4.65,-.89],
  [-4.37,1.36],[-2.78,1.678],[-1.59,1.61],[-1.76,.854],[-.69,1.72],[.86,1.67],[1.65,.34],
  [1.07,-1.88],[-.57,-1.3],[2.892,-2.73],[3.02,-.696],[2.845,1.68],[2.47,3.48]]
const links=nodes.map(p=>nodes.map(q=>direct(p,q)?dist(p,q):Infinity))
export function route(from,to){
  if(direct(from,to))return dist(from,to)<.001?[]:[to.slice(0,2)]
  const costs=nodes.map(p=>direct(from,p)?dist(from,p):Infinity),prev=nodes.map(()=>-1)
  const open=new Set(nodes.keys())
  let best=Infinity,last=-1
  while(open.size){
    let i=-1,d=Infinity
    for(const k of open)if(costs[k]<d){i=k;d=costs[k]}
    if(i<0||d>=best)break
    open.delete(i)
    const target=d+dist(nodes[i],to)
    if(target<best&&direct(nodes[i],to)){last=i;best=target}
    for(const j of open)if(d+links[i][j]<costs[j]){
      costs[j]=d+links[i][j];prev[j]=i
    }
  }
  if(last<0)return null
  const path=[to.slice(0,2)]
  for(let i=last;i>=0;i=prev[i])path.unshift(nodes[i])
  return path
}
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const duration=id=>docks[id]?2.85:id==='sleep'?3.34:id==='rest'?1.62:.81
const strolls=['watch','window','tea','read','work','stretch','letter','rest','walk']
export function createMotion({random=Math.random,preferences}={}){
  const director=createDirector(random,preferences)
  let [x,z,yaw]=places.welcome,mode='auto',goal='welcome',pose='welcome',path=[]
  let elapsed=0,age=0,stride=0,speed=0,settle=0,leaving=false,turnRate=0
  let idle=0,pausedMode='auto',brake=false,redirect=false,returnStart=0
  let plan=director.plan(goal,'先和你打个招呼'),perform=plan
  const station=p=>p.id==='watch'&&p.wish?.bank==='east'?banks.east:places[p.id]
  function go(next){
    const id=next.id
    if(!Object.hasOwn(places,id))return
    const steps=route([x,z],station(next))
    if(!steps)return
    const same=station(plan)===station(next)
    plan=next
    if(same&&goal===id&&!leaving&&(pose===id||pose==='walk')){
      // Starting an observation where she is already standing is still new.
      if((next.wish||next.practice)&&pose===id)age=idle=0
      return
    }
    if(!leaving&&pose!=='walk'&&pose!==id&&settle>0&&(docks[pose]||pose==='sleep'||pose==='rest')){
      leaving=true;returnStart=settle
    }
    // Brake along the existing segment before reversing. Replan from the
    // stopped position, without jumping to the next path at full speed.
    if(path.length&&speed>.1&&steps.length){
      const [u,v]=steps[0]
      brake=Math.abs(delta(yaw,Math.atan2(u-x,v-z)))>.77
    }else brake=false
    if(!brake)path=steps
    goal=id
    if(!leaving){age=0;settle=0}
    idle=0
  }
  function select(id){
    if(!Object.hasOwn(activities,id))return
    if(id==='pause'&&mode!=='pause')pausedMode=mode
    mode=id
    if(id==='pause')return
    director.cancel()
    if(id==='auto'){redirect=true;return}
    if(id===pose&&!leaving&&!docks[pose])age=0
    go(director.plan(id))
  }
  function choose(info){
    const priority=director.priority(info,goal)
    if(priority){
      if(priority.id==='window'&&plan.wish&&goal==='watch'){
        priority.wish={...plan.wish,id:'window',reason:priority.reason}
        priority.dwell=10
      }
      else priority.dwell+=28
      go(priority)
    }else if(goal==='water'&&plan.wish&&sheltered(info)&&!leaving&&age<6.2){
      const next=director.plan('prune','先把壶放好，理理叶子就行。')
      next.wish={...plan.wish,id:'prune',label:'理叶',reason:next.reason}
      next.dwell=12
      go(next)
    }else if(redirect||!leaving&&!path.length&&idle>=plan.dwell&&!(goal==='sleep'&&director.sleepy)){
      go(director.choose(info,goal))
    }
    redirect=false
  }
  function strollPose(){
    if(goal==='watch'||z< -4.98)return 'watch'
    if(goal==='window'||(z< -2.5&&x<0))return 'window'
    return goal==='walk'&&x>0?(plan.stop??'watch'):'think'
  }
  function holding(){
    return contactState(pose,settle,age,perform.variation)
  }
  function snapshot(){
    const contact=holding()
    if(contact&&leaving)contact.phase='return'
    return {x,z,yaw,mode,pose,goal,stride,speed,elapsed,settle,age,leaving,contact,turnRate,
      wish:mode==='auto'?plan.wish:null,review:mode==='auto'?plan.review:null,
      practice:mode==='auto'?plan.practice:null,aside:mode==='auto'&&plan.aside,
      later:mode==='auto'?plan.later:null,expression:perform.expression,pauseAt:perform.pauseAt,
      reason:plan.reason,mood:director.mood,variation:perform.variation,pace:perform.pace}
  }
  function tick(dt,info={}){
    if(mode==='pause')return snapshot()
    elapsed+=dt
    const review=mode==='auto'&&age>=3.8?perform.review:null
    director.sense(dt,info,pose,!leaving&&settle===1,review,goal)
    if(mode==='auto')choose(info)
    if(mode==='walk'&&!path.length&&!leaving&&idle>(plan.wait??1.24)){
      const stop=director.choose(info,goal,strolls)
      stop.wait=.83+random()*2.87
      go(stop)
    }
    const oldYaw=yaw
    if(leaving){
      speed=0
      const elapsedRelease=returnStart-settle
      // Ease out of a sip or page turn first. Then retrace the same arc
      // in reverse until both grips and the hands have actually released.
      settle=Math.max(0,settle-dt*(.65+.46*smooth(0,.13,elapsedRelease))/duration(pose))
      const hand=holding()
      if(hand)yaw=places[pose][2]+delta(places[pose][2],turnTo[pose])*hand.turn
      if(settle===0){leaving=false;age=0;idle=0}
    }else if(path.length){
      const [tx,tz]=path[0],d=Math.hypot(tx-x,tz-z),angle=Math.atan2(tx-x,tz-z)
      const diff=delta(yaw,angle)
      yaw+=Math.sign(diff)*Math.min(Math.abs(diff),dt*3.86,Math.abs(diff)*(1-Math.exp(-dt*10)))
      const facing=Math.max(0,Math.cos(delta(yaw,angle)))
      const target=brake?0:facing*Math.min(.973*plan.pace,Math.sqrt(3.76*d))
      speed+=Math.max(-dt*3.7,Math.min(dt*2.53,target-speed))
      const step=Math.min(d,dt*speed)
      x+=(tx-x)*step/(d||1);z+=(tz-z)*step/(d||1)
      if(d<=step+.001){x=tx;z=tz;path.shift()}
      if(brake&&(speed<.01||d<=step+.001)){
        brake=false;speed=0;path=route([x,z],station(plan))||[]
      }
      stride+=step*Math.PI/.31
      pose='walk';settle=0;age=0
    }else{
      const a=station(plan)[2],diff=delta(yaw,a)
      if(!docks[pose]||settle<.35)yaw+=Math.sign(diff)*Math.min(Math.abs(diff)*(1-Math.exp(-dt*10.8)),dt*4.6)
      speed*=Math.exp(-dt*11)
      if(settle>0||Math.abs(diff)<.18||goal===pose){
        pose=mode==='walk'||goal==='walk'?strollPose():goal
        perform=plan
        age+=dt;idle+=dt;settle=Math.min(1,settle+dt/duration(pose))
        if(docks[pose]&&settle>=.35)yaw=a+delta(a,turnTo[pose])*smooth(.605,.98,settle)
      }
    }
    turnRate+=(delta(oldYaw,yaw)/Math.max(.002,dt)-turnRate)*(1-Math.exp(-dt*7))
    return snapshot()
  }
  function restore(saved,now,info,returning=false){
    const initial=elapsed<3&&(mode==='auto'||mode==='pause'&&pausedMode==='auto')
    const continuation=director.restore(saved,now,initial?info:null)
    if(continuation)go(continuation)
    // The pointing gesture is an introduction. On a return she is free
    // to pick up the day directly instead of giving another tour.
    else if(returning&&initial&&goal==='welcome')redirect=true
  }
  return {tick,select,restore,needs:director.needs,
    release(){
      if(mode==='pause'){pausedMode='auto';redirect=true}
      else select('auto')
    },
    resume(){if(mode==='pause')mode=pausedMode;return mode}}
}
