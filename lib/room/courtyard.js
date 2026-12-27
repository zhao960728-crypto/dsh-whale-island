import * as T from './three.js'
import {group,batch} from './build.js'

// Cache small world-space bounds before the garden is batched for rendering.
// Ray tests then touch only nearby stone, rail and plant geometry. No copy of
// the garden is rendered and no work is done when she is away from the pond.
function shoreTest(garden){
  const zone=new T.Box3(new T.Vector3(-3.5,-.39,-10.8),new T.Vector3(3.5,.94,-6.93))
  const parts=[],ray=new T.Raycaster(),hits=[]
  garden.updateWorldMatrix(true,true)
  garden.traverse(obj=>{
    if(!obj.isMesh||obj.material.transparent)return
    const g=obj.geometry
    if(!g.boundingBox)g.computeBoundingBox()
    const box=g.boundingBox.clone().applyMatrix4(obj.matrixWorld)
    if(!zone.intersectsBox(box))return
    // Use the original CPU vertices with a fixed transform, independent of
    // the concatenated draw mesh. Batch disposal only releases GPU buffers.
    const shape=new T.Mesh(g,obj.material)
    shape.matrixWorld.copy(obj.matrixWorld)
    parts.push({box,shape})
  })
  return (x,y,z,point)=>{
    const {origin,direction}=ray.ray
    origin.set(x,y,z)
    direction.subVectors(point,origin)
    ray.far=direction.length()-.04
    direction.normalize()
    for(const {box,shape} of parts){
      if(!ray.ray.intersectsBox(box))continue
      shape.raycast(ray,hits)
      if(hits.length){hits.length=0;return true}
    }
    return false
  }
}

// The room faces south into a walled water garden. Everything beyond the
// sill is also geometry, so the sight lines change when crossing the gate.
export function courtyard(scene,tools,wood,brass){
  const {box,cyl,mesh,rod,curve,ball,paint,random}=tools
  const garden=group(scene),hall=group(scene)
  const pine=paint('#855139','oak'),tile='#3b4144',ash='#707570',white=paint('#fffff9','wall')
  const lacquer=paint('#7b412b','oak'),red=new T.MeshStandardMaterial({color:'#c73520',emissive:'#dd381a',emissiveIntensity:.58,roughness:.54})
  const bud=new T.MeshStandardMaterial({color:'#ffbd7c',emissive:'#ffa457',emissiveIntensity:1.4})
  const windowLight=new T.MeshStandardMaterial({color:0x30403d,emissive:0xffa25b,emissiveIntensity:0,roughness:.34})
  const pi=Math.PI,{sin,cos}=Math
  // Cached double-sided materials so all thin petals and leaves merge cleanly in batch().
  const twoSided=new Map()
  function sheetMat(color,roughness=.58){
    if(!twoSided.has(color)){
      const m=new T.MeshStandardMaterial({color,roughness,side:T.DoubleSide})
      twoSided.set(color,m)
    }
    return twoSided.get(color)
  }
  // Smooth tapered branch geometry along a 3D Catmull-Rom curve (with valid normals & UVs for batch()).
  function taperBranch(parent,pts,r0,r1,color,tubular=14,radial=7,gnarl=0){
    const path=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)))
    const frames=path.computeFrenetFrames(tubular,false)
    const verts=[],uvs=[],ids=[],v=new T.Vector3()
    for(let i=0;i<=tubular;i++){
      const t=i/tubular,pt=path.getPointAt(t)
      const N=frames.normals[i],B=frames.binormals[i]
      const knot=gnarl?1+gnarl*sin(t*pi*5.5)*sin(t*pi):1
      const r=(r0+(r1-r0)*Math.pow(t,.82))*knot
      for(let j=0;j<=radial;j++){
        const a=j/radial*pi*2,ca=cos(a),sa=sin(a)
        v.copy(pt).addScaledVector(N,ca*r).addScaledVector(B,sa*r)
        verts.push(v.x,v.y,v.z)
        uvs.push(j/radial,t)
        if(i<tubular&&j<radial){
          const k=i*(radial+1)+j,m=k+radial+1
          ids.push(k,m,k+1,k+1,m,m+1)
        }
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(verts,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
    g.setIndex(ids);g.computeVertexNormals()
    mesh(parent,g,color,0,0,0)
    return path
  }
  // Reusable botanical geometries: 5-petal cupped plum blossom petal, bamboo lanceolate leaf,
  // notched floating lily pad, emergent ruffled lotus leaf, pointed lotus petal & iris blade.
  const plumPetalGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,7,7),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=sin(Math.pow(Math.max(0,v),.58)*pi)*(.56+.12*sin(v*pi))
      const notch=1-.055*Math.exp(-s*s*20)*T.MathUtils.smoothstep(v,.82,1)
      const x=s*w,y=v*notch*.96
      const z=.22*sin(v*pi)+.14*(1-s*s)*sin(v*pi)-.06*v*v
      p.setXYZ(i,x,y,z)
    }
    g.computeVertexNormals()
    return g
  })()
  const bambooBladeGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,3,8),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=.125*sin(Math.pow(Math.max(0,v),.55)*pi)*(1-.22*v)
      const x=s*w,y=v*(1-.11*v*v)
      const z=Math.abs(s)*.016-.24*v*v
      p.setXYZ(i,x,y,z)
    }
    g.computeVertexNormals()
    return g
  })()
  const floatingPadGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,24,5),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const u=p.getX(i)+.5,r=.04+.96*(p.getY(i)+.5)
      const a=.17+u*(pi*2-.34)
      const rim=.024*Math.pow(r,4)+.006*sin(a*11)*r
      p.setXYZ(i,cos(a)*r,rim,sin(a)*r)
    }
    g.computeVertexNormals()
    return g
  })()
  const emergentPadGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,38,9),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const u=p.getX(i)+.5,r=.025+.975*(p.getY(i)+.5),a=u*pi*2
      const saucer=.038*Math.pow(r,1.35)-.032*Math.pow(r,3.1)
      const ruffle=.025*sin(a*7+r*1.8)*Math.pow(r,2.2)+.011*cos(a*13)*Math.pow(r,2.6)
      p.setXYZ(i,cos(a)*r,saucer+ruffle,sin(a)*r)
    }
    g.computeVertexNormals()
    return g
  })()
  const lotusPetalGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,6,8),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=.38*sin(Math.pow(Math.max(0,v),.62)*pi)*(1-.18*v)
      const x=s*w,y=v
      const z=.16*sin(v*pi)+.11*(1-s*s)*sin(v*pi)
      p.setXYZ(i,x,y,z)
    }
    g.computeVertexNormals()
    return g
  })()
  const irisBladeGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,3,10),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=.042*sin(Math.pow(Math.max(0,v),.45)*pi)*(1-.25*v)
      p.setXYZ(i,s*w,v*cos(v*.52),Math.abs(s)*.01+.34*v*v)
    }
    g.computeVertexNormals()
    return g
  })()
  // Three smooth sculpted Taihu limestone variants (high-subdivision displaced spheres with smooth normals).
  const taihuGeos=[0,1,2].map(variant=>{
    const g=new T.SphereGeometry(1,18,14),p=g.attributes.position
    const ph=variant*2.17
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const hollow=Math.pow(Math.max(0,sin(x*2.7+z*2.5+ph)),2)*.22
      const ridge=.18*sin(x*3.1+y*2.3+ph)+.14*cos(z*3.4-y*1.9+ph*.7)
      const k=.88+ridge-hollow
      p.setXYZ(i,x*k,y*(.92+.1*sin(z*2.6+ph)),z*k)
    }
    g.computeVertexNormals()
    return g
  })
  function arc(g,x,y,z,r,t,mat,start=0,end=2*pi){
    const shape=new T.TorusGeometry(r,t,9,78,end-start)
    return mesh(g,shape,mat,x,y,z).rotateZ(start)
  }
  function lantern(g,x,y,z,size=1){
    const p=group(g,x,y,z);p.scale.setScalar(size)
    cyl(p,0,.546,0,.012,.012,.51,wood)
    for(const s of [-1,1]){
      cyl(p,0,.284*s,0,.119,.119,.049,wood)
      cyl(p,0,.25*s,0,.164,.164,.024,brass)
    }
    ball(p,0,0,0,.254,.29,.254,red)
    for(let n=0;n<12;n++){
      const a=n*pi/6,q=group(p,0,0,0,a)
      curve(q,[[.12,-.25,0],[.234,-.12,0],[.255,0,0],[.234,.12,0],[.12,.25,0]],.004,brass,'',9)
    }
    cyl(p,0,-.368,0,.014,.014,.135,brass)
    ball(p,0,-.425,0,.044,.046,.044,brass)
    cyl(p,0,-.57,0,.034,.058,.24,'#b52e21')
  }
  function lattice(g,x,y,z,w,h,rows,columns){
    const family=group(g,x,y,z)
    for(let i=0;i<=columns;i++)box(family,w*(i/columns-.5),0,0,.032,h,.042,wood,0)
    for(let j=0;j<=rows;j++)box(family,0,h*(j/rows-.5),0,w,.032,.046,wood,0)
    for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
      const xx=w*((i+.5)/columns-.5),yy=h*((j+.5)/rows-.5),a=w/columns*.24,b=h/rows*.27
      for(const s of [-1,1]){
        box(family,xx+s*a,yy,.013,.022,2*b,.026,wood,0)
        box(family,xx,yy+s*b,.013,2*a,.022,.028,wood,0)
        box(family,xx+s*(a+.25*w/columns)/2,yy,.017,w/columns*.53,.023,.023,wood,0)
      }
    }
  }
  function moonGate(p,x,z,r,w,h,mat,trim){
    const shape=new T.Shape()
    shape.moveTo(-w/2,0);shape.lineTo(w/2,0);shape.lineTo(w/2,h);shape.lineTo(-w/2,h);shape.closePath()
    const circle=new T.Path();circle.absarc(0,r+.04,r,0,pi*2,true);shape.holes.push(circle)
    const geo=new T.ExtrudeGeometry(shape,{depth:.16,curveSegments:56,bevelEnabled:false})
    mesh(p,geo,mat,x,0,z-.08)
    for(const s of [-1,1])arc(p,x,r+.04,z+.083*s,r,.072,trim)
    arc(p,x,r+.04,z+.09,r+.09,.012,brass)
  }
  const darkBronze=paint('#927042','brass')
  moonGate(hall,0,-4.98,1.766,4.274,4,white,wood)
  // Low rounded bluestone & walnut threshold sill + carved drum-base spandrel stones at the moon gate base.
  box(hall,0,.013,-4.98,2.24,.026,.26,'#767d78',.012)
  box(hall,0,.024,-4.98,1.72,.009,.175,wood,.004)
  for(const s of [-1,1]){
    box(hall,s*1.42,.096,-4.98,.46,.192,.27,'#6f7772',.042)
    cyl(hall,s*1.21,.152,-4.98,.084,.084,.258,'#7c837d','',20).rotation.x=pi/2
    cyl(hall,s*1.21,.152,-4.98,.088,.088,.042,darkBronze,'',20).rotation.x=pi/2
  }
  for(const side of [-1,1]){
    const x=side*3.568
    box(hall,side*5.49,2,-5,.999,4,.21,white,0)
    for(const k of [2.128,5.003]){
      cyl(hall,side*k,1.99,-4.93,.102,.115,3.98,wood)
      cyl(hall,side*k,.12,-4.93,.152,.163,.24,ash)
      cyl(hall,side*k,3.57,-4.93,.158,.148,.09,brass)
    }
    box(hall,x,.393,-4.988,2.88,.786,.162,pine,0)
    for(let i=-1;i<=1;i++){
      const xc=x+i*.902
      box(hall,xc,.39,-4.893,.836,.563,.053,wood)
      box(hall,xc,.39,-4.856,.741,.45,.03,pine)
      box(hall,xc,.39,-4.836,.233,.233,.028,wood).rotation.z=pi/4
    }
    for(const y of [.08,.813,3.169,3.637])box(hall,x,y,-4.954,2.92,.095,.223,wood)
    // Antique dark-bronze L-shaped corner brackets (暗铜包角) framing the lattice windows.
    for(const sx of [-1,1])for(const [cy,sy] of [[.866,1],[3.116,-1],[3.222,1],[3.584,-1]]){
      const cx=x+sx*1.395
      box(hall,cx-sx*.048,cy,-4.954,.12,.024,.234,darkBronze,.003)
      box(hall,cx,cy+sy*.048,-4.954,.024,.12,.234,darkBronze,.003)
    }
    for(const mx of [-.824,.824])for(const [cy,sy] of [[.866,1],[3.116,-1]]){
      box(hall,x+mx,cy,-4.954,.096,.022,.232,darkBronze,.003)
      box(hall,x+mx,cy+sy*.038,-4.954,.022,.086,.232,darkBronze,.003)
    }
    lattice(hall,x,3.407,-4.961,2.809,.459,1,7)
    for(const dx of [-1.112,1.112])lattice(hall,x+dx,1.987,-4.964,.575,2.291,4,1)
    box(hall,x,3.825,-4.946,2.887,.333,.211,white,0)
    lantern(hall,side*2.147,2.992,-4.377,.893)
    lantern(garden,side*3.56,2.626,-6.783,.791)
    box(hall,side*5.92,.128,0,.131,.25,10,pine,0)
    box(hall,side*5.91,3.763,0,.158,.289,10,wood,0)
    box(hall,side*5.86,3.574,0,.164,.05,10,brass,0)
    for(let i=-2;i<=2;i++){
      const g=group(hall,side*5.702,3.25,i*2.206)
      for(let n=0;n<4;n++)box(g,-side*n*.093,n*.128,0,.36+n*.124,.124,.23+n*.085,wood,.01)
    }
  }
  // Grey glazed tiles, raised ridge ends, plaster gables, wood lattice shutters.
  function roof(parent,x,y,z,w,d,rise){
    const g=group(parent,x,y,z)
    for(const side of [-1,1]){
      const sideRoof=group(g,0,0,0,side<0?pi:0)
      const shape=t=>rise*(1-t)*(1-t*.53)
      const pos=(u,t)=>[u,shape(t)+.36*Math.pow(Math.abs(u)*2/w,6)*t*t,t*d]
      const n=Math.ceil(w*5.3),m=6,verts=[],ids=[],uv=[]
      for(let i=0;i<=n;i++){
        const u=w*(i/n-.5)
        for(let k=0;k<=m;k++){
          verts.push(...pos(u,k/m));uv.push(i/n,k/m)
          const index=i*(m+1)+k
          if(i<n&&k<m)ids.push(index,index+1,index+m+1,index+1,index+m+2,index+m+1)
        }
        curve(sideRoof,[0,.29,.66,1].map(t=>pos(u,t)),.035,tile,'',7)
      }
      const geom=new T.BufferGeometry()
      geom.setAttribute('position',new T.Float32BufferAttribute(verts,3));geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geom.setIndex(ids);geom.computeVertexNormals()
      const cover=paint('#535960')
      cover.side=T.DoubleSide
      mesh(sideRoof,geom,cover,0,0,0)
      const edge=Array.from({length:13},(_,i)=>pos(w*(i/12-.5),1))
      curve(sideRoof,edge,.072,tile,'',36)
      for(const s of [-1,1]){
        const corner=pos(s*w*.5,1)
        curve(sideRoof,[pos(s*(w*.5-.35),1),corner,[corner[0]+s*.16,corner[1]+.24,corner[2]+.16]],.056,tile,'',10)
      }
    }
    rod(g,[-w*.5,rise,0],[w*.5,rise,0],.084,tile)
    for(const s of [-1,1])curve(g,[[s*(w*.5-.36),rise,0],[s*w*.5,rise+.086,0],[s*(w*.5+.15),rise+.33,0]],.066,tile)
  }
  function house(x,z,w,h,rotation=0){
    const g=group(garden,x,-.33,z,rotation)
    box(g,0,h/2,0,w,h,3.83,white,0)
    box(g,0,.375,0,w+.09,.77,3.94,ash,0)
    for(let y=.89;y<h-1;y+=2.53){
      for(let i=-1;i<=1;i++){
        const f=group(g,i*w*.292,y+.745,1.962)
        box(f,0,0,0,1.51,1.526,.088,wood,0)
        box(f,0,0,.049,1.356,1.38,.041,windowLight,0)
        lattice(f,0,0,.094,1.39,1.419,2,3)
      }
    }
    // Stepped Jiangnan horse-head gable walls (Matouqiang) with grey-tile caps.
    for(const s of [-1,1]){
      const gx=s*(w*.5-.117)
      for(const [dy,hh,dd] of [[.12,1.32,4.08],[.78,.72,2.72],[1.26,.54,1.46]]){
        box(g,gx,h+dy,0,.236,hh,dd,white,0)
        box(g,gx,h+dy+hh/2+.055,0,.29,.11,dd+.16,tile,0)
        for(const sz of [-1,1]){
          const zTip=sz*(dd/2+.06),yTip=h+dy+hh/2+.08
          curve(g,[[gx,yTip-.03,zTip-sz*.16],[gx,yTip,zTip],[gx,yTip+.11,zTip+sz*.1]],.042,tile,'',8)
        }
      }
    }
    roof(g,0,h-.14,0,w+.935,2.572,1.351)
    box(g,0,h-.27,1.975,w,.177,.212,pine)
  }
  house(-5.797,-19.426,6.71,5.62,.192)
  house(1.563,-20.097,7.62,3.782,-.117)
  house(8.245,-18.563,5.91,5.392,-.423)
  for(const s of [-1,1]){
    const wall=group(garden,s*7.96,-.34,-10,-s*pi/2)
    box(wall,0,1.424,0,13,2.85,.226,white,0)
    box(wall,0,.321,.038,13,.647,.286,ash,0)
    roof(wall,0,2.826,0,13.431,.432,.195)
    // Stepped Matouqiang tiers along the east/west courtyard enclosure walls.
    for(const [tx,th,tw] of [[-4.2,3.35,3.2],[-1.1,3.78,3.1],[2.1,4.22,3.2],[5.1,4.62,2.8]]){
      box(wall,tx,th-.38,0,tw,.76,.24,white,0)
      box(wall,tx,th+.04,0,tw+.18,.11,.34,tile,0)
      for(const sx of [-1,1]){
        const xt=tx+sx*(tw/2+.08)
        curve(wall,[[xt-sx*.14,th+.04,0],[xt,th+.07,0],[xt+sx*.1,th+.19,0]],.042,tile,'',8)
      }
    }
    house(s*11.363,-10.993,7.371,4.41,-s*pi/2)
  }
  const bank=group(garden,0,-.34,-15.612)
  box(bank,0,.226,0,16,.71,2.12,ash,.012)
  moonGate(bank,-1.165,0,1.41,5.15,3.19,white,tile)
  for(const [x,w] of [[-6.009,4.534],[4.723,6.61]])box(bank,x,1.593,0,w,3.19,.16,white,0)
  roof(bank,0,3.124,0,16.73,.634,.27)
  for(const x of [-5.7,3.69,6.23]){
    box(bank,x,1.746,.115,1.365,1.26,.1,'#4e6a5b',0)
    lattice(bank,x,1.746,.18,1.374,1.269,3,3)
  }
  for(let i=0;i<16;i++){
    const x=(i-8)*3.71,top=4.5+random()*4
    const ridge=mesh(garden,new T.IcosahedronGeometry(1,1),i%2?'#65807a':'#7d9183',x,1,-27-random()*6)
    ridge.scale.set(6+random()*6,top,6)
  }
  // Waterside gallery, curved grey-tile flying eaves, hunchback bridge, stone revetment, lotus & koi.
  box(garden,0,-.121,-6.381,12,.238,2.833,paint('#ceb99c','floor'),0)
  box(garden,0,-.237,-7.798,12,.391,.186,ash,0)
  box(garden,0,3.896,-6.196,12,.173,2.551,white,0)
  // Curved grey-tile roof and upturned flying eaves over the waterside gallery.
  const galRoof=group(garden,0,3.98,-6.36)
  box(galRoof,0,.22,.02,12.2,.24,2.75,tile,0)
  for(let i=-16;i<=16;i++){
    curve(galRoof,[[i*.38,.36,1.3],[i*.38,.25,0],[i*.38,.08,-1.35]],.042,tile,'',8)
  }
  rod(galRoof,[-6.25,.37,1.3],[6.25,.37,1.3],.068,tile)
  for(const s of [-1,1]){
    curve(galRoof,[[s*5.5,.09,-1.35],[s*6.15,.14,-1.35],[s*6.42,.38,-1.5]],.054,tile,'',10)
    curve(galRoof,[[s*5.6,.35,1.3],[s*6.2,.41,1.3],[s*6.46,.6,1.36]],.058,tile,'',10)
  }
  for(const x of [-5.84,-2.51,2.51,5.84]){
    cyl(garden,x,1.789,-7.084,.078,.099,3.582,wood)
    cyl(garden,x,.189,-7.084,.144,.185,.378,ash)
  }
  for(const y of [3.568,3.744])box(garden,0,y,-7.075,12,.149,.179,wood,0)
  for(let i=-16;i<=16;i++)box(garden,i*.37,3.699,-6.331,.096,.125,2.511,wood,0)
  for(const s of [-1,1]){
    for(const y of [.148,.73])box(garden,s*3.643,y,-7.557,4.738,.062,.081,pine,0)
    for(let k=0;k<=12;k++)box(garden,s*(1.32+k*.375),.44,-7.556,.055,.666,.061,wood,0)
    for(const x of [1.232,3.669,5.929]){
      box(garden,s*x,.431,-7.568,.142,.865,.146,wood)
      ball(garden,s*x,.912,-7.569,.099,.082,.099,brass)
    }
  }
  for(const s of [-1,1]){
    const end=group(garden,s*5.951,0,-6.353,-s*pi/2)
    box(end,0,1.91,0,2.748,3.82,.138,white,0)
    box(end,0,.157,.075,2.74,.315,.086,pine,0)
    box(end,0,1.853,.088,1.746,2.275,.061,wood,0)
    box(end,0,1.853,.131,1.616,2.152,.031,windowLight,0)
    lattice(end,0,1.853,.169,1.618,2.149,4,3)
  }
  const path=group(garden,-.346,0,-11.414,.228)
  const crest=t=>.682*Math.cos(t*pi/7.42)
  // Continuous curved bluestone arch vault soffit & carved side arch fascia bands (青石拱券侧壁石雕边带).
  {
    const segs=32,span=3.72
    const buildRibbon=(x0,x1,yOff0,yOff1,col)=>{
      const g=new T.PlaneGeometry(1,1,1,segs),p=g.attributes.position
      for(let i=0;i<p.count;i++){
        const u=p.getX(i)+.5,v=p.getY(i)+.5
        const z=(v-.5)*span*2,cy=crest(z)
        p.setXYZ(i,x0+(x1-x0)*u,cy+yOff0+(yOff1-yOff0)*u,z)
      }
      g.computeVertexNormals()
      mesh(path,g,sheetMat(col,.74),0,0,0)
    }
    buildRibbon(-.68,.68,-.28,-.28,'#6c716b')
    for(const s of [-1,1]){
      buildRibbon(s*.676,s*.676,-.03,-.28,'#858981')
      const trimPts=Array.from({length:17},(_,k)=>{const z=(k/16-.5)*span*2;return [s*.684,crest(z)-.035,z]})
      const lowPts=Array.from({length:17},(_,k)=>{const z=(k/16-.5)*span*2;return [s*.682,crest(z)-.265,z]})
      curve(path,trimPts,.026,'#a3a69c','',28)
      curve(path,lowPts,.024,'#71766f','',28)
    }
  }
  const postFinialGeo=new T.LatheGeometry([
    [0,0],[.054,.005],[.042,.028],[.064,.065],[.052,.108],[.024,.145],[0,.168]
  ].map(([x,y])=>new T.Vector2(x,y)),16)
  const stepTones=['#aca99e','#9ea096','#b4b3a7','#969990']
  for(let i=0;i<21;i++){
    const z=(i-10)*.363,y=crest(z)
    const stair=box(path,0,y-.121,z,1.345,.229,.369,stepTones[i%4],.014)
    stair.rotation.x=.29*Math.sin(z*pi/7.42)
    if(i%4===0)for(const s of [-1,1]){
      box(path,s*.609,y+.32,z,.105,.772,.121,ash,.012)
      box(path,s*.609,y+.715,z,.132,.032,.142,'#8d9189',.006)
      // Carved upright-lotus stone baluster capital (仰莲雕饰石柱头).
      const cap=group(path,s*.609,y+.732,z)
      for(let p=0;p<8;p++){
        const holder=group(cap,0,0,0,p*pi/4)
        const pet=mesh(holder,lotusPetalGeo,sheetMat('#9da097',.68),0,0,.028)
        pet.scale.set(.055,.068,.05);pet.rotation.x=.68
      }
      mesh(cap,postFinialGeo,'#969a91',0,.012,0)
    }
  }
  // Weathered moss cushions where the stone bridge abutments meet the shoreline rocks.
  for(const sz of [-1,1])for(const sx of [-1,1]){
    ball(path,sx*.58,-.18,sz*3.62,.19,.07,.22,'#4b6f3e')
    ball(path,sx*.38,-.21,sz*3.76,.14,.055,.16,'#5d8149')
  }
  for(const s of [-1,1])for(const y of [.248,.63])curve(path,Array.from({length:7},(_,i)=>[s*.61,crest((i-3)*1.21)+y,(i-3)*1.21]),.049,ash)
  const water=new T.MeshStandardMaterial({color:'#477f76',roughness:.215,metalness:.26})
  const pond=mesh(scene,new T.PlaneGeometry(16.7,8.12,96,56),water,0,-.277,-11.351)
  const pos=pond.geometry.attributes.position
  for(let i=0;i<pos.count;i++)pos.setZ(i,.022*random()+.018*Math.sin(pos.getX(i)*3.7+pos.getY(i)*1.495))
  pond.geometry.computeVertexNormals()
  pond.rotation.x=-pi/2
  // Dark stone pond bed beneath the translucent water surface.
  box(garden,0,-.56,-11.35,16.8,.08,8.2,'#192f32',0)
  // Floating V-notched lily pads, emergent cupped lotus leaves, multi-petal lotus blooms, arrow buds & seedpods.
  const padColors=['#487846','#588851','#65915b','#3f6d40']
  function lotusBloom(x,y,z,sc,openness=1){
    const b=group(garden,x,y,z,random()*pi*2)
    b.scale.setScalar(sc)
    b.rotation.x=(random()-.5)*.16;b.rotation.z=(random()-.5)*.16
    if(openness>.5){
      for(let ring=0;ring<2;ring++){
        const count=ring?6:8,tilt=ring?.46:.92,len=ring?.092:.112
        const mat=sheetMat(ring?'#f39eb2':'#fce7ec',.52)
        for(let j=0;j<count;j++){
          const a=(j+(ring?.5:0))*pi*2/count
          const holder=group(b,0,0,0,a)
          const pet=mesh(holder,lotusPetalGeo,mat,0,0,.012)
          pet.scale.set(len*.88,len,len*.75)
          pet.rotation.x=tilt
        }
      }
      cyl(b,0,.028,0,.028,.012,.038,'#8fa84e','',12)
      mesh(b,new T.TorusGeometry(.024,.005,5,14),'#eab949',0,.024,0).rotation.x=pi/2
    }else{
      const mat=sheetMat('#e57892',.5)
      for(let j=0;j<5;j++){
        const holder=group(b,0,0,0,j*pi*2/5)
        const pet=mesh(holder,lotusPetalGeo,mat,0,0,.005)
        pet.scale.set(.062,.096,.055)
        pet.rotation.x=.2
      }
      cyl(b,0,-.004,0,.014,.007,.016,'#466a3f','',8)
    }
  }
  const covers=[]
  for(let i=0;i<82;i++){
    const x=(i%2?1:-1)*(1.45+random()*5.75),z=-8.18-random()*5.85,r=.115+random()*.225
    const y=-.242+random()*.02
    const pad=mesh(garden,floatingPadGeo,sheetMat(padColors[i%4],.62),x,y,z)
    covers.push({x,y,z,r})
    pad.scale.set(r,1,r*.95)
    pad.rotation.set((random()-.5)*.06,random()*pi*2,(random()-.5)*.06)
    if(i%6===0)lotusBloom(x+(random()-.5)*.08,y+.025,z+(random()-.5)*.08,.88+random()*.28,i%12===0?1:.3)
  }
  // Tall emergent ruffled lotus leaves ("亭亭出水荷叶"), tall blooms, buds and nodding green-ochre seedpods.
  const emergentSpots=[
    [-2.15,-9.15],[-2.65,-9.65],[-1.82,-10.15],[-3.15,-10.45],[-2.4,-12.65],[-1.75,-13.15],
    [1.85,-8.95],[2.42,-9.45],[2.95,-10.05],[2.15,-10.65],[3.35,-11.65],[2.25,-12.85],
    [1.55,-13.45],[-3.55,-12.15],[3.85,-9.35],[-1.45,-8.65]
  ]
  emergentSpots.forEach(([ex,ez],idx)=>{
    const h=.12+random()*.34,leanX=(random()-.5)*.16,leanZ=(random()-.5)*.16
    taperBranch(garden,[[ex,-.34,ez],[ex+leanX*.5,-.1+h*.45,ez+leanZ*.5],[ex+leanX,h,ez+leanZ]],.011,.007,'#476c40',8,6)
    const r=.19+random()*.13
    const leafGroup=group(garden,ex+leanX,h,ez+leanZ,random()*pi*2)
    covers.push({x:ex+leanX,y:h,z:ez+leanZ,r})
    leafGroup.rotation.x=(random()-.5)*.34;leafGroup.rotation.z=(random()-.5)*.34
    const leafNode=mesh(leafGroup,emergentPadGeo,sheetMat(padColors[(idx+1)%4],.56),0,0,0)
    leafNode.scale.set(r,.85+random()*.3,r)
    cyl(leafGroup,0,.005,0,.018,.015,.005,'#c2d48e','',10)
    if(idx%2===0){
      const fx=ex+(random()-.5)*.24,fz=ez+(random()-.5)*.24,fh=h+.06+random()*.16
      const bx=(random()-.5)*.12,bz=(random()-.5)*.12
      taperBranch(garden,[[fx,-.34,fz],[fx+bx*.5,-.08+fh*.5,fz+bz*.5],[fx+bx,fh,fz+bz]],.009,.006,'#4d7244',8,6)
      if(idx%6===4){
        const pod=group(garden,fx+bx,fh,fz+bz,random()*pi*2)
        pod.rotation.z=.28
        cyl(pod,0,.022,0,.034,.01,.046,'#7d9649','',12)
        for(let s=0;s<5;s++){
          const sa=s*pi*2/5
          ball(pod,.015*cos(sa),.046,.015*sin(sa),.004,.003,.004,'#3e4d27')
        }
      }else lotusBloom(fx+bx,fh,fz+bz,.95+random()*.25,idx%4===0?1:.25)
    }
  })
  // Smooth sculpted Taihu limestone revetment along the gallery edge, east/west shores and far bank.
  const rockTints=['#6d7a73','#56645e','#7c8880','#4d5b56']
  function placeTaihu(x,y,z,sx,sy,sz,idx){
    const rock=mesh(garden,taihuGeos[idx%3],rockTints[idx%4],x,y,z)
    rock.scale.set(sx,sy,sz)
    rock.rotation.set((random()-.5)*.32,random()*pi*2,(random()-.5)*.36)
  }
  function irisTuft(x,y,z,sc=1){
    const t=group(garden,x,y,z,random()*pi*2)
    t.scale.setScalar(sc)
    const cols=[sheetMat('#477240',.56),sheetMat('#5a864b',.56),sheetMat('#3c6337',.56)]
    for(let k=0;k<9;k++){
      const a=k*pi*2/9+(random()-.5)*.25,len=.36+random()*.34
      const holder=group(t,0,0,0,a)
      const b=mesh(holder,irisBladeGeo,cols[k%3],0,0,.01)
      b.scale.set(.75+random()*.35,len,.65+random()*.45)
      b.rotation.x=.14+random()*.32
    }
  }
  for(let i=0;i<28;i++){
    const x=-6.7+i*.49+(random()-.5)*.22,z=-7.92-random()*.32
    placeTaihu(x,-.22+random()*.08,z,.38+random()*.35,.24+random()*.26,.32+random()*.26,i)
    if(i%4===1&&Math.abs(x)>1.6)irisTuft(x+(random()-.5)*.18,-.24,z-.12,.75+random()*.35)
  }
  for(let j=0;j<44;j++){
    const s=j%2?1:-1,x=s*(4.25+random()*3.25),z=-8.35-random()*6.5
    placeTaihu(x,-.17,z,.66+random()*.34,.28+random()*.78,.56+random()*.28,j)
    if(j%3===0)placeTaihu(x-s*.28,-.22,z+.22,.38+random()*.24,.22+random()*.32,.35+random()*.2,j+1)
    if(j%5===0)irisTuft(x-s*.34,-.25,z,.85+random()*.4)
  }
  for(let i=0;i<18;i++){
    const x=-6.6+i*.78+(random()-.5)*.25,z=-14.78-random()*.42
    if(Math.abs(x+1.16)<1.35)continue
    placeTaihu(x,-.19+random()*.1,z,.46+random()*.4,.26+random()*.36,.38+random()*.26,i)
    if(i%3===0)irisTuft(x,-.24,z+.2,.8+random()*.35)
  }
  // Xiaoxiang slender bamboo: gently bowed tapering culms, realistic subtle node rings (1.07x) & lanceolate leaf fans.
  const bamLeafMats=['#4e7a39','#3f6934','#6d9146','#5b8540'].map(c=>sheetMat(c,.55))
  function bamboo(x,z,height){
    const g=group(garden,x,-.246,z,random()*pi*2)
    const segs=9,leanX=(random()-.5)*.34,leanZ=(random()-.5)*.28
    const rBase=.028+height*.0024,rTop=.01
    const pt=t=>[leanX*Math.pow(t,1.65),height*t,leanZ*Math.pow(t,1.65)]
    const culmPts=Array.from({length:segs+1},(_,k)=>pt(k/segs))
    const culmCol=height>4.5?'#4d6d3f':'#587946'
    const culmCurve=taperBranch(g,culmPts,rBase,rTop,culmCol,18,8)
    const up=new T.Vector3(0,1,0)
    for(let k=1;k<segs;k++){
      const t=k/segs,p=culmCurve.getPointAt(t),tan=culmCurve.getTangentAt(t)
      const r=(rBase+(rTop-rBase)*Math.pow(t,.82))*1.07
      const ring=cyl(g,p.x,p.y,p.z,r,r*.99,.011,'#7d9658','',10)
      ring.quaternion.setFromUnitVectors(up,tan)
      if(k<3)continue
      const branches=k>5?2:1
      for(let b=0;b<branches;b++){
        const az=k*2.35+b*1.15+(random()-.5)*.3
        const arm=group(g,p.x,p.y,p.z,az)
        const blen=.42+random()*.32
        taperBranch(arm,[[0,0,0],[blen*.48,.16,0],[blen,.22,(random()-.5)*.08]],.0055,.0022,'#4a6433',6,5)
        for(const [ft,side] of [[.58,-1],[.78,1],[.98,0]]){
          const cluster=group(arm,blen*ft,.14+.08*ft,side*.03,side*.45+(random()-.5)*.25)
          const count=4+(k+b)%2
          for(let a=0;a<count;a++){
            const fan=(a-(count-1)/2)*.34
            const lf=mesh(cluster,bambooBladeGeo,bamLeafMats[(a+k)%4],0,0,0)
            const lsc=.19+random()*.08
            lf.scale.set(lsc,lsc,lsc)
            lf.rotation.set(.72+random()*.35,fan,-.22+fan*.4)
          }
        }
      }
    }
  }
  // Keep Xiaoxiang bamboo along outer courtyard walls & lattice window sightlines, strictly clear of plum canopies!
  const nearPlum=(bx,bz)=>Math.hypot(bx+3.55,bz+10.95)<3.25||Math.hypot(bx-4.25,bz+13.15)<2.95
  for(let i=0;i<24;i++){
    const bx=(i%2?1:-1)*(4.85+random()*2.55),bz=-8.35-random()*6.1,bh=2.45+random()*4.1
    if(!nearPlum(bx,bz))bamboo(bx,bz,bh)
  }
  for(const [bx,bz,bh] of [
    [3.38,-8.32,3.4],[3.88,-8.72,4.05],[4.48,-8.42,3.55],[5.18,-8.82,4.35],[6.45,-9.55,4.55],[6.95,-10.65,4.75],
    [-5.25,-8.25,3.45],[-5.85,-8.65,4.1],[-6.45,-9.35,4.45],[-6.85,-10.55,4.65],[-6.68,-12.85,4.25],[-6.35,-14.05,3.85]
  ]){
    if(!nearPlum(bx,bz))bamboo(bx,bz,bh)
  }
  for(let i=0;i<6;i++)bamboo((i%2?1:-1)*(1.6+random()*3.2),-16.6-random()*1.4,2.8+random()*2.8)
  // Jiangnan Misty Weeping Willow ("江南烟雨垂柳"): arching umbrella limbs, lush top crown tufts & wind-swept catenary strands.
  {
    const wg=group(garden,1.98,-.27,-14.38,-.25)
    taperBranch(wg,[[0,0,0],[-.14,.92,.1],[-.42,1.88,.28],[-.68,2.64,.44]],.138,.052,'#4b3d32',14,8,.04)
    const crowns=[
      [[-.42,1.88,.28],[-.98,2.56,.62],[-1.54,2.74,.88],[-1.88,2.52,1.04]],
      [[-.56,2.28,.38],[-.26,2.96,.82],[.12,3.12,1.26],[.38,2.88,1.52]],
      [[-.64,2.52,.42],[-1.16,2.98,.16],[-1.68,2.94,-.18],[-1.96,2.68,-.36]],
      [[-.52,2.18,.34],[-.88,2.84,.88],[-1.28,2.96,1.32],[-1.52,2.72,1.58]],
      [[-.62,2.48,.41],[-.12,2.92,-.12],[.36,2.86,-.52],[.62,2.58,-.74]],
      [[-.68,2.64,.44],[-.76,3.16,.52],[-.92,3.26,.68],[-1.12,3.04,.84]]
    ]
    const willowLeafMats=[sheetMat('#5e8b3a',.52),sheetMat('#78a54b',.52),sheetMat('#96be64',.52)]
    crowns.forEach((pts,ci)=>{
      const limb=taperBranch(wg,pts,.044,.011,'#534438',12,6)
      // Soft crown foliage tufts along the arching limbs so no bare stubby branch ends poke out.
      for(let c=0;c<5;c++){
        const ct=.28+.7*(c/4),cp=limb.getPointAt(ct)
        const tuft=group(wg,cp.x,cp.y+.03,cp.z,c*1.7+ci)
        for(let k=0;k<6;k++){
          const ka=k*pi/3,lf=mesh(tuft,bambooBladeGeo,willowLeafMats[(c+k+ci)%3],0,0,0)
          lf.scale.set(.18,.28,.18)
          lf.rotation.set(.85+(k%2)*.35,ka,.25)
        }
      }
      // Graceful catenary breeze-swept pendulous willow whips of varied lengths.
      const count=8
      for(let s=0;s<count;s++){
        const t=.22+.76*(s/(count-1)),anchor=limb.getPointAt(t)
        const ox=(random()-.5)*.36,oz=(random()-.5)*.36
        const breezeX=-.24-.16*random()-.08*sin(s+ci),breezeZ=.14+.1*(random()-.5)
        const drop=(s%3===0?.95:1.65)+random()*.82
        const yEnd=Math.max(.18,anchor.y-drop)
        const whip=taperBranch(wg,[
          [anchor.x,anchor.y,anchor.z],
          [anchor.x+ox*.35+breezeX*.28,anchor.y-(anchor.y-yEnd)*.38,anchor.z+oz*.35+breezeZ*.28],
          [anchor.x+ox*.75+breezeX*.72,anchor.y-(anchor.y-yEnd)*.74,anchor.z+oz*.75+breezeZ*.72],
          [anchor.x+ox+breezeX,yEnd,anchor.z+oz+breezeZ]
        ],.0045,.0018,'#6d8f43',9,4)
        const leaves=Math.round(6+drop*4.2)
        for(let l=1;l<=leaves;l++){
          const lt=l/(leaves+.4),lp=whip.getPointAt(lt)
          for(const side of [-1,1]){
            const bl=mesh(wg,bambooBladeGeo,willowLeafMats[(s+l+ci)%3],lp.x,lp.y,lp.z)
            const sc=.125+.035*sin(lt*pi)
            bl.scale.set(sc,sc*1.68,sc)
            bl.rotation.set(1.22+(random()-.5)*.18,(s+l)*1.05+side*.72,side*.36-.18)
          }
        }
      }
    })
  }
  // Ancient Jiangnan Plum Trees ("江南古梅"): smooth natural trunk forks, 3-variety 5-petal cupped blossoms & fallen petals.
  const plumPalettes=[
    [sheetMat('#c43852',.48),sheetMat('#df667e',.48),'#b6324b','#4a2022'],
    [sheetMat('#ec8fa6',.48),sheetMat('#f7becb',.48),'#df7690','#4e2426'],
    [sheetMat('#f8e4ea',.48),sheetMat('#fff6f8',.48),'#f2becb','#556d44']
  ]
  const upAxis=new T.Vector3(0,1,0)
  function plumBlossom(parent,pos,dir,sc,palIdx,isBud=false){
    const b=group(parent,pos.x,pos.y,pos.z)
    b.quaternion.setFromUnitVectors(upAxis,dir.clone().normalize())
    b.rotateY(random()*pi*2)
    b.scale.setScalar(sc)
    const [outerMat,innerMat,budCol,calyxCol]=plumPalettes[palIdx%3]
    cyl(b,0,.004,0,.011,.005,.01,calyxCol,'',6)
    if(isBud){
      ball(b,0,.016,0,.014,.017,.014,budCol)
      return
    }
    for(let k=0;k<5;k++){
      const holder=group(b,0,.008,0,k*pi*2/5)
      const pet=mesh(holder,plumPetalGeo,k%2?outerMat:innerMat,0,0,.004)
      pet.scale.set(.048,.052,.045)
      pet.rotation.x=1.02+(random()-.5)*.1
    }
    ball(b,0,.01,0,.008,.006,.008,'#b5493a')
    for(let s=0;s<6;s++){
      const sa=s*pi/3
      rod(b,[.003*cos(sa),.01,.003*sin(sa)],[.015*cos(sa),.024,.015*sin(sa)],.0014,'#eec256')
      ball(b,.015*cos(sa),.025,.015*sin(sa),.0024,.0024,.0024,'#f6d36b')
    }
  }
  function plum(x,z,sc,rotY=0){
    const g=group(garden,x,-.229,z,rotY);g.scale.setScalar(sc)
    const bark='#3f2c24',limbCol='#4b342b',twigCol='#553930'
    for(let r=0;r<3;r++){
      const ra=r*pi*2/3+.3
      taperBranch(g,[[.2*cos(ra),-.04,.2*sin(ra)],[.07*cos(ra),.12,.07*sin(ra)],[0,.32,0]],.068,.038,bark,6,6)
    }
    taperBranch(g,[[0,0,0],[.17,.58,.04],[.13,1.18,.14],[.46,1.68,.23]],.128,.066,bark,16,8,.045)
    const boughs=[
      [[.38,1.54,.2],[.96,1.95,.34],[1.58,2.22,.42],[2.12,2.42,.36]],
      [[.42,1.61,.22],[.58,2.28,.12],[.82,2.78,-.04],[1.06,3.14,-.12]],
      [[.21,1.24,.14],[.78,1.22,.42],[1.32,1.08,.66],[1.72,1.14,.82]],
      [[.29,1.46,.16],[-.18,1.96,-.08],[-.68,2.28,-.26],[-1.05,2.48,-.32]],
      [[.44,1.64,.22],[.85,2.14,-.22],[1.28,2.48,-.56],[1.62,2.68,-.74]]
    ]
    const outDir=new T.Vector3()
    boughs.forEach((pts,bi)=>{
      const primary=taperBranch(g,pts,.062,.02,limbCol,14,7,.035)
      for(let m=0;m<3;m++){
        const t0=.25+m*.26,p0=primary.getPointAt(t0),tan=primary.getTangentAt(t0)
        const side=m%2?1:-1,upLift=.22+random()*.36,reach=.46+random()*.48
        const p1=[p0.x+tan.x*reach*.5+side*.18,p0.y+upLift*.55,p0.z+tan.z*reach*.5+(random()-.5)*.26]
        const p2=[p0.x+tan.x*reach+side*.34,p0.y+upLift,p0.z+tan.z*reach+(random()-.5)*.45]
        const sec=taperBranch(g,[p0.toArray(),p1,p2],.022,.007,limbCol,9,6)
        for(let n=0;n<3;n++){
          const st=.32+n*.3,sp=sec.getPointAt(st),stTan=sec.getTangentAt(st)
          const twEnd=[sp.x+stTan.x*.22+(random()-.5)*.22,sp.y+.12+random()*.18,sp.z+stTan.z*.22+(random()-.5)*.22]
          const twig=taperBranch(g,[sp.toArray(),[(sp.x+twEnd[0])*.5,(sp.y+twEnd[1])*.5+.03,(sp.z+twEnd[2])*.5],twEnd],.0075,.0038,twigCol,6,5)
          for(const [kt,budFlag] of [[.3,false],[.56,true],[.8,false],[1,random()>.42]]){
            const bp=twig.getPointAt(kt),bt=twig.getTangentAt(kt)
            outDir.set(bt.x+(random()-.5)*.9,Math.abs(bt.y)+.35+random()*.5,bt.z+(random()-.5)*.9)
            plumBlossom(g,bp,outDir,.9+random()*.44,bi+m+n,budFlag)
          }
        }
      }
      for(const kt of [.76,.88,1]){
        const bp=primary.getPointAt(kt)
        outDir.set((random()-.5)*.8,.6+random()*.5,(random()-.5)*.8)
        plumBlossom(g,bp,outDir,.95+random()*.35,bi,kt===1)
      }
    })
  }
  plum(-3.498,-11.246,1.07,.06);plum(4.805,-13.364,1.23,pi*.84)
  // Scattered fallen pink & white plum petals drifting on the water surface & shoreline rocks beneath both plum trees.
  for(let i=0;i<38;i++){
    const left=i<22
    const px=(left?-2.85:4.1)+(random()-.5)*2.45
    const pz=(left?-10.85:-12.85)+(random()-.5)*2.25
    const pet=mesh(garden,plumPetalGeo,plumPalettes[i%3][i%2],px,-.258+random()*.006,pz)
    const sc=.034+random()*.018
    pet.scale.set(sc,sc,sc)
    pet.rotation.set(-pi/2+(random()-.5)*.22,random()*pi*2,(random()-.5)*.22)
  }
  // Hexagonal waterside stone lanterns with carved lotus-petal plinths, lattice muntins & upturned flying eaves.
  for(const [x,z] of [[-3.845,-9.471],[3.273,-11.239],[-2.912,-13.538],[5.693,-12.769]]){
    const lamp=group(garden,x,-.197,z)
    cyl(lamp,0,.055,0,.255,.285,.11,'#656b66','',6)
    cyl(lamp,0,.44,0,.109,.198,.78,ash,'',6)
    cyl(lamp,0,.835,0,.235,.135,.068,'#818680','',6)
    for(let p=0;p<12;p++){
      const holder=group(lamp,0,.852,0,p*pi/6)
      const pet=mesh(holder,lotusPetalGeo,sheetMat('#8c918a',.7),0,0,.14)
      pet.scale.set(.075,.09,.06);pet.rotation.x=.95
    }
    cyl(lamp,0,.892,0,.296,.224,.065,tile,'',6)
    cyl(lamp,0,1.085,0,.194,.199,.345,bud,'',6)
    for(const hy of [.995,1.085,1.175])cyl(lamp,0,hy,0,.204,.204,.014,tile,'',6)
    for(let i=0;i<6;i++){
      const a=pi*i/3,sx=sin(a),cz=cos(a)
      cyl(lamp,.199*sx,1.085,.199*cz,.018,.02,.365,tile,'',6)
      curve(lamp,[[.11*sx,1.43,.11*cz],[.26*sx,1.32,.26*cz],[.41*sx,1.275,.41*cz],[.47*sx,1.335,.47*cz]],.021,tile,'',8)
    }
    cyl(lamp,0,1.365,0,.076,.395,.21,tile,'',6)
    mesh(lamp,postFinialGeo,ash,0,1.455,0).scale.setScalar(1.08)
  }
  // Hand-bound octagonal palace lantern with carved fretwork ribs, corner finials & silk tassel.
  const pendant=group(hall,-.18,2.95,.44)
  cyl(pendant,0,.515,0,.012,.012,.954,wood)
  mesh(pendant,new T.TorusGeometry(.032,.007,6,18),brass,0,.32,0)
  cyl(pendant,0,0,0,.303,.336,.482,bud,'',8)
  for(const side of [-1,1]){
    cyl(pendant,0,side*.253,0,.358,.358,.048,wood,'',8)
    cyl(pendant,0,side*.224,0,.342,.342,.018,brass,'',8)
  }
  for(let i=0;i<8;i++){
    const a=i*pi/4,sx=sin(a),cz=cos(a)
    rod(pendant,[.34*sx,-.248,.34*cz],[.31*sx,.248,.31*cz],.014,wood)
    curve(pendant,[[.34*sx,.253,.34*cz],[.41*sx,.285,.41*cz],[.44*sx,.335,.44*cz]],.011,wood,'',6)
    curve(pendant,[[.34*sx,-.253,.34*cz],[.39*sx,-.27,.39*cz],[.41*sx,-.24,.41*cz]],.009,wood,'',6)
    cyl(pendant,.405*sx,-.305,.405*cz,.005,.011,.095,'#a83528','',6)
    ball(pendant,.405*sx,-.258,.405*cz,.012,.012,.012,brass)
  }
  for(let i=0;i<7;i++)cyl(pendant,0,i*.061-.183,0,.334,.334,.008,wood,'',8)
  cyl(pendant,0,-.31,0,.016,.016,.11,brass)
  ball(pendant,0,-.375,0,.032,.026,.032,'#568c81')
  cyl(pendant,0,-.412,0,.024,.028,.026,brass,'',12)
  cyl(pendant,0,-.535,0,.022,.048,.225,'#a63427','',14)
  const occluded=shoreTest(garden)
  batch(garden);batch(hall)
  // Animated swimming Koi beneath the translucent pond surface (marked dynamic for contactPass).
  const koiGroup=group(scene)
  koiGroup.userData.dynamic=true
  const koiSpecs=[
    {id:'redcap',cx:-1.63,cz:-10.01,rx:.94,rz:.57,spd:.44,phase:.2,body:'#fff4e6',spot:'#ee4a24',fin:'#fff7ec',sc:1.38},
    {id:'gold',cx:1.82,cz:-10.03,rx:.81,rz:.57,spd:.39,phase:1.7,body:'#f8b638',spot:'#ffdf7c',fin:'#fde08e',sc:1.34},
    {cx:-2.25,cz:-11.8,rx:1.05,rz:1.05,spd:.36,phase:3.1,body:'#ef4e27',spot:'#fff5ea',fin:'#fabaa0',sc:1.22},
    {cx:1.95,cz:-11.9,rx:1.1,rz:.95,spd:.42,phase:4.4,body:'#fbf6ee',spot:'#2b333a',fin:'#efeae0',sc:1.22},
    {id:'orange',cx:.22,cz:-8.96,rx:1.71,rz:.255,spd:.28,phase:2.4,body:'#f36e36',spot:'#fff3e0',fin:'#fbd0b0',sc:1.24},
    {cx:-1.05,cz:-12.9,rx:.9,rz:.7,spd:.34,phase:5.2,body:'#f5aa3c',spot:'#fff4e4',fin:'#ffe0a8',sc:1.16}
  ]
  const koiMaterials=new Map()
  const koiMat=col=>{
    if(!koiMaterials.has(col))koiMaterials.set(col,new T.MeshStandardMaterial({color:col,emissive:col,emissiveIntensity:.2,roughness:.32}))
    return koiMaterials.get(col)
  }
  const kois=koiSpecs.map((spec,index)=>{
    const root=group(koiGroup,spec.cx,-.292,spec.cz)
    root.scale.setScalar(spec.sc)
    ball(root,0,0,.04,.048,.038,.13,koiMat(spec.body))
    ball(root,0,.022,.055,.03,.02,.052,koiMat(spec.spot))
    ball(root,0,.019,-.01,.026,.018,.048,koiMat(spec.spot))
    ball(root,0,.034,.01,.008,.024,.058,koiMat(spec.fin))
    const fins=[]
    for(const s of [-1,1]){
      const pec=ball(root,s*.044,-.008,.04,.048,.006,.026,koiMat(spec.fin))
      fins.push(pec)
      ball(root,s*.029,.013,.129,.007,.007,.008,'#241f24')
      pec.rotation.y=s*.55
    }
    const tail=group(root,0,0,-.068)
    ball(tail,0,0,-.042,.025,.024,.056,koiMat(spec.body))
    for(const s of [-1,1]){
      const lobe=ball(tail,s*.013,s*.006,-.096,.007,.036,.05,koiMat(spec.fin))
      lobe.rotation.x=s*.34
    }
    return {...spec,index,root,tail,fins,px:spec.cx,pz:spec.cz,vx:0,vz:0,heading:0,turnRate:0,
      orbitPhase:spec.phase,tailPhase:spec.phase,lastT:null}
  })
  // Underwater obstacles: emergent lotus stems + stone bridge abutment piers near the banks.
  const makeObstacle=(x,z,r)=>{
    const feel=r+.26,safe=r*.92,lanternSafe=r+.16,launchSafe=r+.18
    return {x,z,r,r2:r*r,feel,feel2:feel*feel,safe,safe2:safe*safe,
      lanternSafe,lanternSafe2:lanternSafe*lanternSafe,launchSafe,launchSafe2:launchSafe*launchSafe}
  }
  const obstacles=emergentSpots.map(([x,z])=>makeObstacle(x,z,.32))
  for(const lz of [-3.55,-3.15,3.15,3.55]){
    const wx=-.346+lz*Math.sin(.228),wz=-11.414+lz*Math.cos(.228)
    obstacles.push(makeObstacle(wx,wz,.68))
  }
  const _orbitPt={x:0,z:0}
  const deltaAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
  const phaseSpeed=(k,a)=>k.spd*(1+.26*Math.sin(a*2+k.phase*1.7)+.13*Math.cos(a*3-k.phase))
  const orbitPoint=(k,a,out=_orbitPt)=>{
    const modR=1+.07*Math.sin(a*2+k.phase)
    let x=k.cx+Math.cos(a)*k.rx*modR,z=k.cz+Math.sin(a)*k.rz*(2-modR)
    for(let i=0;i<obstacles.length;i++){
      const o=obstacles[i],dx=x-o.x,dz=z-o.z,d2=dx*dx+dz*dz
      if(d2<o.r2&&d2>1e-10){const s=o.r/Math.sqrt(d2);x=o.x+dx*s;z=o.z+dz*s}
    }
    out.x=x;out.z=z
    return out
  }
  let currentTime=0,attraction=null
  function attractFish(x,z,duration=6){
    const ax=Math.max(-4,Math.min(4,Number(x)||0))
    const az=Math.max(-14.1,Math.min(-8.3,Number(z)||-10))
    const dur=Math.max(.5,Number(duration)||6)
    attraction={x:ax,z:az,duration:dur,expiresAt:currentTime+dur,pending:currentTime===0}
  }
  // Low-poly warm-lit floating lotus paper lanterns (max 3 concurrent, 32s auto fade & recycle).
  const lanternGroup=group(scene)
  lanternGroup.userData.dynamic=true
  const lanternBaseGeo=new T.CylinderGeometry(.095,.08,.012,8)
  const lanternCoreGeo=new T.SphereGeometry(.024,8,6)
  const lanternPool=Array.from({length:3},()=>{
    const root=group(lanternGroup,0,-.268,-10)
    root.visible=false
    const padMat=new T.MeshStandardMaterial({color:'#4c7a49',roughness:.62,transparent:true,opacity:1})
    const outerMat=new T.MeshStandardMaterial({color:'#f6b2c0',emissive:'#ff9d6e',emissiveIntensity:.38,roughness:.55,side:T.DoubleSide,transparent:true,opacity:1})
    const innerMat=new T.MeshStandardMaterial({color:'#fff3e0',emissive:'#ffbe73',emissiveIntensity:.55,roughness:.48,side:T.DoubleSide,transparent:true,opacity:1})
    const coreMat=new T.MeshStandardMaterial({color:'#ffe49c',emissive:'#ffb347',emissiveIntensity:1.5,roughness:.3,transparent:true,opacity:1})
    mesh(root,lanternBaseGeo,padMat,0,0,0)
    for(let ring=0;ring<2;ring++){
      const count=ring?6:8,mat=ring?innerMat:outerMat,tilt=ring?.42:.88,sc=ring?.065:.082,r=ring?.022:.038
      for(let i=0;i<count;i++){
        const a=(i+(ring?.5:0))*pi*2/count
        const h=group(root,0,.008,0,a)
        const pet=mesh(h,lotusPetalGeo,mat,0,0,r)
        pet.scale.set(sc*.85,sc,sc*.75)
        pet.rotation.x=tilt
      }
    }
    mesh(root,lanternCoreGeo,coreMat,0,.028,0)
    return {root,mats:[padMat,outerMat,innerMat,coreMat],active:false,bornAt:0,pending:false,
      px:0,pz:-10,vx:0,vz:0,phase:0,lastT:0}
  })
  function launchLantern(x,z){
    const slot=lanternPool.find(l=>!l.active)
    if(!slot)return false
    let lx=Math.max(-4.35,Math.min(4.35,Number(x)||0))
    let lz=Math.max(-14.2,Math.min(-8.3,Number(z)||-10))
    for(let i=0;i<obstacles.length;i++){
      const o=obstacles[i],dx=lx-o.x,dz=lz-o.z,d2=dx*dx+dz*dz
      if(d2<o.launchSafe2&&d2>1e-10){const s=o.launchSafe/Math.sqrt(d2);lx=o.x+dx*s;lz=o.z+dz*s}
    }
    const idx=lanternPool.indexOf(slot)
    const dirA=(idx*2.1+.6)+((lx+lz)*.3)
    slot.active=true
    slot.bornAt=currentTime
    slot.pending=currentTime===0
    slot.lastT=currentTime
    slot.px=lx;slot.pz=lz
    slot.vx=Math.cos(dirA)*.022;slot.vz=Math.sin(dirA)*.02
    slot.phase=idx*2.09
    slot.root.position.set(lx,-.268,lz)
    slot.root.visible=true
    for(const m of slot.mats)m.opacity=0
    return true
  }
  const stepKoi=(k,dt,all,t)=>{
    k.orbitPhase+=dt*phaseSpeed(k,k.orbitPhase)
    const target=orbitPoint(k,k.orbitPhase,_orbitPt)
    let tgtX=target.x,tgtZ=target.z,attractBias=0
    if(attraction&&t<attraction.expiresAt){
      const remTime=attraction.expiresAt-t
      const env=Math.min(1,(attraction.duration-remTime)/.8)*Math.min(1,remTime/1.5)
      if(env>.01){
        const idx=k.index
        const ang=t*.55+idx*1.05
        const ring=.48+.12*(idx%3)
        const w=env*.85
        tgtX+=(attraction.x+Math.cos(ang)*ring-tgtX)*w
        tgtZ+=(attraction.z+Math.sin(ang)*ring-tgtZ)*w
        attractBias=env
      }
    }
    const maxSpd=Math.max(.14,Math.hypot(k.rx,k.rz)*k.spd*(1.28+.32*attractBias))
    const tx=tgtX-k.px,tz=tgtZ-k.pz,td2=tx*tx+tz*tz
    let fx=0,fz=0
    if(td2>1e-8){
      const td=Math.sqrt(td2)
      const desiredSpd=maxSpd*Math.min(1,td/.28)
      fx+=(tx/td*desiredSpd-k.vx)*(3.6+1.2*attractBias)
      fz+=(tz/td*desiredSpd-k.vz)*(3.6+1.2*attractBias)
    }
    // Steering avoidance around lotus stems, bridge piers, pond boundaries and peer koi (squared-distance early exit).
    for(let i=0;i<obstacles.length;i++){
      const o=obstacles[i],dx=k.px-o.x,dz=k.pz-o.z,d2=dx*dx+dz*dz
      if(d2<o.feel2&&d2>1e-10){
        const d=Math.sqrt(d2),push=(1-d/o.feel)**2*4.2/d
        fx+=dx*push;fz+=dz*push
      }
    }
    for(let i=0;i<all.length;i++){
      const other=all[i]
      if(other===k)continue
      const dx=k.px-other.px,dz=k.pz-other.pz,d2=dx*dx+dz*dz
      if(d2<.1936&&d2>1e-10){
        const d=Math.sqrt(d2),sep=(1-d/.44)*1.6/d
        fx+=dx*sep;fz+=dz*sep
      }
    }
    if(k.pz>-8.22)fz-=(k.pz+8.22)*5
    if(k.pz<-14.35)fz-=(k.pz+14.35)*5
    if(k.px>4.15)fx-=(k.px-4.15)*5
    if(k.px<-4.15)fx-=(k.px+4.15)*5
    const fLen2=fx*fx+fz*fz,maxForce=2.8+.8*attractBias
    if(fLen2>maxForce*maxForce){const s=maxForce/Math.sqrt(fLen2);fx*=s;fz*=s}
    k.vx+=fx*dt;k.vz+=fz*dt
    const spd2=k.vx*k.vx+k.vz*k.vz
    let spd=0
    if(spd2>1e-8){
      spd=Math.sqrt(spd2)
      if(spd>maxSpd){const s=maxSpd/spd;k.vx*=s;k.vz*=s;spd=maxSpd}
    }
    k.px+=k.vx*dt;k.pz+=k.vz*dt
    for(let i=0;i<obstacles.length;i++){
      const o=obstacles[i],dx=k.px-o.x,dz=k.pz-o.z,d2=dx*dx+dz*dz
      if(d2<o.safe2&&d2>1e-10){const s=o.safe/Math.sqrt(d2);k.px=o.x+dx*s;k.pz=o.z+dz*s}
    }
    if(spd>1e-4){
      const nextHeading=Math.atan2(k.vx,k.vz)
      const instantTurn=deltaAngle(k.heading,nextHeading)/Math.max(dt,1e-3)
      k.turnRate+=(instantTurn-k.turnRate)*(1-Math.exp(-dt*9))
      k.heading=nextHeading
    }
    const speedRatio=Math.min(1.5,Math.max(.35,spd/maxSpd))
    const turnBoost=Math.min(2.2,Math.abs(k.turnRate))
    k.tailPhase+=dt*(4.4+2.6*speedRatio+3.4*turnBoost)
  }
  // Dynamic waterside reeds swaying gently with wind (outside static shoreTest/batch geometry).
  const reedGroup=group(scene)
  reedGroup.userData.dynamic=true
  const reedSway=[]
  for(const [rx,rz,phase] of [[-4.55,-12.5,.2],[-4.38,-12.9,1.1],[4.55,-12.6,2.1],[4.42,-13.1,3.0],[-3.85,-13.8,4.1],[3.85,-13.9,5.0]]){
    const tuft=group(reedGroup,rx,-.26,rz,phase)
    for(let b=0;b<5;b++){
      const ba=b*1.25
      const blade=mesh(tuft,irisBladeGeo,sheetMat(b%2?'#4f7b44':'#628c50',.56),Math.cos(ba)*.05,0,Math.sin(ba)*.05)
      blade.scale.set(.8,.55+(b%3)*.12,.8)
      blade.rotation.set(.12,ba,0)
    }
    reedSway.push({tuft,phase})
  }
  const _snapP1={x:0,z:0}
  const update=(t,wind=10)=>{
    currentTime=t
    const windScale=Math.max(.2,Math.min(3.5,(Number.isFinite(wind)?wind:10)/10))
    for(let i=0;i<reedSway.length;i++){
      const r=reedSway[i],sw=Math.sin(t*(1.15+.25*windScale)+r.phase)*(.035+.032*windScale)
      r.tuft.rotation.set(sw*.55,r.phase,sw)
    }
    if(attraction){
      if(attraction.pending){attraction.expiresAt=t+attraction.duration;attraction.pending=false}
      if(t>=attraction.expiresAt)attraction=null
    }
    for(const l of lanternPool){
      if(!l.active)continue
      if(l.pending){l.bornAt=t;l.lastT=t;l.pending=false}
      const age=t-l.bornAt
      if(age<0||age>=32){
        l.active=false;l.root.visible=false
        continue
      }
      const ldt=Math.min(.1,Math.max(0,t-l.lastT))
      l.lastT=t
      l.px+=l.vx*windScale*ldt;l.pz+=l.vz*windScale*ldt
      if(l.px>4.2||l.px<-4.2)l.vx*=-1
      if(l.pz>-8.35||l.pz<-14.15)l.vz*=-1
      for(let i=0;i<obstacles.length;i++){
        const o=obstacles[i],dx=l.px-o.x,dz=l.pz-o.z,d2=dx*dx+dz*dz
        if(d2<o.lanternSafe2&&d2>1e-10){const s=o.lanternSafe/Math.sqrt(d2);l.px=o.x+dx*s;l.pz=o.z+dz*s}
      }
      const fade=T.MathUtils.smoothstep(age,0,.8)*(1-T.MathUtils.smoothstep(age,28.5,32))
      const rock=.028+.016*windScale
      l.root.position.set(l.px,-.268+.008*Math.sin(t*1.45+l.phase),l.pz)
      l.root.rotation.set(rock*Math.sin(t*1.2+l.phase),l.phase+age*.12,rock*Math.cos(t*1.05+l.phase))
      l.root.scale.setScalar(.85+.15*fade)
      l.mats[0].opacity=fade
      l.mats[1].opacity=fade*.94
      l.mats[2].opacity=fade*.96
      l.mats[3].opacity=fade
      l.mats[1].emissiveIntensity=.38*fade
      l.mats[2].emissiveIntensity=.55*fade
      l.mats[3].emissiveIntensity=1.5*fade
    }
    for(const k of kois){
      if(k.lastT===null||t<k.lastT||t-k.lastT>1){
        k.orbitPhase=t*k.spd+k.phase
        const p0=orbitPoint(k,k.orbitPhase,_orbitPt)
        const p1=orbitPoint(k,k.orbitPhase+.04,_snapP1)
        k.px=p0.x;k.pz=p0.z
        const vx=(p1.x-p0.x)/.04*k.spd,vz=(p1.z-p0.z)/.04*k.spd
        k.vx=vx;k.vz=vz
        k.heading=Math.atan2(vx,vz)
        k.turnRate=0
        k.tailPhase=t*6+k.phase
        k.lastT=t
      }else{
        let rem=t-k.lastT
        while(rem>1e-6){
          const dt=Math.min(.025,rem)
          stepKoi(k,dt,kois,t)
          rem-=dt
        }
        k.lastT=t
      }
      const turnFactor=Math.min(1,Math.abs(k.turnRate)*.7)
      k.root.position.set(k.px,-.363+.012*Math.sin(t*1.1+k.phase),k.pz)
      k.root.rotation.y=k.heading+.034*Math.sin(k.tailPhase-1.1)
      k.tail.rotation.y=(.30+.16*turnFactor)*Math.sin(k.tailPhase)
      k.fins[0].rotation.z=(.20+.08*turnFactor)*Math.sin(k.tailPhase*.5)
      k.fins[1].rotation.z=-k.fins[0].rotation.z
    }
  }
  update(0)
  const shoal=kois.filter(k=>k.id).map(k=>({id:k.id,position:k.root.position}))
  return {red,bud,pond,windowLight,update,shoal,covers,occluded,attractFish,launchLantern}
}
