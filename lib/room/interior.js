import * as T from './three.js'
import {courtyard} from './courtyard.js'
import {group,batch,surface} from './build.js'

export function furnish(scene,tools,targets){
  const {box,ball,rod,curve,cyl,mesh,paint,shadow,random}=tools
  const shell=group(scene),decor=group(scene)
  const oak=paint('#ad7958','oak'),walnut=paint('#85593e','oak')
  const ivory=paint('#fff7df','wall'),navy='#324940',sand=paint('#e6d6bc','fabric')
  const brass=paint('#f0bd69','brass'),iron=paint('#263338','brass'),blue=paint('#4b6e64','fabric')
  const porcelain=paint('#ffffe9','glaze'),jade=paint('#568c81','glaze')
  const bulb=new T.MeshStandardMaterial({color:0xffe4b5,emissive:0xffc06a,emissiveIntensity:1.1,roughness:.58})
  const wood=(p,x,y,z,w,h,d,r=.009)=>box(p,x,y,z,w,h,d,oak,r)
  const room=(x,y,z,w,h,d,color=ivory)=>box(shell,x,y,z,w,h,d,color,0)
  const light=(x,y,z,intensity,dist,tint=0xffbc76)=>{
    const l=new T.PointLight(tint,intensity,dist,2);scene.add(l);l.position.set(x,y,z);return l
  }
  const {PI,sin,cos}=Math
  const twoSided=new Map()
  function sheetMat(color,roughness=.48){
    const key=color+'/'+roughness
    if(!twoSided.has(key)){
      twoSided.set(key,new T.MeshStandardMaterial({color,roughness,side:T.DoubleSide}))
    }
    return twoSided.get(key)
  }
  function taperBranch(parent,pts,r0,r1,color,tubular=10,radial=6){
    const path=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)))
    const frames=path.computeFrenetFrames(tubular,false)
    const verts=[],uvs=[],ids=[],v=new T.Vector3()
    for(let i=0;i<=tubular;i++){
      const t=i/tubular,pt=path.getPointAt(t)
      const N=frames.normals[i],B=frames.binormals[i]
      const r=r0+(r1-r0)*Math.pow(t,.82)
      for(let j=0;j<=radial;j++){
        const a=j/radial*PI*2,ca=cos(a),sa=sin(a)
        v.copy(pt).addScaledVector(N,ca*r).addScaledVector(B,sa*r)
        verts.push(v.x,v.y,v.z);uvs.push(j/radial,t)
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
  const planterGeo=new T.LatheGeometry([
    [0,.042],[.136,.042],[.144,.058],[.198,.125],[.228,.205],[.214,.275],
    [.192,.315],[.218,.338],[.234,.348],[.226,.355],[.196,.345],[.186,.318],[0,.318]
  ].map(([x,y])=>new T.Vector2(x,y)),32)
  const broadLeafGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,9,12),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const cordate=v<.18?sin(v/.18*PI*.5)*1.08:1
      const w=.34*cordate*sin(Math.pow(Math.max(0,v),.52)*PI)*(1+.055*sin(v*19))
      const fold=.038*Math.abs(s)+.012*sin((v-Math.abs(s)*.3)*22)*(w/.34)-.024*Math.pow(Math.abs(s),3)
      const x=s*w
      const y=.54*sin(v*1.32)+fold*.55
      const z=.56*Math.pow(v,1.08)-fold*.82
      p.setXYZ(i,x,y,z)
    }
    g.computeVertexNormals()
    return g
  })()
  const orchidBladeGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,3,11),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=.034*sin(Math.pow(Math.max(0,v),.45)*PI)*(1-.25*v)
      const keel=.01*Math.abs(s)
      p.setXYZ(i,s*w,.42*sin(v*2.18)+keel,.54*Math.pow(v,1.18))
    }
    g.computeVertexNormals()
    return g
  })()
  const camelliaLeafGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,5,7),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=.36*sin(Math.pow(Math.max(0,v),.58)*PI)
      p.setXYZ(i,s*w,v*.18+.02*Math.abs(s),v*.94-.12*v*v)
    }
    g.computeVertexNormals()
    return g
  })()
  const indoorPetalGeo=(()=>{
    const g=new T.PlaneGeometry(1,1,6,6),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const s=p.getX(i)*2,v=p.getY(i)+.5
      const w=sin(Math.pow(Math.max(0,v),.58)*PI)*.58
      p.setXYZ(i,s*w,v*.95,.22*sin(v*PI)+.12*(1-s*s)*sin(v*PI))
    }
    g.computeVertexNormals()
    return g
  })()
  const miniRockGeo=(()=>{
    const g=new T.SphereGeometry(1,14,12),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const k=.86+.2*sin(x*3.2+y*2.5)+.15*cos(z*3.5-y*2)-.18*Math.pow(Math.max(0,sin(x*2.4+z*2.7)),2)
      p.setXYZ(i,x*k,y*.95,z*k)
    }
    g.computeVertexNormals()
    return g
  })()
  const upVec=new T.Vector3(0,1,0)
  function smallBloom(parent,x,y,z,dir,sc,outerCol,innerCol,isBud=false){
    const b=group(parent,x,y,z)
    b.quaternion.setFromUnitVectors(upVec,dir.clone().normalize())
    b.rotateY(random()*PI*2)
    b.scale.setScalar(sc)
    cyl(b,0,.003,0,.01,.005,.009,'#4b2224','',6)
    if(isBud){
      ball(b,0,.015,0,.013,.016,.013,outerCol)
      return
    }
    const m1=sheetMat(outerCol,.45),m2=sheetMat(innerCol,.45)
    for(let k=0;k<5;k++){
      const h=group(b,0,.007,0,k*PI*2/5)
      const pet=mesh(h,indoorPetalGeo,k%2?m1:m2,0,0,.003)
      pet.scale.set(.036,.04,.034)
      pet.rotation.x=1.02
    }
    ball(b,0,.011,0,.009,.006,.009,'#eab84b')
    for(let s=0;s<5;s++){
      const sa=s*PI*2/5
      rod(b,[.002*cos(sa),.01,.002*sin(sa)],[.013*cos(sa),.022,.013*sin(sa)],.0013,'#f4cf65')
    }
  }
  const leafPalette=['#265336','#316742','#417a47','#558b49'].map(c=>sheetMat(c,.42))
  const orchidMat=sheetMat('#3a6d3e',.46)
  function pot(p,x,y,z,s=1,vase=porcelain){
    const g=group(p,x,y,z);g.scale.setScalar(s)
    shadow(g,0,0,0,.68,.67)
    // Carved walnut stand + drum-belly rolled-lip celadon/porcelain planter + mossy pebble soil.
    cyl(g,0,.034,0,.152,.162,.022,walnut,'',20)
    for(let f=0;f<4;f++){
      const fa=f*PI/2+PI/4
      box(g,.132*cos(fa),.016,.132*sin(fa),.034,.032,.034,walnut,.008)
    }
    mesh(g,planterGeo,vase,0,0,0)
    mesh(g,new T.TorusGeometry(.223,.005,6,28),brass,0,.228,0).rotation.x=PI/2
    ball(g,0,.325,0,.184,.026,.184,'#38281e')
    for(let m=0;m<5;m++){
      const ma=m*1.25+.4,mr=.06+random()*.08
      ball(g,mr*cos(ma),.338,mr*sin(ma),.046,.016,.04,'#486e3b')
    }
    for(let r=0;r<3;r++){
      const ra=r*2.1+1.1
      ball(g,.11*cos(ra),.339,.11*sin(ra),.022,.012,.018,'#7b827a')
    }
    // Sweeping Cymbidium orchid understory leaves around the rim.
    for(let k=0;k<9;k++){
      const a=k*PI*2/9+(random()-.5)*.22
      const holder=group(g,.05*sin(a),.33,.05*cos(a),a)
      const ob=mesh(holder,orchidBladeGeo,orchidMat,0,0,0)
      const osc=.52+random()*.28
      ob.scale.set(osc,osc,osc)
      ob.rotation.x=-.08+random()*.22
    }
    // Layered sculpted broadleaves growing seamlessly out of curved petioles.
    const count=11
    for(let i=0;i<count;i++){
      const tier=i<4?0:i<8?1:2
      const a=i*2.399+(random()-.5)*.18
      const spread=(.1+tier*.075+random()*.05),h=.46+(2-tier)*.15+random()*.12
      const u=sin(a),v=cos(a)
      taperBranch(g,[
        [.02*u,.32,.02*v],
        [spread*.52*u,.32+(h-.32)*.64,spread*.52*v],
        [spread*u,h,spread*v]
      ],.013,.0065,'#3d6138',7,5)
      const leafHolder=group(g,spread*u,h,spread*v,a)
      const blade=mesh(leafHolder,broadLeafGeo,leafPalette[(i+tier)%4],0,0,0)
      const bsc=.48+tier*.08+random()*.11
      blade.scale.set(bsc,bsc*(.9+random()*.2),bsc)
      blade.rotation.x=-.24+tier*.24+random()*.18
      blade.rotation.z=(random()-.5)*.2
    }
  }
  // Blooming Jiangnan Camellia/Azalea Bonsai ("山茶/杜鹃开花盆景") for the watering stand.
  function bloomingBonsai(p,x,y,z){
    const g=group(p,x,y,z)
    shadow(g,0,0,0,.54,.52)
    // Carved low rosewood stand & shallow oval-flared celadon bonsai basin.
    box(g,0,.042,0,.38,.024,.3,.8?walnut:walnut,.008)
    for(const sx of [-1,1])for(const sz of [-1,1])box(g,sx*.155,.018,sz*.115,.034,.036,.034,walnut,.007)
    const basinGeo=new T.LatheGeometry([
      [0,.054],[.148,.054],[.172,.085],[.198,.132],[.214,.145],[.205,.152],[.184,.142],[.176,.125],[0,.125]
    ].map(([rx,ry])=>new T.Vector2(rx,ry)),28)
    const basin=mesh(g,basinGeo,jade,0,0,0);basin.scale.set(1.08,1,.86)
    ball(g,0,.13,0,.185,.024,.148,'#3b2a20')
    ball(g,-.03,.142,.01,.135,.024,.105,'#4b733d')
    const rock=mesh(g,miniRockGeo,'#65726b',.095,.18,-.02)
    rock.scale.set(.055,.075,.046);rock.rotation.set(.15,.8,-.2)
    // Gnarled miniature S-curved trunk & cloud-pad branches.
    const bark='#452f25'
    taperBranch(g,[[-.04,.13,.01],[.04,.22,-.02],[-.03,.32,.02],[.03,.41,0]],.032,.011,bark,10,6)
    const pads=[
      [[.02,.21,-.01],[.11,.25,.05],[.17,.27,.07]],
      [[-.01,.28,.01],[-.11,.31,.04],[-.17,.33,.05]],
      [[.01,.34,.01],[.09,.38,-.06],[.14,.4,-.09]],
      [[.02,.39,0],[-.04,.45,-.02],[-.07,.48,-.03]]
    ]
    const camLeafMats=[sheetMat('#214f31',.34),sheetMat('#2e653e',.34)]
    const dir=new T.Vector3()
    pads.forEach((pts,pi)=>{
      const br=taperBranch(g,pts,.014,.005,bark,7,5)
      const tip=br.getPointAt(1)
      for(let l=0;l<9;l++){
        const la=l*PI*2/9+(random()-.5)*.25,lr=.02+random()*.045
        const lh=group(g,tip.x+lr*cos(la),tip.y+(random()-.5)*.02,tip.z+lr*sin(la),la)
        const lf=mesh(lh,camelliaLeafGeo,camLeafMats[l%2],0,0,0)
        lf.scale.set(.075,.075,.085)
        lf.rotation.x=.22+random()*.35
      }
      for(let b=0;b<3;b++){
        const ba=b*2.1+pi,brr=.025+b*.02
        dir.set(cos(ba)*.45,.75+random()*.35,sin(ba)*.45)
        const pink=(pi+b)%2===0
        smallBloom(g,tip.x+brr*cos(ba),tip.y+.022,tip.z+brr*sin(ba),dir,.95+random()*.25,
          pink?'#d13a54':'#f08ea3',pink?'#ea687e':'#fce2e8',b===2)
      }
    })
  }
  // Slender Song-style Bile Vase with Cut Red Plum Branches ("青瓷/白瓷胆瓶折枝红梅").
  const bileVaseGeo=new T.LatheGeometry([
    [0,.016],[.046,.016],[.05,.028],[.074,.078],[.068,.122],[.036,.172],
    [.022,.22],[.021,.252],[.026,.264],[.021,.266],[.017,.25],[0,.22]
  ].map(([rx,ry])=>new T.Vector2(rx,ry)),28)
  function plumVase(p,x,y,z,sc=1,glaze=jade,rotY=0){
    const g=group(p,x,y,z,rotY);g.scale.setScalar(sc)
    cyl(g,0,.008,0,.052,.056,.016,walnut,'',20)
    mesh(g,bileVaseGeo,glaze,0,0,0)
    const bark='#3e2922',dir=new T.Vector3()
    const stems=[
      [[0,.24,0],[.03,.32,.01],[.11,.39,.04],[.19,.46,.05]],
      [[0,.24,0],[-.02,.31,-.01],[-.09,.37,-.03],[-.14,.42,-.05]],
      [[.06,.35,.02],[.08,.42,-.03],[.12,.49,-.06]]
    ]
    stems.forEach((pts,si)=>{
      const br=taperBranch(g,pts,.0075,.003,bark,8,5)
      for(const [t,isBud] of [[.36,true],[.58,false],[.78,false],[.96,si===1]]){
        const bp=br.getPointAt(t)
        dir.set((random()-.5)*.9,.65+random()*.5,(random()-.5)*.9)
        smallBloom(g,bp.x,bp.y,bp.z,dir,.82+random()*.24,
          si%2?'#eb8da2':'#c83e57',si%2?'#fbdce3':'#e2667d',isBud)
      }
    })
  }
  const colors=['#354e5e','#9b5742','#b58555','#d0ba8f','#296365','#ded4be','#7d4339','#393748']
  function books(p,x,y,z,w,scale=1){
    const g=group(p,x,y,z)
    for(let u=-w/2;u<w/2-.05;){
      const width=(.038+random()*.052)*scale,h=(.21+random()*.115)*scale,d=.176*scale
      const b=group(g,u+width/2,0,(random()-.5)*.048)
      box(b,0,h/2,0,width,h,d,colors[Math.floor(random()*colors.length)],0)
      box(b,0,h-.002,0,width*.85,.009,d*.92,'#e8d8b4',0)
      box(b,0,h*.78,d/2,width*.76,.007,.003,brass,0)
      if(random()>.4)box(b,0,h*.17,d/2,width*.9,.004,.004,brass,0)
      u+=width+.007
    }
  }
  function stack(p,x,y,z,n){
    for(let i=0;i<n;i++){
      const b=group(p,x,y+.022+i*.046,z,(random()-.5)*.46)
      box(b,0,0,0,.34,.041,.24,colors[(i+1)%8],.003)
      box(b,0,0,.01,.329,.032,.227,'#eee0c5',0)
    }
  }
  function lamp(p,x,y,z,sc){
    const g=group(p,x,y,z);g.scale.setScalar(sc)
    cyl(g,0,.021,0,.14,.155,.042,brass)
    cyl(g,0,.052,0,.082,.125,.024,walnut)
    cyl(g,0,.48,0,.015,.021,.94,brass)
    mesh(g,new T.TorusGeometry(.028,.006,6,18),brass,0,.73,0).rotation.x=PI/2
    cyl(g,0,.945,0,.235,.241,.344,bulb,'',8)
    cyl(g,0,.773,0,.254,.254,.042,walnut,'',8)
    cyl(g,0,1.121,0,.254,.254,.042,walnut,'',8)
    for(const hy of [.86,.945,1.03])cyl(g,0,hy,0,.244,.244,.007,walnut,'',8)
    for(let i=0;i<8;i++){
      const a=i*PI/4,sx=sin(a),cz=cos(a)
      cyl(g,.242*sx,.951,.242*cz,.009,.009,.35,walnut)
      curve(g,[[.245*sx,1.121,.245*cz],[.282*sx,1.142,.282*cz],[.296*sx,1.172,.296*cz]],.007,walnut,'',5)
      if(i%2===0){
        ball(g,.258*sx,.746,.258*cz,.009,.009,.009,brass)
        cyl(g,.258*sx,.708,.258*cz,.004,.009,.062,'#a63528','',6)
      }
    }
    ball(g,0,1.155,0,.032,.042,.032,brass)
  }
  // All furniture, distances and navigation use metres.
  room(0,-.08,0,12.4,.16,10.4,paint('#efe5d3','floor'))
  room(0,4.02,0,12.4,.14,10.4)
  room(-6.1,2,0,.2,4,10.2);room(6.1,2,0,.2,4,10.2)
  room(0,2,5.1,12,4,.2)
  const yard=courtyard(scene,tools,walnut,brass)
  room(0,.1,4.96,12,.2,.08,walnut)
  room(0,3.76,4.94,12,.22,.14,walnut)
  room(0,3.59,4.91,12,.036,.08,brass)
  room(0,3.88,-4.87,11.9,.13,.12,walnut)
  for(let i=-2;i<=2;i++){
    room(0,3.79,i*2.206,12,.27,.17,walnut)
    for(const s of [-1,1])box(shell,s*5.78,3.55,i*2.206,.24,.22,.12,walnut,.01)
  }
  for(let x=-5.4;x<=5.41;x+=.45)box(shell,x,3.91,0,.052,.06,9.95,oak,0)
  for(const x of [-2.15,2.15])box(shell,x,3.83,0,.12,.13,9.95,walnut,0)
  for(const side of [-1,1])pot(decor,side*4.86,.01,-3.88,1.3,jade)
  // A low bonsai stand, with room for the removable watering can, and a blooming Camellia bonsai beside it.
  for(const dx of [-.132,.132])for(const dz of [-.124,.124])wood(decor,2.83+dx,.314,-3.922+dz,.035,.626,.036)
  box(decor,2.83,.623,-3.91,.4,.051,.373,walnut,.013)
  bloomingBonsai(decor,3.331,.007,-3.82)
  // The library occupies the entire west wall. Box sides and shelves are open at the front.
  const lib=group(decor,-5.65,0,-.52,Math.PI/2)
  box(lib,0,1.69,-.28,6.38,3.38,.07,walnut)
  for(let i=0;i<=6;i++)wood(lib,(i-3)*1.05,1.68,0,.06,3.36,.59,0)
  for(let n=0;n<=6;n++)wood(lib,0,.62+n*.45,0,6.38,.046,.59,0)
  for(let i=0;i<6;i++){
    const x=(i-2.5)*1.05
    box(lib,x,.32,.09,1.016,.575,.423,navy,.014)
    rod(lib,[x-.12,.43,.318],[x+.12,.43,.318],.012,brass)
    for(let j=0;j<6;j++){
      const y=.646+j*.45
      if(i===1&&j===0){
        wood(lib,x,.626,.313,.79,.036,.242)
        for(const side of [-1,1])stack(lib,x+side*.273,.649,.09,3)
      }else if((i+j)%5===1){
        stack(lib,x-.2,y,.09,3)
        cyl(lib,x+.198,y+.146,.07,.064,.138,.28,j%2?jade:porcelain)
      }else if((i*4+j)%7===3){
        pot(lib,x-.23,y,.04,.31,jade);stack(lib,x+.18,y,.065,4)
      }else books(lib,x,y,.08,.89,1.14)
    }
  }
  wood(lib,0,3.37,0,6.55,.11,.71)
  // Rear wall: a resting area, fluted headboard, two nightstands, wardrobe and entry door.
  const bed=group(decor,-2.86,0,4.89,Math.PI)
  bed.scale.set(.89,.85,.852)
  box(bed,0,1.58,-.02,4.99,3.24,.056,navy)
  for(let i=-14;i<=14;i++)wood(bed,i*.16,1.64,.042,.043,3.26,.055,.005)
  box(bed,0,.82,.18,2.67,1.42,.22,blue,.1)
  shadow(bed,0,0,1.47,4.15,4.8)
  box(bed,0,.25,1.51,2.62,.41,2.64,oak,.025)
  box(bed,0,.448,1.51,2.66,.028,2.67,walnut,.007)
  // Smooth unified tailored fitted mattress skirt (消除双层香肠断层) + quarter-ellipse draped overhanging comforter.
  box(bed,0,.65,1.55,2.54,.4,2.54,sand,.046)
  {
    const quiltPoint=(u,v,lift=0)=>{
      const sx=(u-.5)*2,au=Math.abs(sx)
      const tX=T.MathUtils.clamp((au-.82)/.18,0,1)
      const tZ=T.MathUtils.clamp((v-.86)/.14,0,1)
      const drape=Math.min(1,Math.hypot(tX,tZ))
      const ang=drape*PI*.54
      const xCore=Math.sign(sx)*1.255*Math.min(1,au/.82)
      const x=xCore+Math.sign(sx)*(.046+lift)*sin(tX*PI*.54)
      const zCore=.72+2.08*Math.min(1,v/.86)
      const z=zCore+(.052+lift)*sin(tZ*PI*.54)
      const loft=.024*cos(sx*1.1)*sin(Math.min(1,v/.86)*PI)*(1-drape)
      const pleat=.004*sin(u*PI*15)*drape
      const y=.866+lift+loft-.225*(1-cos(ang))+pleat
      return [x,y,z]
    }
    const qg=new T.PlaneGeometry(1,1,36,34),qp=qg.attributes.position
    for(let i=0;i<qp.count;i++){
      const u=qp.getX(i)+.5,v=qp.getY(i)+.5
      qp.setXYZ(i,...quiltPoint(u,v,0))
    }
    qg.computeVertexNormals()
    const quiltMat=paint('#f2ebe1','fabric').clone()
    quiltMat.side=T.DoubleSide
    mesh(bed,qg,quiltMat,0,0,0)
    // Draped bed-end runner hugging the comforter profile cleanly outside the mattress wall.
    const rg=new T.PlaneGeometry(1,1,34,10),rp=rg.attributes.position
    for(let i=0;i<rp.count;i++){
      const u=rp.getX(i)+.5,vr=rp.getY(i)+.5
      const v=.66+vr*.19
      rp.setXYZ(i,...quiltPoint(u,v,.008))
    }
    rg.computeVertexNormals()
    const runnerMat=paint('#466b61','fabric').clone()
    runnerMat.side=T.DoubleSide
    mesh(bed,rg,runnerMat,0,0,0)
    for(const vr of [.03,.97]){
      const pts=Array.from({length:29},(_,k)=>quiltPoint(k/28,.66+vr*.19,.011))
      curve(bed,pts,.0045,sand,'',28)
    }
  }
  const bedPillowTex=surface(256,160,(c,w,h)=>{
    c.fillStyle='#f0e5d1';c.fillRect(0,0,w,h)
    c.strokeStyle='rgba(72,109,99,.42)';c.lineWidth=2.5;c.strokeRect(18,16,w-36,h-32)
    c.strokeStyle='rgba(176,142,90,.45)';c.lineWidth=1.4;c.strokeRect(25,23,w-50,h-46)
    // Subtle classical Ruyi corner embroidery motifs on the pillow face.
    c.strokeStyle='rgba(72,109,99,.38)';c.lineWidth=1.8
    for(const [cx,cy,sx,sy] of [[38,36,1,1],[w-38,36,-1,1],[38,h-36,1,-1],[w-38,h-36,-1,-1]]){
      c.save();c.translate(cx,cy);c.scale(sx,sy)
      c.beginPath();c.moveTo(0,14);c.quadraticCurveTo(0,0,14,0);c.stroke()
      c.beginPath();c.arc(7,7,3,0,PI*2);c.stroke()
      c.restore()
    }
  })
  const bedPillowMat=paint('#ffffff','fabric').clone();bedPillowMat.map=bedPillowTex
  const bedPillowGeo=(()=>{
    const g=new T.SphereGeometry(1,20,14),p=g.attributes.position,uv=g.attributes.uv
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const corner=1+.14*x*x*z*z
      p.setXYZ(i,x*.54*corner,y*.122*(1.12-.22*(x*x+z*z)),z*.31*corner)
      uv.setXY(i,x*.5+.5,z*.5+.5)
    }
    g.computeVertexNormals()
    return g
  })()
  for(const s of [-1,1]){
    const pg=group(bed,.63*s,.94,.63)
    pg.rotation.x=.32
    mesh(pg,bedPillowGeo,bedPillowMat,0,0,0)
    const seam=Array.from({length:25},(_,k)=>{
      const a=k/24*PI*2,x=cos(a),z=sin(a),c=1+.14*x*x*z*z
      return [x*.552*c,0,z*.322*c]
    })
    curve(pg,seam,.007,blue,'',24)
    wood(bed,s*1.81,.37,.53,.73,.63,.75,.04)
    lamp(bed,1.81*s,.7,.53,.687)
  }
  const back=group(decor,0,0,4.94,Math.PI)
  for(let j=0;j<3;j++){
    const x=-2.89+j*.89
    box(back,x,1.58,.32,.877,3.16,.64,oak,.013)
    rod(back,[x-.32,1.09,.666],[x-.32,1.71,.666],.015,brass)
  }
  box(back,-4.48,1.42,.008,1.66,2.84,.106,walnut)
  box(back,-4.48,1.362,.085,1.46,2.7,.08,navy)
  for(const y of [.685,2])box(back,-4.48,y,.154,1.16,1.16,.033,'#345561')
  rod(back,[-4.96,1.206,.23],[-4.74,1.206,.23],.021,brass)
  // Living area. Each cushion is modelled individually.
  const sofa=group(decor,-2.61,0,-1.243,1.09)
  sofa.scale.set(.895,.876,.914)
  shadow(sofa,0,.004,0,4.77,2.48)
  for(const x of [-1.48,1.48])for(const z of [-.43,.4])cyl(sofa,x,.117,z,.052,.043,.234,walnut)
  box(sofa,0,.315,0,3.38,.34,1.32,blue,.13)
  box(sofa,0,.71,-.527,3.39,1.099,.36,blue,.165).rotation.x=-.115
  for(let i=-1;i<=1;i++){
    const cx=i*.97
    box(sofa,cx,.526,.105,.966,.262,1.03,sand,.121)
    // Tailored contrast piping welt seams along each seat & backrest cushion.
    box(sofa,cx,.646,.582,.91,.015,.016,blue,.006)
    box(sofa,cx,.412,.582,.91,.014,.015,blue,.006)
    const backCush=group(sofa,cx,.933,-.226)
    backCush.rotation.x=-.18
    box(backCush,0,0,0,.965,.758,.334,sand,.146)
    box(backCush,0,.355,.118,.89,.015,.016,blue,.006)
    for(const sx of [-1,1])box(backCush,sx*.458,0,.118,.015,.66,.016,blue,.006)
  }
  const plumpCushionGeo=(()=>{
    const g=new T.SphereGeometry(1,18,14),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const ear=1+.18*x*x*y*y
      p.setXYZ(i,x*.295*ear,y*.305*ear,z*.132*(1.18-.26*(x*x+y*y)))
    }
    g.computeVertexNormals()
    return g
  })()
  for(const s of [-1,1]){
    box(sofa,s*1.607,.601,.008,.292,.66,1.36,blue,.144)
    const pg=group(sofa,s*1.16,.935,.115)
    pg.rotation.set(-.26,-s*.32,s*.18)
    mesh(pg,plumpCushionGeo,paint(s>0?'#ffffee':'#386968',s>0?'wool':'fabric'),0,0,0)
    const welt=Array.from({length:25},(_,k)=>{
      const a=k/24*PI*2,x=cos(a),y=sin(a),ear=1+.18*x*x*y*y
      return [x*.297*ear,y*.307*ear,0]
    })
    curve(pg,welt,.0065,s>0?blue:sand,'',24)
  }
  // Draped woven jacquard/linen throw blanket over the left sofa armrest & seat edge.
  {
    const throwTex=surface(256,512,(c,w,h)=>{
      c.fillStyle='#e6dac2';c.fillRect(0,0,w,h)
      c.fillStyle='rgba(120,98,70,.09)'
      for(let y=0;y<h;y+=4)c.fillRect(0,y,w,1.5)
      for(const [y,hh,col] of [[42,18,'#3d645b'],[70,6,'#a37d4c'],[148,10,'#3d645b'],[354,10,'#3d645b'],[436,6,'#a37d4c'],[452,18,'#3d645b']]){
        c.fillStyle=col;c.fillRect(0,y,w,hh)
      }
      c.strokeStyle='#3d645b';c.lineWidth=2
      for(let x=16;x<w;x+=32){
        c.beginPath();c.moveTo(x,246);c.lineTo(x+12,256);c.lineTo(x,266);c.lineTo(x-12,256);c.closePath();c.stroke()
      }
    })
    const throwMat=paint('#ffffff','fabric').clone()
    throwMat.map=throwTex;throwMat.side=T.DoubleSide
    const spine=[
      [-1.75,.42,.18],[-1.74,.74,.17],[-1.68,.972,.16],[-1.52,.975,.17],
      [-1.41,.76,.22],[-1.28,.672,.34],[-1.22,.668,.56],[-1.2,.52,.645],[-1.19,.33,.65]
    ]
    const path=new T.CatmullRomCurve3(spine.map(a=>new T.Vector3(...a)))
    const tg=new T.PlaneGeometry(1,1,14,32),tp=tg.attributes.position
    for(let i=0;i<tp.count;i++){
      const u=tp.getX(i)+.5,v=tp.getY(i)+.5
      const pt=path.getPointAt(v)
      const spread=.42+.07*sin(v*PI)
      const fold=.012*sin(u*PI*5)*(.4+.6*Math.abs(v-.5)*2)
      const zOff=(u-.5)*spread*(v<.48?1:.72)
      const xOff=(u-.5)*spread*(v<.48?.08:.55)
      tp.setXYZ(i,pt.x+xOff+fold*.4,pt.y+fold,pt.z+zOff)
    }
    tg.computeVertexNormals()
    mesh(sofa,tg,throwMat,0,0,0)
    // Woven linen fringe tassels along the front & outer bottom hems of the throw blanket.
    for(let f=0;f<7;f++){
      const k=(f/6-.5)*.28
      rod(sofa,[-1.19+k*.55,.33,.65+k*.7],[-1.19+k*.55,.265,.655+k*.7],.0035,'#dfd2b7')
      rod(sofa,[-1.75,.42,.18+k*1.3],[-1.755,.355,.18+k*1.3],.0035,'#dfd2b7')
    }
  }
  lamp(decor,-3.93,0,-2.21,1.53)
  // Woven oatmeal-linen carpet with classical Chinese fretwork (回纹) & scrolling lotus corner medallions.
  box(decor,0,.019,-.12,4.36,.038,4.93,paint('#b29674','fabric'),.017)
  const rugTex=surface(1024,1152,(c,w,h)=>{
    c.fillStyle='#d8cbb0';c.fillRect(0,0,w,h)
    c.fillStyle='rgba(128,104,74,.08)'
    for(let y=0;y<h;y+=4)c.fillRect(0,y,w,1.5)
    c.fillStyle='rgba(255,250,238,.12)'
    for(let x=0;x<w;x+=4)c.fillRect(x,0,1.5,h)
    c.strokeStyle='#3d6157';c.lineWidth=14;c.strokeRect(26,26,w-52,h-52)
    c.strokeStyle='#8e714c';c.lineWidth=4;c.strokeRect(46,46,w-92,h-92)
    c.strokeStyle='#8e714c';c.lineWidth=4;c.strokeRect(102,102,w-204,h-204)
    c.strokeStyle='#3d6157';c.lineWidth=2.5;c.strokeRect(114,114,w-228,h-228)
    const fret=(ox,oy,rot)=>{
      c.save();c.translate(ox,oy);c.rotate(rot)
      c.strokeStyle='#6f5638';c.lineWidth=3.2;c.beginPath()
      c.moveTo(-18,-16);c.lineTo(18,-16);c.lineTo(18,16);c.lineTo(-10,16)
      c.lineTo(-10,-6);c.lineTo(8,-6);c.lineTo(8,6);c.lineTo(-2,6)
      c.stroke();c.restore()
    }
    for(let x=152;x<=w-152;x+=46){fret(x,74,0);fret(x,h-74,PI)}
    for(let y=152;y<=h-152;y+=46){fret(74,y,-PI/2);fret(w-74,y,PI/2)}
    for(const [cx,cy,sx,sy] of [[74,74,1,1],[w-74,74,-1,1],[74,h-74,1,-1],[w-74,h-74,-1,-1]]){
      c.save();c.translate(cx,cy);c.scale(sx,sy)
      c.fillStyle='#d8cbb0';c.fillRect(-34,-34,68,68)
      c.strokeStyle='#3d6157';c.lineWidth=4;c.strokeRect(-24,-24,48,48)
      c.strokeStyle='#9b7948';c.lineWidth=3
      c.beginPath();c.arc(0,0,15,0,PI*2);c.stroke()
      c.fillStyle='#3d6157';c.beginPath();c.arc(0,0,6,0,PI*2);c.fill()
      c.strokeStyle='#3d6157';c.lineWidth=2.6
      c.beginPath();c.moveTo(28,48);c.quadraticCurveTo(64,48,64,82);c.quadraticCurveTo(48,64,48,28);c.stroke()
      c.restore()
    }
    c.save();c.translate(w/2,h/2);c.globalAlpha=.24
    for(const r of [165,182,220]){c.strokeStyle='#7a6142';c.lineWidth=2.5;c.beginPath();c.arc(0,0,r,0,PI*2);c.stroke()}
    for(let k=0;k<12;k++){
      c.save();c.rotate(k*PI/6)
      c.strokeStyle='#3d6157';c.lineWidth=3
      c.beginPath();c.moveTo(0,168);c.quadraticCurveTo(22,194,0,216);c.quadraticCurveTo(-22,194,0,168);c.stroke()
      c.restore()
    }
    c.restore()
  })
  const rugMat=paint('#ffffff','fabric').clone()
  rugMat.map=rugTex
  mesh(decor,new T.PlaneGeometry(4.06,4.62),rugMat,0,.0532,-.12).rotation.x=-PI/2
  box(decor,0,.043,-.12,4.06,.014,4.62,paint('#d5c6a8','fabric'),0)
  const table=group(decor,-.25,0,.22)
  shadow(table,0,.052,0,2.96,2.55)
  cyl(table,0,.288,0,.508,.714,.49,walnut,'',56)
  cyl(table,0,.533,0,.992,.978,.091,oak,'',64)
  cyl(table,0,.582,0,.968,.982,.035,paint('#f1dfbe','wall'),'',64)
  for(const [r,h] of [[.946,.603],[.914,.603],[.967,.509],[.647,.123]]){
    const loop=mesh(table,new T.TorusGeometry(r,.006,6,72),brass,0,h,0)
    loop.rotation.x=Math.PI/2
  }
  for(let i=0;i<28;i++){
    const frame=group(table,0,0,0,i*Math.PI/14)
    box(frame,0,.406,.924,.044,.178,.06,walnut,.01)
    box(frame,0,.465,.92,.224,.084,.06,walnut)
    box(frame,0,.325,.924,.208,.033,.058,walnut)
    box(frame,0,.398,.941,.05,.053,.009,brass,0).rotation.z=Math.PI/4
  }
  stack(table,-.58,.599,-.08,2)
  const tea=group(table,.22,.603,.13,-.26)
  box(tea,0,.017,0,.985,.034,.476,walnut,.016)
  for(let i=-7;i<=7;i++)box(tea,i*.06,.037,0,.038,.014,.404,oak,.004)
  const potter=group(tea,-.194,.043,0,.14)
  ball(potter,0,.112,0,.147,.109,.14,jade)
  cyl(potter,0,.197,0,.086,.106,.047,jade)
  cyl(potter,0,.223,0,.092,.093,.014,brass)
  ball(potter,0,.248,0,.035,.028,.035,jade)
  curve(potter,[[-.107,.143,0],[-.21,.189,0],[-.224,.086,0],[-.105,.074,0]],.016,jade)
  curve(potter,[[.099,.102,0],[.16,.137,0],[.192,.207,0],[.22,.23,0]],.026,jade)
  for(const z of [-.106,.106])for(const x of [.138,.336]){
    cyl(tea,x,.053,z,.088,.076,.019,jade)
    cyl(tea,x,.096,z,.069,.042,.072,porcelain)
    cyl(tea,x,.133,z,.06,.06,.004,'#9a5725')
  }
  cyl(table,.393,.612,.791,.109,.094,.026,jade)
  // Song-dynasty tea table composition: celadon bile-vase in open sightline (clear of sofa pillow),
  // celadon tripod censer with curling pale-jade incense wisps, and scholar's handscroll.
  const censer=group(table,.44,.6,-.42)
  cyl(censer,0,.008,0,.09,.098,.016,walnut)
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3
    cyl(censer,.048*Math.sin(a),.03,.048*Math.cos(a),.013,.01,.036,jade)
  }
  ball(censer,0,.076,0,.084,.052,.084,jade)
  cyl(censer,0,.104,0,.064,.068,.014,brass)
  ball(censer,0,.118,0,.058,.032,.058,brass)
  ball(censer,0,.154,0,.016,.02,.016,brass)
  for(const s of [-1,1])curve(censer,[[s*.075,.075,0],[s*.108,.098,0],[s*.08,.112,0]],.008,jade)
  rod(censer,[0,.12,0],[.015,.2,.008],.0025,'#7e5b42')
  ball(censer,.015,.201,.008,.004,.004,.004,'#f0743a')
  const smokeMat=new T.MeshBasicMaterial({color:0xf2f6f3,transparent:true,opacity:.14,depthWrite:false})
  taperBranch(censer,[[.015,.203,.008],[.032,.275,-.01],[-.012,.355,.014],[.018,.445,-.006]],.0036,.0008,smokeMat,12,6)
  const teaScroll=group(table,-.52,.6,.36,.32)
  cyl(teaScroll,0,.022,.04,.021,.021,.34,paint('#efe3c7','fabric')).rotation.z=Math.PI/2
  for(const s of [-1,1])cyl(teaScroll,s*.18,.022,.04,.017,.017,.035,walnut).rotation.z=Math.PI/2
  cyl(teaScroll,0,.022,.04,.022,.022,.028,'#b54534').rotation.z=Math.PI/2
  box(teaScroll,.02,.012,-.05,.24,.022,.038,walnut,.005)
  box(teaScroll,.02,.025,-.05,.18,.006,.024,brass,.002)
  cyl(teaScroll,-.15,.014,-.05,.058,.044,.028,jade)
  plumVase(table,-.18,.6,-.54,1.06,jade,.35)
  // Plaque above the moon gate ("听雨斋") and ink-wash Jiangnan scroll paintings.
  const plaqueTex=surface(512,144,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h)
    g.addColorStop(0,'#2e1a12');g.addColorStop(.5,'#23130c');g.addColorStop(1,'#1a0d08')
    c.fillStyle=g;c.fillRect(0,0,w,h)
    c.strokeStyle='rgba(222,178,94,.16)';c.lineWidth=1
    for(let y=10;y<h;y+=9){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
    c.strokeStyle='#d4a656';c.lineWidth=4;c.strokeRect(10,10,w-20,h-20)
    c.strokeStyle='rgba(212,166,86,.52)';c.lineWidth=1.5;c.strokeRect(18,18,w-36,h-36)
    c.fillStyle='#a83828';c.fillRect(36,42,32,58)
    c.strokeStyle='#f3cfa0';c.lineWidth=1.5;c.strokeRect(38,44,28,54)
    c.fillStyle='#f8e7c8';c.font='bold 18px "STKaiti","KaiTi","SimSun",serif';c.textAlign='center';c.textBaseline='middle'
    c.fillText('鲸',52,58);c.fillText('屿',52,82)
    c.font='bold 64px "STKaiti","KaiTi","SimSun",serif'
    c.fillStyle='rgba(0,0,0,.5)';c.fillText('聽  雨  齋',w*.54+2,h*.52+3)
    const gold=c.createLinearGradient(0,30,0,115)
    gold.addColorStop(0,'#ffe9b3');gold.addColorStop(.55,'#e5b65c');gold.addColorStop(1,'#b58234')
    c.fillStyle=gold;c.fillText('聽  雨  齋',w*.54,h*.52)
  })
  const plaqueMat=new T.MeshStandardMaterial({map:plaqueTex,roughness:.42,metalness:.2})
  const plaque=group(decor,0,3.59,-4.74)
  plaque.rotation.x=.06
  box(plaque,0,0,0,1.22,.25,.05,walnut,.012)
  mesh(plaque,new T.PlaneGeometry(1.1,.185),plaqueMat,0,0,.027)
  for(const sx of [-1,1])for(const sy of [-1,1])box(plaque,sx*.57,sy*.096,.02,.05,.036,.022,brass,.003)
  for(const sx of [-1,1])rod(plaque,[sx*.42,.12,.01],[sx*.42,.28,-.12],.01,brass)
  function inkScroll(x,y,z,rotY,w,h,style){
    const tex=surface(512,1024,(c,cw,ch)=>{
      const silk=c.createLinearGradient(0,0,0,ch)
      silk.addColorStop(0,'#cfcbb9');silk.addColorStop(.5,'#c7c3b0');silk.addColorStop(1,'#bebaa6')
      c.fillStyle=silk;c.fillRect(0,0,cw,ch)
      c.strokeStyle='rgba(92,98,84,.12)';c.lineWidth=1
      for(let py=8;py<ch;py+=16)for(let px=(py%32?0:16);px<cw;px+=32)c.strokeRect(px,py,16,10)
      c.fillStyle='rgba(218,205,176,.58)'
      c.fillRect(142,0,18,116);c.fillRect(cw-160,0,18,116)
      const ax=38,ay=112,aw=cw-76,ah=ch-212
      c.fillStyle='#c4a870';c.fillRect(ax-6,ay-8,aw+12,ah+16)
      c.strokeStyle='#7a633e';c.lineWidth=1.5;c.strokeRect(ax-6,ay-8,aw+12,ah+16)
      const paper=c.createLinearGradient(0,ay,0,ay+ah)
      paper.addColorStop(0,'#f5ecd7');paper.addColorStop(.55,'#ebe0c8');paper.addColorStop(1,'#dfd2b7')
      c.fillStyle=paper;c.fillRect(ax,ay,aw,ah)
      c.save();c.beginPath();c.rect(ax,ay,aw,ah);c.clip()
      if(style==='mountain'){
        const ridge=(yBase,amp,f1,f2,ph,col,alpha,strokes=false)=>{
          const pts=[]
          c.save();c.fillStyle=col;c.globalAlpha=alpha;c.beginPath();c.moveTo(ax,ay+ah)
          for(let px=ax;px<=ax+aw;px+=6){
            const u=(px-ax)/aw
            const py=yBase-amp*(.45+.38*sin(u*f1+ph)+.24*sin(u*f2+ph*1.7)+.14*cos(u*f2*1.9))
            pts.push([px,py]);c.lineTo(px,py)
          }
          c.lineTo(ax+aw,ay+ah);c.closePath();c.fill()
          if(strokes){
            c.strokeStyle='#1f2e33';c.globalAlpha=alpha*.52;c.lineWidth=1.4
            for(let i=2;i<pts.length-2;i+=2){
              const [sx,sy]=pts[i]
              c.beginPath();c.moveTo(sx,sy+4);c.quadraticCurveTo(sx+(i%4-1.5)*7,sy+42,sx+(i%3-1)*12,sy+88);c.stroke()
            }
          }
          c.restore()
        }
        ridge(370,135,5.2,11.4,.4,'#66797d',.26,false)
        ridge(455,125,4.4,9.8,1.9,'#465c61',.42,true)
        ridge(555,105,5.8,13.2,3.1,'#2d4146',.62,true)
        const mistBand=(ym,hm)=>{
          const fg=c.createLinearGradient(0,ym,0,ym+hm)
          fg.addColorStop(0,'rgba(244,235,214,0)');fg.addColorStop(.5,'rgba(244,235,214,.86)');fg.addColorStop(1,'rgba(244,235,214,0)')
          c.fillStyle=fg;c.fillRect(ax,ym,aw,hm)
        }
        mistBand(395,95)
        c.fillStyle='rgba(248,244,234,.85)'
        c.beginPath();c.moveTo(192,462);c.quadraticCurveTo(202,525,196,588);c.lineTo(212,588);c.quadraticCurveTo(214,522,202,462);c.fill()
        c.strokeStyle='#2c3e42';c.lineWidth=1.3
        c.beginPath();c.moveTo(199,472);c.lineTo(202,575);c.stroke()
        mistBand(555,95)
        c.fillStyle='#243337';c.globalAlpha=.82
        c.beginPath();c.moveTo(ax,730);c.quadraticCurveTo(135,668,238,708);c.quadraticCurveTo(180,742,ax,765);c.closePath();c.fill()
        c.strokeStyle='#1d292c';c.fillStyle='#263539';c.lineWidth=2.4
        c.beginPath();c.moveTo(106,654);c.quadraticCurveTo(148,670,192,652);c.lineTo(176,668);c.lineTo(122,668);c.closePath();c.fill()
        for(const px of [128,148,168])c.fillRect(px,668,3,30)
        c.fillRect(120,696,56,4)
        c.strokeStyle='#1b2527';c.lineWidth=4.5;c.lineCap='round'
        c.beginPath();c.moveTo(82,718);c.quadraticCurveTo(96,655,78,608);c.quadraticCurveTo(108,588,142,596);c.stroke()
        c.lineWidth=1.4
        for(const [nx,ny] of [[78,605],[104,592],[136,596],[64,622]]){
          for(let a=0;a<9;a++){
            const ang=-PI+.14*a
            c.beginPath();c.moveTo(nx,ny);c.lineTo(nx+16*cos(ang),ny+14*sin(ang));c.stroke()
          }
        }
        c.strokeStyle='#324448';c.lineWidth=2.6
        c.beginPath();c.moveTo(218,712);c.quadraticCurveTo(252,692,286,714);c.stroke()
        c.globalAlpha=.92;c.fillStyle='#192326'
        c.beginPath();c.moveTo(286,812);c.quadraticCurveTo(342,830,398,808);c.quadraticCurveTo(344,819,286,812);c.fill()
        c.beginPath();c.arc(338,806,14,PI,0);c.fill()
        c.fillRect(362,794,3,17)
        c.lineWidth=1.2;c.beginPath();c.moveTo(364,796);c.lineTo(402,782);c.stroke()
        c.fillStyle='#df6d3b';c.beginPath();c.arc(363,792,3.8,0,PI*2);c.fill()
        c.globalAlpha=.32;c.strokeStyle='#485c60';c.lineWidth=1.4
        for(let k=0;k<7;k++){c.beginPath();c.moveTo(255+k*10,832+k*9);c.lineTo(415-k*11,832+k*9);c.stroke()}
        c.globalAlpha=.65;c.strokeStyle='#2c3b3e';c.lineWidth=1.6
        for(const [gx,gy] of [[195,248],[214,236],[232,244],[248,232]]){
          c.beginPath();c.moveTo(gx-6,gy+3);c.quadraticCurveTo(gx-2,gy-2,gx,gy+1);c.quadraticCurveTo(gx+2,gy-2,gx+6,gy+3);c.stroke()
        }
      }else{
        const moon=c.createRadialGradient(178,248,8,178,248,130)
        moon.addColorStop(0,'rgba(255,252,240,.85)');moon.addColorStop(.38,'rgba(255,250,235,.32)');moon.addColorStop(1,'rgba(235,224,200,0)')
        c.fillStyle=moon;c.fillRect(ax,ay,aw,320)
        c.fillStyle='rgba(66,76,72,.32)'
        c.beginPath();c.moveTo(ax,918);c.lineTo(ax,735);c.quadraticCurveTo(118,695,168,756);c.quadraticCurveTo(212,835,195,918);c.closePath();c.fill()
        c.strokeStyle='rgba(38,44,42,.55)';c.lineWidth=3
        c.beginPath();c.moveTo(ax+6,742);c.quadraticCurveTo(116,704,164,760);c.stroke()
        const strokeBranch=(pts,w0,w1,alpha=.9)=>{
          c.save();c.strokeStyle='#221f1d';c.globalAlpha=alpha;c.lineCap='round'
          const steps=26
          for(let i=0;i<steps;i++){
            const t0=i/steps,t1=(i+1)/steps
            const pt=t=>{
              const m=pts.length-1,f=t*m,idx=Math.min(m-1,Math.floor(f)),u=f-idx
              return [pts[idx][0]+(pts[idx+1][0]-pts[idx][0])*u,pts[idx][1]+(pts[idx+1][1]-pts[idx][1])*u]
            }
            const [x0,y0]=pt(t0),[x1,y1]=pt(t1)
            c.lineWidth=w0+(w1-w0)*Math.pow(t0,.78)
            c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()
          }
          c.restore()
        }
        strokeBranch([[68,865],[118,745],[162,625],[138,488],[198,372],[298,285],[396,228]],18,3.2,.9)
        strokeBranch([[146,542],[226,486],[316,472],[408,494]],9.5,2.2,.86)
        strokeBranch([[142,462],[98,378],[76,296],[92,226]],7.5,1.8,.84)
        strokeBranch([[224,352],[252,272],[242,198]],6,1.6,.82)
        strokeBranch([[278,478],[328,422],[386,396]],5,1.5,.8)
        strokeBranch([[176,612],[254,586],[332,602]],6.5,1.8,.8)
        const twigs=[
          [[318,274],[358,212]],[[352,254],[418,264]],[[228,348],[182,286]],[[102,368],[62,338]],
          [[84,274],[124,218]],[[248,482],[276,426]],[[346,478],[388,528]],[[272,590],[316,554]],
          [[202,418],[154,382]],[[342,412],[364,358]],[[245,244],[285,196]]
        ]
        twigs.forEach(tw=>strokeBranch(tw,3.2,1.1,.78))
        const drawPlum=(px,py,r,pal,bud=false)=>{
          c.save();c.translate(px,py)
          if(bud){
            c.fillStyle=pal[0];c.globalAlpha=.92
            c.beginPath();c.arc(0,0,r*.62,0,PI*2);c.fill()
            c.fillStyle='#2b1d1c';c.beginPath();c.arc(0,r*.55,r*.28,0,PI*2);c.fill()
            c.restore();return
          }
          const a0=(px+py)*.13
          for(let k=0;k<5;k++){
            const a=a0+k*PI*2/5,cx=cos(a)*r*.58,cy=sin(a)*r*.58
            c.fillStyle=k%2?pal[0]:pal[1];c.globalAlpha=.9
            c.beginPath();c.arc(cx,cy,r*.48,0,PI*2);c.fill()
            c.fillStyle=pal[2];c.globalAlpha=.55
            c.beginPath();c.arc(cx*.82,cy*.82,r*.26,0,PI*2);c.fill()
          }
          c.globalAlpha=.95;c.fillStyle='#381c1d';c.beginPath();c.arc(0,0,r*.2,0,PI*2);c.fill()
          c.strokeStyle='#ecc35c';c.lineWidth=1
          for(let s=0;s<6;s++){
            const sa=a0+s*PI/3
            c.beginPath();c.moveTo(0,0);c.lineTo(cos(sa)*r*.38,sin(sa)*r*.38);c.stroke()
          }
          c.restore()
        }
        const pals=[['#ba3348','#df687c','#fde3e7'],['#e27b90','#f3aab9','#fff3f5'],['#c94458','#ea8597','#fce8ec']]
        const blooms=[
          [286,294,15,0,0],[314,272,13,1,0],[348,252,16,0,0],[382,234,12,2,0],[412,262,10,0,1],[356,214,11,1,1],
          [222,356,16,2,0],[246,312,13,0,0],[248,264,14,1,0],[242,208,11,2,0],[282,202,9,0,1],[184,292,13,1,0],
          [116,388,15,0,0],[92,338,13,2,0],[78,288,14,1,0],[92,232,11,0,0],[122,222,9,2,1],[64,338,9,0,1],
          [198,488,15,2,0],[246,478,16,0,0],[292,474,14,1,0],[342,480,15,0,0],[392,492,12,2,0],[386,524,10,1,1],
          [274,432,13,1,0],[334,418,14,0,0],[378,398,12,2,0],[362,362,9,0,1],[162,386,12,2,0],
          [226,592,14,0,0],[276,588,15,1,0],[314,558,12,2,0],[328,602,10,0,1],[154,536,13,1,0]
        ]
        blooms.forEach(([bx,by,br,pi,bd])=>drawPlum(bx,by,br,pals[pi],!!bd))
        for(const [x0,x1,col,lw,al] of [[378,354,'#3e5445',5,.45],[412,392,'#223328',7,.82],[436,422,'#283a2e',5.5,.74]]){
          c.save();c.strokeStyle=col;c.globalAlpha=al;c.lineWidth=lw;c.lineCap='butt'
          for(let seg=0;seg<5;seg++){
            const yA=918-seg*82,yB=yA-76,xa=x0+(x1-x0)*(seg/5),xb=x0+(x1-x0)*((seg+1)/5)
            c.beginPath();c.moveTo(xa,yA);c.lineTo(xb,yB);c.stroke()
            c.fillStyle=col;c.fillRect(xb-lw*.75,yB-3,lw*1.5,3)
          }
          c.restore()
        }
        const bamLeaf=(lx,ly,ang,len,col,al)=>{
          c.save();c.translate(lx,ly);c.rotate(ang);c.fillStyle=col;c.globalAlpha=al
          c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(len*.38,-len*.13,len,0);c.quadraticCurveTo(len*.38,len*.11,0,0);c.fill()
          c.restore()
        }
        for(const [cx,cy,al] of [[396,655,.84],[424,712,.78],[384,748,.82],[358,692,.48],[416,608,.75]]){
          for(const a of [2.15,2.48,2.78,1.85])bamLeaf(cx,cy,a,48+(cx%14),'#213327',al)
        }
      }
      c.globalAlpha=.88;c.fillStyle='#24282a';c.font='bold 26px "STKaiti","KaiTi","SimSun",serif';c.textAlign='center'
      const title=style==='mountain'?'烟雨江南':'疏影暗香'
      const poem=style==='mountain'?'水木清华听雨眠':'暗香浮动月黄昏'
      for(let i=0;i<title.length;i++)c.fillText(title[i],style==='mountain'?cw-82:88,168+i*34)
      c.font='17px "STKaiti","KaiTi","SimSun",serif';c.globalAlpha=.74
      const colX=style==='mountain'?cw-114:118
      for(let i=0;i<poem.length;i++)c.fillText(poem[i],colX,176+i*22)
      const sx=style==='mountain'?cw-94:76,sy=318
      c.globalAlpha=.88;c.fillStyle='#ab3326';c.fillRect(sx,sy,24,24)
      c.strokeStyle='#ab3326';c.lineWidth=2;c.strokeRect(sx+1,sy+32,22,22)
      c.fillStyle='#f4ead5';c.font='bold 14px serif';c.fillText('鲸',sx+12,sy+17)
      c.fillStyle='#ab3326';c.fillText('斋',sx+12,sy+48)
      c.restore()
    })
    const artMat=new T.MeshStandardMaterial({map:tex,roughness:.74})
    const g=group(decor,x,y,z,rotY)
    box(g,0,0,.008,w,h,.01,paint('#cfcbb9','fabric'),0)
    mesh(g,new T.PlaneGeometry(w*.98,h*.98),artMat,0,0,.0145)
    cyl(g,0,h/2+.014,.014,.016,.016,w+.05,walnut).rotation.z=PI/2
    cyl(g,0,-h/2-.014,.016,.024,.024,w+.1,walnut).rotation.z=PI/2
    for(const s of [-1,1]){
      cyl(g,s*(w/2+.028),h/2+.014,.014,.018,.018,.02,brass).rotation.z=PI/2
      cyl(g,s*(w/2+.044),-h/2-.014,.016,.026,.026,.032,jade).rotation.z=PI/2
      rod(g,[0,h/2+.16,.01],[s*w*.28,h/2+.02,.014],.003,walnut)
    }
    ball(g,0,h/2+.165,.012,.011,.011,.011,brass)
  }
  inkScroll(.02,2.14,4.96,Math.PI,.76,1.56,'mountain')
  inkScroll(-5.48,2.24,-4.87,0,.56,1.24,'mountain')
  inkScroll(5.48,2.24,-4.87,0,.56,1.24,'plum')
  // East wall studio with a painted mountain scene.
  const studio=group(decor,5.18,0,-1.3,-Math.PI/2)
  studio.scale.y=.887
  shadow(studio,0,0,0,4.01,2.1)
  wood(studio,0,.946,0,3.84,.123,1.291,.042)
  for(const s of [-1,1]){
    box(studio,s*1.53,.453,0,.617,.9,1.096,walnut,.019)
    for(let j=0;j<3;j++){
      box(studio,s*1.53,.208+j*.264,.571,.592,.23,.055,oak,.014)
      rod(studio,[s*1.53-.108,.22+j*.264,.612],[s*1.53+.108,.22+j*.264,.612],.011,brass)
    }
  }
  box(studio,0,1.198,-.154,.086,.371,.101,iron)
  box(studio,0,1.024,-.14,.582,.029,.36,iron)
  box(studio,0,1.625,-.106,1.625,.937,.08,'#24292b',.037)
  // Local study wallpaper. No data from the host is drawn here.
  const landscape=surface(1024,576,(ctx,w,h)=>{
    const background=ctx.createLinearGradient(0,0,0,h)
    background.addColorStop(0,'#183b4a')
    background.addColorStop(.58,'#93babb')
    background.addColorStop(1,'#315e64')
    ctx.fillStyle=background
    ctx.fillRect(0,0,w,h)
    ctx.fillStyle='#ffedbd'
    ctx.beginPath();ctx.arc(708,176,73,0,Math.PI*2);ctx.fill()
    for(let i=0;i<3;i++){
      ctx.fillStyle=['#638b90','#416e75','#21474f'][i]
      ctx.beginPath();ctx.moveTo(0,410)
      for(let x=0;x<=w;x+=2){
        const ridge=225+i*54+60*Math.sin(x*.009+i)+20*Math.cos(x*.027-i)+5*Math.sin(x*.071)
        ctx.lineTo(x,Math.min(410,ridge))
      }
      ctx.lineTo(w,410);ctx.closePath();ctx.fill()
    }
    ctx.fillStyle='#ffe8b69c'
    for(let i=0;i<22;i++)ctx.fillRect(698+24*Math.sin(i*5)-i*1.8,422+i*6,22+i*3,2)
    ctx.fillStyle='#fff0cf'
    ctx.font='44px "KaiTi",serif'
    for(const [i,letter] of [...'听雨斋'].entries())ctx.fillText(letter,86,99+56*i)
    ctx.fillStyle='#bc5948';ctx.fillRect(97,236,23,23)
  })
  const display=new T.MeshBasicMaterial({map:landscape,toneMapped:false})
  mesh(studio,new T.PlaneGeometry(1.555,.867),display,0,1.628,-.062)
  box(studio,0,1.038,.365,.73,.048,.232,iron,.018)
  for(let i=0;i<14;i++)for(let j=0;j<4;j++)box(studio,(i-6.5)*.049,1.066,.286+j*.05,.042,.015,.041,'#d7d7ca',0)
  ball(studio,.574,1.044,.373,.066,.04,.101,porcelain)
  lamp(studio,-1.417,1.014,0,.87)
  pot(studio,1.433,1.014,-.162,.63,jade)
  stack(studio,1.131,1.014,.091,2)
  // Unrolled rice-paper scroll, brass paperweight, inkstone and celadon seal box on the study desk.
  const deskArt=group(studio,-.58,1.008,.18)
  box(deskArt,0,.003,0,.44,.005,.29,paint('#f7edd6','fabric'),0)
  cyl(deskArt,-.22,.018,0,.018,.018,.31,paint('#e6d7b8','fabric')).rotation.x=Math.PI/2
  for(const s of [-1,1])cyl(deskArt,-.22,.018,s*.165,.014,.014,.026,walnut).rotation.x=Math.PI/2
  box(deskArt,-.05,.014,0,.03,.016,.22,walnut,.004)
  box(deskArt,-.05,.023,0,.018,.006,.18,brass,.002)
  cyl(deskArt,.16,.01,-.05,.072,.078,.018,iron)
  box(deskArt,.15,.022,.06,.022,.014,.062,'#25292c',.002)
  const sealBox=group(studio,.76,1.008,-.2)
  cyl(sealBox,0,.016,0,.052,.048,.032,jade)
  cyl(sealBox,0,.033,0,.054,.054,.006,brass)
  box(sealBox,.085,.024,.02,.032,.048,.032,jade,.004)
  ball(sealBox,.085,.055,.02,.012,.014,.012,brass)
  // An integrated walnut-and-brass tablet cradle suspended seamlessly from the desk apron, at Xiaoyu's reach.
  box(studio,.887,.764,.62,.406,.028,.276,walnut,.009)
  box(studio,.887,.842,.502,.406,.168,.034,walnut,.008)
  box(studio,.887,.855,.624,.324,.156,.024,brass,.006)
  for(const s of [-1,1]){
    box(studio,.887+s*.184,.846,.562,.028,.172,.162,walnut,.006)
    rod(studio,[.887+s*.184,.768,.69],[.887+s*.184,.905,.52],.011,walnut)
    box(studio,.887+s*.11,.783,.738,.046,.022,.018,brass,.004)
  }
  for(const y of [2.473,3.078]){
    wood(studio,0,y,-.36,3.9,.057,.47)
    books(studio,-.922,y+.031,-.31,1.576,1.14)
    stack(studio,.87,y+.032,-.365,4)
    pot(studio,1.48,y+.029,-.31,.32)
  }
  const chair=group(studio,-.308,0,1.172,-.23)
  shadow(chair,0,0,0,1.43,1.432)
  // Horseshoe-back chair, curved rails and a pierced central splat.
  for(const s of [-1,1]){
    for(const z of [-.302,.302]){
      rod(chair,[s*.354,.01,z],[s*.329,z>0?1.106:.895,z],.033,walnut)
      cyl(chair,s*.354,.052,z,.038,.038,.083,brass)
    }
    rod(chair,[s*.346,.171,-.31],[s*.346,.171,.31],.02,walnut)
    rod(chair,[-.342,.182,s*.301],[.342,.182,s*.301],.022,walnut)
    curve(chair,[[s*.438,.868,-.405],[s*.34,.892,-.339],[s*.404,.964,.026],[s*.328,1.135,.311],[0,1.189,.418]],.036,walnut)
  }
  box(chair,0,.537,0,.803,.09,.765,walnut,.034)
  box(chair,0,.618,0,.739,.103,.682,blue,.05)
  box(chair,0,.887,.341,.195,.632,.055,walnut,.016).rotation.x=.183
  box(chair,0,.952,.38,.137,.142,.033,oak,.011).rotation.z=Math.PI/4
  mesh(chair,new T.TorusGeometry(.05,.009,6,24),brass,0,.951,.41)
  const brushes=group(studio,-.93,1.008,.253)
  cyl(brushes,0,.124,0,.086,.082,.251,jade)
  for(let i=0;i<5;i++){
    const p=group(brushes,(i-2)*.029,.214,.018*Math.sin(i))
    p.rotation.z=(2-i)*.169
    rod(p,[0,-.121,0],[0,.267,0],.009,oak)
    cyl(p,0,.267,0,.012,.011,.031,brass)
    cyl(p,0,.313,0,.001,.019,.061,i%2?navy:porcelain)
  }
  const post=group(decor,5.523,0,2.256,-Math.PI/2)
  box(post,0,.582,0,2.456,1.075,.63,navy,.029)
  wood(post,0,1.145,0,2.513,.085,.733)
  for(let i=-1;i<=1;i++){
    wood(post,i*.798,.597,.333,.756,.927,.052)
    ball(post,i*.8,.901,.4,.03,.03,.03,brass)
  }
  wood(post,0,.732,.386,.445,.073,.288)
  for(const s of [-1,1])box(post,s*.123,.785,.451,.032,.078,.022,brass)
  const mail=group(post,0,1.205,.051,-.15)
  for(let n=0;n<4;n++){
    const letter=group(mail,.011*n,.197,.072*n-.132)
    letter.rotation.x=-.28
    box(letter,0,0,0,.552,.324,.016,n===3?'#fff3d8':'#c4936b',.007)
    for(const s of [-1,1])rod(letter,[s*.269,.157,.012],[0,-.021,.012],.005,'#ad9677')
    ball(letter,0,-.015,.019,.04,.04,.01,'#af503e')
    box(mail,0,.047,.072*n-.096,.589,.084,.014,brass,.004)
  }
  pot(post,.86,1.193,0,.603,jade);stack(post,-.778,1.191,0,3)
  plumVase(post,-.43,1.188,-.15,.9,porcelain,-.32)
  const clock=group(post,0,2.314,-.43)
  const dial=cyl(clock,0,0,0,.51,.51,.089,brass,'',56)
  dial.rotation.x=Math.PI/2
  const face=cyl(clock,0,0,.041,.464,.464,.034,porcelain,'',56)
  face.rotation.x=Math.PI/2
  for(let k=0;k<12;k++){
    const a=k*Math.PI/6
    rod(clock,[.383*Math.sin(a),.383*Math.cos(a),.064],[.434*Math.sin(a),.434*Math.cos(a),.064],.008,iron)
  }
  // Keep the working clock outside the static furniture batch.
  clock.updateWorldMatrix(true,false)
  const hands=group(scene)
  clock.matrixWorld.decompose(hands.position,hands.quaternion,hands.scale)
  const minute=group(hands),hour=group(hands)
  rod(minute,[0,0,.106],[0,.361,.106],.014,iron)
  rod(hour,[0,0,.131],[0,.256,.131],.021,iron)
  ball(hands,0,0,.148,.034,.034,.023,brass)
  function setTime(time){
    const local=new Date(time+8*3600000)
    minute.rotation.z=-local.getUTCMinutes()*Math.PI/30
    hour.rotation.z=-(local.getUTCHours()+local.getUTCMinutes()/60)*Math.PI/6
  }
  const lights=[light(-.17,2.77,.472,3.95,5.6,0xffb668),light(-3.9,1.31,-2.21,2.35,4.3,0xffbe76),light(5.23,1.902,-2.743,2.55,3.9,0xffd292),
    light(-1.071,1.52,4.16,1.65,3.7,0xffae64),light(-4.63,1.52,4.16,1.65,3.7,0xffae64)]
  lights.push(light(-2.631,2.142,-.44,1.05,4.6,0xffcc91),light(2.51,2.12,-2.102,1.18,4.9,0xffcc91),
    light(-2.15,2.68,-4.42,1.45,4.4,0xffa458),light(2.15,2.68,-4.42,1.45,4.4,0xffa458))
  for(const l of lights)l.userData.power=l.intensity
  const ring=(p,x,y,z,r)=>mesh(p,new T.TorusGeometry(r,.008,6,24),brass,x,y,z)
  // Softly gathered silk-gauze canopy bed curtains & open Chinese fretwork spandrel brackets (挂落角饰).
  const gauzeMat=paint('#f3ead8','fabric').clone()
  gauzeMat.side=T.DoubleSide;gauzeMat.roughness=.72
  function bedCurtain(sideSign,zPost,zDir,spanTop=.68){
    const rear=zDir>0
    const g=new T.PlaneGeometry(1,1,24,28),p=g.attributes.position
    for(let i=0;i<p.count;i++){
      const u=p.getX(i)+.5,v=p.getY(i)+.5
      const y=.34+2.074*v
      const down=1-T.MathUtils.smoothstep(v,.36,.96)
      const skirt=1-T.MathUtils.smoothstep(v,0,.36)
      // Rear curtains cinch to the inner-front face of the post (|x|<=1.415 < nightstand 1.445, z>=0.32 > headboard 0.29).
      const x0=rear?(.98+.33*down-.03*skirt):((1.43-spanTop)+down*(spanTop-.11)-skirt*.08)
      const x1=rear?1.415:(1.45+.04*down)
      const x=sideSign*(x0+u*(x1-x0))
      const pinch=Math.exp(-Math.pow((v-.36)/.16,2))
      const pleat=(.008+.018*(1-.6*pinch))*sin(u*PI*7.5)
      const wrap=rear?-.025*Math.pow(u,2)*(1-.5*down):Math.pow(u,2.2)*.14*(1-.65*down)*zDir
      const z=(rear?.338:zPost-zDir*.058)+wrap+pleat
      p.setXYZ(i,x,y,z)
    }
    g.computeVertexNormals()
    mesh(bed,g,gauzeMat,0,0,0)
    // Warm-gold silk tie-back loop, celadon jade bi-ring & crimson silk tassel cinching the gathered waist.
    const tx=sideSign*(rear?1.375:1.41),ty=1.086,tz=rear?.325:(zPost-zDir*.038)
    const tie=mesh(bed,new T.TorusGeometry(rear?.068:.082,.011,7,24),brass,tx,ty,tz)
    tie.rotation.set(PI/2-.12*zDir,sideSign*.18,0)
    const jx=sideSign*(rear?1.335:1.365),jz=rear?.375:(tz-zDir*.045)
    mesh(bed,new T.TorusGeometry(.026,.006,6,18),jade,jx,ty-.085,jz)
    ball(bed,jx,ty-.125,jz,.012,.012,.012,brass)
    cyl(bed,jx,ty-.205,jz,.008,.02,.135,'#a63528','',10)
    // Open Chinese fretwork corner spandrel (中式镂空回纹挂落角饰) under the canopy beam.
    const bz=rear?.32:(zPost-zDir*.068)
    box(bed,sideSign*1.18,2.34,bz,.48,.024,.028,oak,0)
    box(bed,sideSign*1.39,2.19,bz,.024,.42,.028,oak,0)
    box(bed,sideSign*1.28,2.21,bz,.22,.022,.026,oak,0)
    box(bed,sideSign*1.17,2.275,bz,.022,.14,.026,oak,0)
    box(bed,sideSign*1.29,2.29,bz,.075,.075,.024,brass,.004).rotation.z=PI/4
  }
  // Delicate pleated silk upper valance along the front canopy rail.
  {
    const vg=new T.PlaneGeometry(1,1,44,6),vp=vg.attributes.position
    for(let i=0;i<vp.count;i++){
      const u=vp.getX(i)+.5,v=vp.getY(i)+.5
      const arch=.046*sin(u*PI)
      const y=2.25+.164*v+arch*(1-v)
      const z=3.004+.014*sin(u*PI*19)*(1-.4*v)
      vp.setXYZ(i,(u-.5)*2.78,y,z)
    }
    vg.computeVertexNormals()
    mesh(bed,vg,gauzeMat,0,0,0)
  }
  for(const s of [-1,1]){
    box(sofa,s*1.615,.916,.003,.199,.093,1.44,walnut,.024)
    for(const z of [.59,-.59])box(sofa,s*1.631,.509,z,.13,.83,.123,walnut)
    for(const z of [.22,2.94]){
      cyl(bed,1.454*s,1.414,z,.056,.064,2.828,walnut)
      for(const y of [.319,2.39,2.786])cyl(bed,1.454*s,y,z,.075,.075,.046,brass)
      box(bed,0,2.703,z,2.916,.161,.125,walnut)
      for(let i=-7;i<=7;i++)box(bed,i*.182,2.532,z,.024,.21,.035,oak,0)
      box(bed,0,2.414,z,2.917,.048,.061,walnut)
    }
    box(bed,s*1.454,2.686,1.58,.108,.188,2.819,walnut)
    bedCurtain(s,2.94,-1,.68)
    bedCurtain(s,.22,1,.46)
    for(const y of [.264,.517])ring(bed,s*1.81,y,.927,.06)
    for(const y of [.216,.48,.744])ring(studio,s*1.53,y,.612,.047)
  }
  box(sofa,0,1.235,-.566,3.534,.082,.256,walnut,.02)
  box(sofa,0,.287,.648,3.461,.183,.082,walnut)
  for(let i=-1;i<=1;i++)ring(post,.8*i,.837,.396,.064)
  for(const [id,x,y,z,s] of [['shelf',-5.29,1.765,-.3,.79],['desk',4.97,1.67,-1.311,.68],
    ['letters',5.381,1.45,2.21,.61],['bed',-2.943,1.04,3.37,.86],['garden',0,1.806,-4.98,1.5],
    ['xiaoyu',-.25,1.108,.22,.513]]){
    targets.push({id,point:new T.Vector3(x,y,z),radius:s})
  }
  // Keep these four large pieces independently cullable. On the wall side
  // of a station the camera may be inside the object being inspected.
  const stations={read:lib,work:studio,letter:post,tea:table}
  for(const part of Object.values(stations)){
    scene.attach(part)
    batch(part)
  }
  post.attach(hands)
  batch(shell);batch(decor)
  // The shoot belongs to the existing camellia. Keep it out of the static
  // batches so a remote save or a reset can change it without rebuilding.
  const shoot=group(scene,3.331,.007,-3.82),sprig=group(shoot),bud=group(shoot),bloom=group(shoot)
  taperBranch(sprig,[[.02,.39,0],[.085,.492,.052],[.111,.579,.077]],.01,.004,'#665235',7,5)
  for(const side of [-1,1]){
    const arm=group(sprig,.094,.525+side*.009,.061,side*1.25)
    const leaf=mesh(arm,camelliaLeafGeo,sheetMat(side===1?'#7faf58':'#8dbb67',.34),0,0,0)
    leaf.scale.set(.085,.073,.102)
    leaf.rotation.x=-.32
  }
  const outward=new T.Vector3(.12,.7,.69)
  smallBloom(bud,.111,.579,.077,outward,1.36,'#e57482','#fac6aa',true)
  smallBloom(bloom,.111,.579,.077,outward,1.53,'#f67b84','#ffe6bc')
  batch(sprig);batch(bud);batch(bloom)
  shoot.visible=false
  let study
  function personal(stage,canvas){
    shoot.visible=stage>0
    bud.visible=stage===2
    bloom.visible=stage>=3
    if(canvas){
      study??=new T.CanvasTexture(canvas)
      study.colorSpace=T.SRGBColorSpace
      study.needsUpdate=true
    }
    display.map=canvas?study:landscape
  }
  return {lights,bulb,yard,setTime,stations,cover:makeCover(scene,paint),personal}
}

// Folded at the foot of the bed until the character lies down. The same
// vertices unfold over the feet and knees, then drape onto the mattress.
function makeCover(scene,paint){
  const linen=surface(512,400,(c,w,h)=>{
    c.fillStyle='#456d78';c.fillRect(0,0,w,h)
    c.strokeStyle='#82a195';c.lineWidth=1.4
    for(let y=0;y<h;y+=50)for(let x=(y%100?0:32);x<w;x+=64){
      c.beginPath()
      c.moveTo(x-31,y);c.lineTo(x,y-24);c.lineTo(x+31,y);c.lineTo(x,y+24)
      c.closePath();c.stroke()
      c.beginPath();c.arc(x,y,4,0,Math.PI*2);c.stroke()
    }
    for(const y of [5,10,381,393]){
      c.fillStyle='#e9d5a9';c.fillRect(0,y,w,y===381?8:2)
    }
  })
  const material=paint('#f5efe3','fabric').clone()
  material.map=linen;material.side=T.DoubleSide
  const geom=new T.PlaneGeometry(1,1,52,44)
  const {position:p,uv}=geom.attributes
  const folded=p.clone()
  for(let i=0;i<p.count;i++){
    const u=uv.getX(i),v=uv.getY(i),x=(u-.5)*1.36,side=Math.abs(x)
    const edge=T.MathUtils.smoothstep(side,.205,.678)
    const height=T.MathUtils.smoothstep(v,.01,.431)*(1-edge)
    const ripple=.019*Math.cos(x*29+v*5)+.008*Math.sin(v*27+x*22)
    p.setXYZ(i,x,.765+.58*height+.115*v*height+ripple*(1-edge),.932*v)
    folded.setXYZ(i,x,.805+.034*Math.sin(v*Math.PI)+.004*Math.sin(u*36),.324*v-.204)
  }
  geom.computeVertexNormals()
  const open=geom.attributes.position.clone(),normals=geom.attributes.normal.clone()
  geom.setAttribute('position',folded);geom.computeVertexNormals()
  geom.morphAttributes.position=[open];geom.morphAttributes.normal=[normals]
  const blanket=new T.Mesh(geom,material)
  blanket.position.set(-2.46,0,2.781)
  blanket.userData.dynamic=true
  blanket.castShadow=true;blanket.receiveShadow=true;scene.add(blanket)
  return amount=>{blanket.morphTargetInfluences[0]=amount}
}
