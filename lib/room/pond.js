import {clearWater} from './notebook.js'

// The actor sees the garden from the bank, regardless of the user's camera.
// The same eyes, bridge transform, rails and lotus positions are used on
// each frame. Only the three near koi swim close enough to identify.
export const banks={west:[-.82,-7.12,-2.86],east:[1.54,-6.77,2.96]}
const bridgeSide=(x,z)=>(x+.346)*Math.cos(.228)-(z+11.414)*Math.sin(.228)
export function visibleFish(s,{position:p},covers,occluded){
  const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw)
  const x=s.x+.22*sin,z=s.z+.22*cos,y=.9
  const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz)
  if(d>3.48||d<.6||dx*sin+dz*cos<.68*d||dz>=0)return null
  const side=bridgeSide(p.x,p.z)
  if(Math.abs(side)<.78||side*bridgeSide(x,z)<=0)return null
  const edge=(-7.556-z)/dz
  const across=Math.abs(x+dx*edge),height=y+(p.y-y)*edge
  if(across>=1.23&&(Math.abs(height-.73)<.055||
    Math.abs((across-1.32)/.375-Math.round((across-1.32)/.375))<.112))return null
  for(const cover of covers){
    const f=(cover.y-y)/(p.y-y)
    if(f<=0||f>1)continue
    const a=x+f*dx-cover.x,b=z+f*dz-cover.z
    if(a*a+b*b<(cover.r+.035)**2)return null
  }
  if(occluded?.(x,y,z,p))return null
  const angle=Math.atan2(dx,dz)-s.yaw
  return {d,side:Math.atan2(Math.sin(angle),Math.cos(angle)),down:Math.atan2(y-p.y,d)}
}

export function createObserver(){
  let visit,tracking,first,held,frames
  function reset(){
    visit=tracking=first=null
    held=frames=0
  }
  function observe(s,info,{shoal,covers,occluded},dt){
    if(s.mode==='pause'||s.leaving||s.pose!=='watch'||s.goal!=='watch'||s.settle<1||!clearWater(info)){
      reset()
      return null
    }
    const token=s.mode==='auto'?s.wish:s.mode
    if(token!==visit){reset();visit=token}
    let closest=null
    for(const fish of shoal){
      const view=visibleFish(s,fish,covers,occluded)
      if(view&&(!closest||view.d<closest.d))closest={...view,fish:fish.id}
    }
    // Work with rendered frames, never motion integrator substeps. A
    // suspended tab or a single slow frame cannot complete an observation.
    if(!closest||closest.fish!==tracking||dt>.55){
      tracking=closest?.fish
      held=frames=0
    }else if(dt>0){
      held+=Math.min(dt,.2)
      frames++
      if(!first&&held>=.55&&frames>=3&&s.mode==='auto'&&s.wish)first=tracking
    }
    return {gaze:closest,fish:first}
  }
  reset()
  return {observe,reset}
}
