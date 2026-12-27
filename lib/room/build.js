import * as T from './three.js'

// Scene units are metres. Rounded solid edges catch light even at a grazing angle.
function bevel(w,h,d,r){
  r=Math.min(r,w*.49,h*.49,d*.49)
  const g=new T.BoxGeometry(w,h,d,r?5:1,r?5:1,r?5:1)
  const {position:p,normal:n,uv}=g.attributes
  const v=new T.Vector3(),c=new T.Vector3(),q=new T.Vector3()
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i)
    q.fromBufferAttribute(n,i)
    if(r){
      for(const [axis,size] of [['x',w],['y',h],['z',d]]){
        const sign=Math.sign(v[axis]),edge=size*.5-r
        const k=Math.round((size*.5-Math.abs(v[axis]))*5/size)
        v[axis]=sign*(edge+r*(1-k/2))
        c[axis]=sign*edge
      }
      const normal=v.clone().sub(c).normalize()
      v.copy(c).addScaledVector(normal,r)
      n.setXYZ(i,normal.x,normal.y,normal.z)
      p.setXYZ(i,v.x,v.y,v.z)
    }
    uv.setXY(i,q.x?v.z:v.x,q.y?v.z:v.y)
  }
  return g
}
const loader=new T.TextureLoader()
export function surface(w,h,draw){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'),w,h)
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  return texture
}
export async function materials(){
  const entries=await Promise.all(['floor','floor-n','oak','oak-n','wool','fabric-n','wall','wall-n'].map(async key=>{
    const tex=await loader.loadAsync(window.roomAssets?.[key]||'./'+key+'.webp')
    if(!key.endsWith('-n'))tex.colorSpace=T.SRGBColorSpace
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.anisotropy=4
    const scale=key.startsWith('floor')?.26:key.startsWith('oak')?.67:1
    tex.repeat.set(scale,scale)
    return [key,tex]
  }))
  const maps=Object.fromEntries(entries),cache=new Map()
  function paint(color,finish='plain'){
    if(color?.isMaterial)return color
    const id=finish+color
    if(cache.has(id))return cache.get(id)
    const wood=['oak','floor','wall','fabric'].includes(finish)
    const size=finish==='floor'?.42:finish==='wall'?.23:finish==='fabric'?.21:.26
    const material=new T.MeshStandardMaterial({color,envMapIntensity:finish==='brass'||finish==='glaze'?.8:.21,roughness:finish==='brass'?.33:finish==='glaze'?.25:finish==='oak'?.56:.84,
      metalness:finish==='brass'?.67:0,...(wood?{map:maps[finish]||null,normalMap:maps[finish+'-n'],normalScale:new T.Vector2(size,size)}:{})})
    if(finish==='wool'){material.map=maps.wool;material.normalMap=maps['fabric-n']}
    cache.set(id,material)
    return material
  }
  return {maps,paint}
}
export const group=(parent,x=0,y=0,z=0,angle=0)=>{
  const g=new T.Group()
  parent.add(g);g.position.set(x,y,z);g.rotation.y=angle
  return g
}
export function buildTools(paint){
  const sphere=new T.SphereGeometry(1,20,14),bevels=new Map(),tubes=new Map()
  const pearl=new T.SphereGeometry(1,10,7),button=new T.SphereGeometry(1,14,10)
  let seed=6174
  const random=()=>((seed=seed*16807%2147483647)/2147483647)
  function mesh(parent,geometry,color,x,y,z,finish){
    const node=new T.Mesh(geometry,paint(color,finish))
    node.position.set(x,y,z);parent.add(node)
    node.castShadow=!node.material.transparent&&!node.material.isMeshBasicMaterial
    node.receiveShadow=true
    return node
  }
  function box(parent,x,y,z,w,h,d,color,r=.01,finish){
    const key=[w,h,d,r].join('/')
    if(!bevels.has(key))bevels.set(key,bevel(w,h,d,r))
    return mesh(parent,bevels.get(key),color,x,y,z,finish)
  }
  function ball(parent,x,y,z,w,h,d,color,finish){
    const r=Math.max(w,h,d)
    const b=mesh(parent,r<.016?pearl:r<.034?button:sphere,color,x,y,z,finish)
    b.scale.set(w,h,d)
    return b
  }
  function cyl(parent,x,y,z,top,bottom,height,color,finish,n=24){
    const key=[top,bottom,height,n].join('/')
    if(!tubes.has(key))tubes.set(key,new T.CylinderGeometry(top,bottom,height,n))
    return mesh(parent,tubes.get(key),color,x,y,z,finish)
  }
  function rod(p,a,b,r,color,finish){
    const v=new T.Vector3(...a),u=new T.Vector3(...b),c=v.clone().lerp(u,.5)
    const obj=cyl(p,c.x,c.y,c.z,r,r,v.distanceTo(u),color,finish,10)
    obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),u.sub(v).normalize())
    return obj
  }
  function curve(parent,points,radius,color,fin,segments=16){
    const path=new T.CatmullRomCurve3(points.map(a=>new T.Vector3(...a)))
    return mesh(parent,new T.TubeGeometry(path,segments,radius,8,false),color,0,0,0,fin)
  }
  const shade=surface(128,128,ctx=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'rgba(26,12,6,.70)');g.addColorStop(.58,'rgba(30,19,15,.34)');g.addColorStop(1,'rgba(30,19,15,0)')
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
  })
  const shadowMat=new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false})
  function shadow(parent,x,y,z,w,d){
    const plane=mesh(parent,new T.PlaneGeometry(w,d),shadowMat,x,y+.004,z)
    plane.rotation.x=-Math.PI/2
    return plane
  }
  return {box,ball,cyl,mesh,rod,curve,paint,random,shadow}
}

// Small material groups are one draw call. Split only dense, opaque groups
// into room-sized cells so the frustum can reject off-camera geometry.
// Keep each source mesh intact, including objects that span multiple cells.
function* spatialBatches(groups){
  const center=new T.Vector3()
  for(const [material,objects] of groups){
    let triangles=0
    for(const {geometry:g} of objects)triangles+=(g.index?.count||g.attributes.position.count)/3
    if(triangles<26000||material.transparent||objects.length===1){
      yield [material,objects]
      continue
    }
    const cells=new Map()
    for(const obj of objects){
      const g=obj.geometry
      if(!g.boundingSphere)g.computeBoundingSphere()
      center.copy(g.boundingSphere.center).applyMatrix4(obj.matrixWorld)
      const key=Math.floor(center.x/5.5)+','+Math.floor(center.z/5.5)
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(obj)
    }
    for(const cell of cells.values())yield [material,cell]
  }
}

// Static furniture is batched once by material. Keep local UVs and transform
// normals correctly, including non-uniform scales on cushions and foliage.
export function batch(root){
  root.updateWorldMatrix(true,true)
  const inverse=root.matrixWorld.clone().invert(),groups=new Map(),originals=new Set()
  root.traverse(obj=>{
    if(!obj.isMesh)return
    if(!groups.has(obj.material))groups.set(obj.material,[])
    groups.get(obj.material).push(obj)
  })
  root.clear()
  for(const [material,objects] of spatialBatches(groups)){
    let length=0,count=0
    for(const {geometry:g} of objects){
      length+=g.attributes.position.count
      count+=g.index?.count||g.attributes.position.count
    }
    const geom=new T.BufferGeometry(),indices=length>65535?new Uint32Array(count):new Uint16Array(count)
    const p=new T.BufferAttribute(new Float32Array(length*3),3)
    const n=new T.BufferAttribute(new Float32Array(length*3),3)
    const uv=new T.BufferAttribute(new Float32Array(length*2),2)
    const color=material.vertexColors?new T.BufferAttribute(new Float32Array(length*3),3):null
    const v=new T.Vector3(),mat=new T.Matrix4(),normal=new T.Matrix3()
    let j=0,offset=0
    for(const obj of objects){
      const g=obj.geometry,a=g.attributes
      originals.add(g)
      mat.multiplyMatrices(inverse,obj.matrixWorld);normal.getNormalMatrix(mat)
      for(let i=0;i<a.position.count;i++){
        v.fromBufferAttribute(a.position,i).applyMatrix4(mat);p.setXYZ(offset+i,v.x,v.y,v.z)
        v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);n.setXYZ(offset+i,v.x,v.y,v.z)
        uv.setXY(offset+i,a.uv.getX(i),a.uv.getY(i))
        if(color)color.setXYZ(offset+i,a.color?.getX(i)??1,a.color?.getY(i)??1,a.color?.getZ(i)??1)
      }
      if(g.index)for(const k of g.index.array)indices[j++]=k+offset
      else for(let k=0;k<a.position.count;k++)indices[j++]=k+offset
      offset+=a.position.count
    }
    geom.setIndex(new T.BufferAttribute(indices,1))
    geom.setAttribute('position',p);geom.setAttribute('normal',n);geom.setAttribute('uv',uv)
    if(color)geom.setAttribute('color',color)
    const obj=new T.Mesh(geom,material)
    obj.castShadow=objects.some(o=>o.castShadow);obj.receiveShadow=true
    root.add(obj)
  }
  for(const g of originals)g.dispose()
}
