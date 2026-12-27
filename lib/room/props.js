import * as T from './three.js'
import {docks} from './motion.js'
import {group,batch} from './build.js'
import {paintCourtyard} from './sketch.js'

const {PI,sin,cos}=Math
export const objectNames={tea:'茶杯',read:'书卷',letter:'信笺',work:'平板',water:'水壶'}

// One physical instance of each prop. Grip points are children of its moving
// parts, so the fingers follow the covers as the book opens and closes.
export function makeProps(scene,tools){
  const {box,cyl,ball,curve,rod,mesh,paint}=tools
  const bronze=paint('#e5b664','brass'),celadon=paint('#6cb0a0','glaze')
  const paper='#ffe8c3',green='#225452'
  const root=group(scene);root.userData.dynamic=true
  const props={}
  for(const [id,[x,y,z,yaw]] of Object.entries(docks)){
    const node=group(root,x,y,z,yaw)
    node.name=id
    props[id]={node,home:node.position.clone(),orientation:node.quaternion.clone(),
      hands:[group(node),group(node)],animate:()=>{}}
  }
  const cup=group(props.tea.node)
  const pottery=new T.LatheGeometry([[0,-.057],[.048,-.057],[.05,-.045],[.044,-.039],[.064,-.02],[.082,.02],[.086,.054],[.079,.054],[.075,.027],[.058,-.012],[0,-.028]].map(([x,y])=>new T.Vector2(x,y)),42)
  mesh(cup,pottery,celadon,0,0,0)
  mesh(cup,new T.TorusGeometry(.082,.0038,7,42),bronze,0,.054,0).rotation.x=PI/2
  mesh(cup,new T.TorusGeometry(.047,.0025,6,36),bronze,0,-.052,0).rotation.x=PI/2
  const teaSoup=new T.MeshStandardMaterial({color:'#9e5219',roughness:.07,metalness:.08,envMapIntensity:1.25})
  cyl(cup,0,.039,0,.076,.076,.002,teaSoup,'',36)
  mesh(cup,new T.TorusGeometry(.073,.0016,6,36),'#c9813d',0,.0405,0).rotation.x=PI/2
  for(const [lx,lz,ly] of [[-.018,.012,.0405],[.022,-.014,.0405]]){
    ball(cup,lx,ly,lz,.006,.0015,.0035,'#3d5e31')
  }
  for(let i=0;i<16;i++){
    const a=i*PI/8
    ball(cup,.077*sin(a),.011,.077*cos(a),.004,.011,.004,bronze)
    if(i%2===0)rod(cup,[.054*sin(a),-.022,.054*cos(a)],[.078*sin(a),.032,.078*cos(a)],.0022,celadon)
  }
  batch(cup)
  const steam=group(cup)
  const vapour=new T.MeshBasicMaterial({color:0xfff7df,transparent:true,opacity:.185,depthWrite:false})
  for(let i=0;i<3;i++)curve(steam,[[0,0,0],[.009,.034,.013],[-.013,.069,.001],[0,.107,.018]],.0022,vapour)
  props.tea.animate=(s,t)=>{
    steam.visible=!s||s.beat<.4
    steam.children.forEach((line,i)=>{
      const k=(t*.63+i/3)%1
      line.position.set(.025*(i-1),.041+.062*k,.016*cos(i*4))
      line.scale.setScalar(sin(k*PI));line.rotation.y=t+i*3
    })
    props.tea.hands.forEach((h,i)=>h.position.set(i?.072:-.072,-.006,-.011))
  }

  const {node:book,hands:bookHands}=props.read
  const spine=group(book),halves=[]
  for(const side of [-1,1]){
    const half=group(spine),leaves=group(half)
    const x=.088*side
    box(leaves,x,0,.006,.178,.251,.013,green,.004)
    box(leaves,x,0,-.009,.17,.236,.018,paper,.003)
    for(const y of [-.106,.106])box(leaves,x,y,.014,.152,.003,.001,bronze,0)
    // Four-hole traditional thread binding stitches along the spine edge.
    for(const sy of [-.088,-.03,.03,.088]){
      box(leaves,side*.016,sy,.0135,.018,.003,.003,'#f2e5c6',0)
      box(leaves,side*.168,sy>0?.117:-.117,.006,.016,.016,.015,bronze,.002)
    }
    for(let i=0;i<6;i++){
      const column=group(leaves,side*(.024+i*.023),0,-.019)
      for(let k=0;k<9;k++)if((i+k)%5)box(column,0,.083-k*.02,0,.009,.012,.001,'#745d49',0)
    }
    if(side>0){
      box(leaves,.118,.036,.0145,.046,.118,.002,bronze,.001)
      box(leaves,.118,.036,.0158,.04,.112,.002,paper,.001)
      for(let i=0;i<4;i++)box(leaves,.118,.07-i*.021,.0174,.014,.013,.002,green,0)
      box(leaves,.111,-.064,.015,.026,.026,.003,'#ac4534',.001)
      box(leaves,.111,-.064,.017,.015,.015,.001,paper,0)
    }
    batch(leaves)
    half.add(bookHands[side>0?1:0])
    bookHands[side>0?1:0].position.set(side*.157,-.044,.023)
    halves.push(half)
  }
  cyl(spine,0,0,0,.016,.016,.239,green)
  const leaf=group(spine,0,0,-.021)
  box(leaf,.081,0,0,.159,.226,.002,'#fff3da',.001)
  for(let k=0;k<6;k++)box(leaf,.017+k*.024,0,-.0013,.005,.15-.008*k,.001,'#b5a48b',0)
  batch(leaf)
  props.read.animate=s=>{
    const open=s?.turn||0
    spine.position.z=-.009-(1-open)*.115
    const angle=T.MathUtils.lerp(1.451,.274,open)
    halves.forEach((h,i)=>h.rotation.y=i?-angle:angle)
    leaf.visible=open>.795&&s.beat>.001&&s.beat<.999
    leaf.rotation.y=-angle+.159+(PI+angle*2-.32)*(s?.beat||0)
  }
  const letter=group(props.letter.node)
  box(letter,0,0,0,.307,.177,.014,paper,.005)
  for(const sign of [-1,1]){
    rod(letter,[sign*.148,.085,.008],[0,-.007,.008],.003,'#b79766')
    rod(letter,[sign*.148,-.082,.008],[sign*.03,-.018,.008],.0022,'#d4be98')
  }
  mesh(letter,new T.TorusGeometry(.021,.005,8,24),'#ad402a',0,-.006,.011)
  cyl(letter,0,-.006,.011,.018,.018,.007,'#963220','',20).rotation.x=PI/2
  ball(letter,0,-.006,.016,.009,.009,.003,bronze)
  box(letter,.114,.055,.008,.038,.044,.002,'#f6ebd2',0)
  box(letter,.114,.055,.0095,.028,.034,.002,'#4b7f78',0)
  batch(letter)
  const sheet=group(letter,0,0,-.01)
  box(sheet,0,0,0,.265,.154,.004,'#fff6d8',.002)
  for(let i=0;i<8;i++){
    const h=.072+((i*3)%4)*.012
    box(sheet,.11-.031*i,.014-(.103-h)*.25,0,.0055,h,.006,'#6f5f49',0)
  }
  box(sheet,-.108,-.046,0,.016,.016,.005,'#b24532',0)
  batch(sheet)
  props.letter.animate=s=>{
    sheet.position.y=.126*(s?.beat||0)
    props.letter.hands[0].position.set(-.13,-.023,.005)
    props.letter.hands[1].position.set(.119,.043+sheet.position.y,-.007)
  }
  const tablet=group(props.work.node)
  box(tablet,0,0,0,.308,.208,.022,'#303e4f',.011)
  box(tablet,0,.003,-.0106,.292,.19,.002,bronze,.004)
  ball(tablet,.133,.081,.012,.011,.011,.003,bronze)
  ball(tablet,.133,.081,.014,.004,.004,.002,'#19232d')
  cyl(tablet,0,.109,0,.005,.005,.18,bronze).rotation.z=PI/2
  const glass=new T.MeshStandardMaterial({emissive:0x4aa8b8,emissiveIntensity:.25,color:0x1d3d4a,roughness:.12,metalness:.15})
  box(tablet,0,.003,-.0125,.281,.177,.003,glass,.002)
  box(tablet,0,.072,-.0146,.25,.015,.0016,'#7fe6c8',0)
  for(let i=0;i<3;i++){
    const bh=.025+i*.016
    box(tablet,-.088+i*.028,-.042+bh/2,-.0148,.018,bh,.0016,i===1?'#f0bd69':'#8edac3',0)
  }
  for(let i=0;i<4;i++)box(tablet,.058-.012*i,-.048+.031*i,-.0152,.11+.022*i,.014,.0018,paper,0)
  batch(tablet)
  let draft,study
  function drawStudy(state){
    const wish=state.wish||state.review
    const drawing=state.contact?.id==='work'&&wish?.topic==='paint'&&wish.began!==null
    if(!drawing){
      if(draft&&!state.leaving)draft.visible=false
      return
    }
    if(!draft){
      const paper=document.createElement('canvas')
      paper.width=384;paper.height=216
      const map=new T.CanvasTexture(paper)
      map.colorSpace=T.SRGBColorSpace
      draft=mesh(tablet,new T.PlaneGeometry(.278,.174),new T.MeshBasicMaterial({map,toneMapped:false}),0,.003,-.017)
      draft.rotation.y=PI
    }
    draft.visible=true
    if(study===wish)return
    study=wish
    const map=draft.material.map
    paintCourtyard(map.image,wish.motif,wish.level,wish.began??wish.observed,wish.card)
    map.needsUpdate=true
  }
  props.work.animate=s=>{
    glass.emissiveIntensity=.24+(s?.use||0)*.56+(s?.beat||0)*.41
    props.work.hands[0].position.set(-.144,-.053+.013*(s?.lift||0),0)
    props.work.hands[1].position.set(.136-.065*(s?.use||0),-.056+.034*(s?.lift||0)+.049*(s?.beat||0),-(.067-.025*(s?.beat||0))*(s?.use||0))
  }
  const pot=group(props.water.node)
  pot.scale.setScalar(.8)
  const potBody=new T.LatheGeometry([[0,-.08],[.085,-.08],[.106,-.04],[.108,.015],[.092,.062],[.084,.082],[.076,.082],[.074,.05],[0,-.06]].map(([x,y])=>new T.Vector2(x,y)),36)
  mesh(pot,potBody,celadon,0,0,0)
  cyl(pot,0,.087,0,.093,.093,.014,bronze)
  cyl(pot,0,.095,0,.078,.078,.005,'#304d54')
  ball(pot,.01,.098,0,.042,.015,.042,celadon)
  ball(pot,.01,.112,0,.01,.012,.01,bronze)
  curve(pot,[[.087,-.047,0],[.161,-.021,0],[.151,.078,0],[.086,.065,0]],.016,bronze)
  curve(pot,[[-.074,-.053,0],[-.153,-.014,0],[-.23,.095,0],[-.289,.118,0]],.019,celadon)
  rod(pot,[-.098,.04,0],[-.192,.042,0],.005,bronze)
  const rose=cyl(pot,-.295,.124,0,.028,.015,.024,bronze,'',18)
  rose.rotation.z=1.18
  cyl(pot,-.304,.128,0,.024,.024,.003,'#304d54','',18).rotation.z=1.18
  batch(pot)
  const tip=group(pot,-.29,.118,0)
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,8,6),paint('#8bd6e1','glaze'),26)
  drops.instanceMatrix.setUsage(T.DynamicDrawUsage)
  drops.frustumCulled=false;drops.visible=false;root.add(drops)
  const origin=new T.Vector3(),droplet=new T.Matrix4().makeScale(.006,.019,.006)
  props.water.animate=(s,t)=>{
    drops.visible=!!s&&s.beat>.55
    if(!s)return
    props.water.hands[0].position.set(-.058,-.034,-.027)
    props.water.hands[1].position.set(.114,.015,0)
    if(!drops.visible)return
    tip.getWorldPosition(origin)
    for(let i=0;i<drops.count;i++){
      const k=(t*2.58+i/drops.count)%1
      droplet.setPosition(origin.x+(3.331-origin.x)*k+sin(i*13.2)*.018,
        origin.y-(origin.y-.203)*(.2*k+.8*k*k),origin.z+(-3.82-origin.z)*k+sin(i*5.24)*.028)
      drops.setMatrixAt(i,droplet)
    }
    drops.instanceMatrix.needsUpdate=true
  }
  const carry=new T.Vector3(),q=new T.Quaternion(),r=new T.Euler()
  function update(state,actor){
    drawStudy(state)
    let active=null
    for(const [id,p] of Object.entries(props)){
      const {node,home,orientation}=p
      const s=state.contact?.id===id?state.contact:null
      if(!s){
        node.position.copy(home);node.quaternion.copy(orientation)
      }else{
        const k=s.lift,beat=s.beat,tea=id==='tea',water=id==='water'
        const h=tea?.595+.128*beat:water?.548:id==='letter'?.565:.558
        const z=tea?.235+.018*beat:water?.258:id==='read'?.218+.014*s.turn:.228
        carry.set(tea?-.033*beat:water?-.036:0,h,z).applyQuaternion(actor.quaternion).add(actor.position)
        carry.y+=.005*sin(state.elapsed*2.2)
        // Clear the shelf or saucer before rotating. Retrace this arc on return.
        node.position.lerpVectors(home,carry,k)
        node.position.y+=Math.sin(k*PI)*(id==='read'?.042:id==='work'?.052:.081)
        r.set(tea?-.48*beat:water?0:.315*s.use,0,water?.86*beat:0)
        q.setFromEuler(r).premultiply(actor.quaternion)
        node.quaternion.slerpQuaternions(orientation,q,k)
        active=p
      }
      p.animate(s,state.elapsed)
    }
    return active
  }
  return {update,props,root}
}
