import * as T from './three.js'

// Rest skeleton of xiaoyu.glb, normalized Y=[0,1], ankle Z=0.
export const BONES=[
  ['Root',-1,[0,0,0]],
  ['Pelvis',0,[0,.225,.004]],
  ['Skirt',1,[0,.355,.008]],
  ['TailBase',1,[0,.307,-.095]],
  ['TailTip',3,[0,.287,-.155]],
  ['L_Thigh',1,[.056,.212,.004]],
  ['L_Calf',5,[.0645,.147,-.003]],
  ['L_Foot',6,[.065,.065,.0174]],
  ['R_Thigh',1,[-.056,.212,.004]],
  ['R_Calf',8,[-.0645,.147,-.003]],
  ['R_Foot',9,[-.065,.065,.0174]],
  ['Waist',1,[0,.3,.008]],
  ['Chest',11,[0,.385,.012]],
  ['Neck',12,[0,.493,.018]],
  ['Head',13,[0,.515,.018]],
  ['EarFin_L',14,[.209,.631,-.022]],
  ['EarFin_R',14,[-.209,.631,-.022]],
  ['Hair_L',14,[.145,.5,-.045]],
  ['Hair_R',14,[-.145,.5,-.045]],
  ['L_Clavicle',12,[.048,.444,.02]],
  ['L_Upperarm',19,[.075,.44,.025]],
  ['L_Forearm',20,[.1365,.404,.053]],
  ['L_Hand',21,[.1974,.3399,.122]],
  ['R_Clavicle',12,[-.048,.444,.02]],
  ['R_Upperarm',23,[-.075,.44,.025]],
  ['R_Forearm',24,[-.1365,.404,.053]],
  ['R_Hand',25,[-.1974,.3399,.122]],
]

export const PALM_OFFSET={
  L:new T.Vector3(.0383,-.0094,.0074),
  R:new T.Vector3(-.0383,-.0094,.0074),
}

function makeSkeletonNodes(){
  const list=[],bones={}
  for(const [name,parent,pos] of BONES){
    const b=new T.Bone()
    b.name=name
    if(parent<0){
      b.position.set(pos[0],pos[1],pos[2])
    }else{
      const p=BONES[parent][2]
      b.position.set(pos[0]-p[0],pos[1]-p[1],pos[2]-p[2])
      list[parent].add(b)
    }
    list.push(b)
    bones[name]=b
  }
  return {list,bones}
}

async function loadBinary(encoded){
  if(!encoded){
    // Source preview via a local web server. The standalone page embeds the GLB.
    const url=new URL('./xiaoyu.glb',import.meta.url)
    return new T.FileLoader().setResponseType('arraybuffer').loadAsync(url.href)
  }
  const data=encoded.slice(encoded.indexOf(',')+1)
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data).buffer
  const raw=atob(data)
  const bytes=new Uint8Array(raw.length)
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  return bytes.buffer
}

function readAccessor(gltf,bin,accIdx){
  const acc=gltf.accessors[accIdx]
  const bv=gltf.bufferViews[acc.bufferView]
  const off=(bv.byteOffset||0)+(acc.byteOffset||0)
  const ncomp={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[acc.type]
  const cnt=acc.count
  const Arr={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[acc.componentType]
  const bpe=Arr.BYTES_PER_ELEMENT
  const stride=bv.byteStride||bpe*ncomp
  if(stride===bpe*ncomp){
    return new Arr(bin.buffer,bin.byteOffset+off,cnt*ncomp)
  }
  const out=new Arr(cnt*ncomp),src=new Arr(bin.buffer,bin.byteOffset+off,Math.floor((bv.byteLength-(acc.byteOffset||0))/bpe))
  const step=stride/bpe
  for(let i=0;i<cnt;i++)for(let k=0;k<ncomp;k++)out[i*ncomp+k]=src[i*step+k]
  return out
}

function parseGlb(buffer){
  const view=new DataView(buffer)
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2)throw new Error('无效的三维模型格式')
  const jsonLen=view.getUint32(12,true)
  const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLen)))
  const binHeader=20+jsonLen
  const binLen=view.getUint32(binHeader,true)
  const bin=new Uint8Array(buffer,binHeader+8,binLen)
  const prim=gltf.meshes[0].primitives[0],attrs=prim.attributes
  const pos=readAccessor(gltf,bin,attrs.POSITION)
  const nrm=readAccessor(gltf,bin,attrs.NORMAL)
  const uv=readAccessor(gltf,bin,attrs.TEXCOORD_0)
  const joints=readAccessor(gltf,bin,attrs.JOINTS_0)
  const weights=readAccessor(gltf,bin,attrs.WEIGHTS_0)
  const indices=readAccessor(gltf,bin,prim.indices)
  const ibmRaw=readAccessor(gltf,bin,gltf.skins[0].inverseBindMatrices)
  const imgInfo=gltf.images[0],imgBv=gltf.bufferViews[imgInfo.bufferView]
  const imgBytes=bin.subarray(imgBv.byteOffset||0,(imgBv.byteOffset||0)+imgBv.byteLength)
  return {pos,nrm,uv,joints,weights,indices,ibmRaw,imgBytes,imgMime:imgInfo.mimeType||'image/webp'}
}

function makeFigureMaterial(texture,lid,calm){
  const mat=new T.MeshStandardMaterial({
    name:'XiaoyuVinyl',
    map:texture,
    color:0xffffff,
    emissive:0xffffff,
    emissiveIntensity:.025,
    roughness:.68,
    metalness:.01,
    envMapIntensity:.18,
    side:T.DoubleSide,
  })
  mat.customProgramCacheKey=()=>'whale-xiaoyu-glb-v2'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.lid=lid
    shader.uniforms.calm=calm
    shader.vertexShader='varying vec3 vRestPos,vLidNormal;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vRestPos=position;'
    ).replace('#include <skinnormal_vertex>',`
      #include <skinnormal_vertex>
      // The resting eyelid follows the face, not the protruding iris.
      vLidNormal=normalMatrix*mat3(skinMatrix)*vec3(position.x*3.7,(position.y-.623)*4.,1.);
    `)
    shader.fragmentShader='varying vec3 vRestPos,vLidNormal;\nuniform float lid,calm;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        // Linear sRGB porcelain skin tones matched to xiaoyu.glb forehead/cheek samples.
        vec3 upperSkin=vec3(.869,.584,.502);
        vec3 cheekSkin=vec3(.888,.455,.398);
        vec3 lashDark=vec3(.032,.018,.038);
        float covered=0.;

        // 1) Analytic upper-to-lower eyelid sweep & curved sleeping/blinking lashes (D3D11 safe: no negative-base pow).
        if(lid>.005&&vRestPos.z>.074){
          float ax=abs(vRestPos.x);
          float ex=(ax-.0735)/.053;
          float ex2=min(ex*ex,1.45);
          float ey=(vRestPos.y-.628)/.054;
          float socket=(1.-smoothstep(1.01,1.42,ex2+ey*ey))*smoothstep(.562,.581,vRestPos.y)*(1.-smoothstep(.680,.697,vRestPos.y));
          // Protect vivid blue foreground bangs while allowing dark indigo/black upper lashes to be covered cleanly.
          float inIrisZone=step(vRestPos.y,.642)*step(abs(ex),.70);
          float isBlueHair=(1.-inIrisZone)*smoothstep(.15,.26,diffuseColor.b)*smoothstep(.06,.14,diffuseColor.b-diffuseColor.r);
          float eyeMask=socket*(1.-isBlueHair);
          if(eyeMask>.002){
            float sweep=mix(.696,.569,smoothstep(0.,1.,lid));
            float aboveLid=smoothstep(sweep-.004,sweep+.004,vRestPos.y);
            float templeShade=1.-.12*smoothstep(.06,.128,ax)-.09*smoothstep(.63,.686,vRestPos.y);
            vec3 lidTone=mix(upperSkin,cheekSkin,1.-smoothstep(.580,.645,vRestPos.y))*templeShade;
            covered=aboveLid*eyeMask;
            vec3 eyeCol=mix(diffuseColor.rgb,lidTone,covered);
            float yLash=.598+.016*ex2;
            float lashHalfW=.0034+.0015*min(ex2,1.);
            float lashLine=(1.-smoothstep(lashHalfW-.0012,lashHalfW+.0018,abs(vRestPos.y-yLash)))*(1.-smoothstep(.64,.92,abs(ex)));
            float closedAmt=smoothstep(.36,.74,lid);
            eyeCol=mix(eyeCol,lashDark,lashLine*closedAmt*(1.-isBlueHair)*(1.-smoothstep(.672,.686,vRestPos.y))*.94);
            diffuseColor.rgb=eyeCol;
          }
        }

        // Soften the sculpted smile during quiet poses.
        if(calm>.005&&vRestPos.z>.120){
          float mx=vRestPos.x/.028;
          float mBox=(1.-smoothstep(.85,1.08,abs(mx)))*smoothstep(.536,.544,vRestPos.y)*(1.-smoothstep(.572,.580,vRestPos.y));
          float isCoral=smoothstep(.12,.28,diffuseColor.r-diffuseColor.b)*smoothstep(.12,.26,diffuseColor.r-diffuseColor.g);
          float mMask=mBox*isCoral;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.42,.35),.32*mMask*calm);
        }
      `)
      .replace('#include <opaque_fragment>',`
        #include <opaque_fragment>
        // Preserve the opaque colour. The contact pass reads this mask so
        // the relief of the open eyes cannot print through closed eyelids.
        gl_FragColor.a=1.-covered;
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(covered>.002)normal=normalize(mix(normal,normalize(vLidNormal),covered));
      `)
      .replace('#include <lights_fragment_end>',`
        #include <lights_fragment_end>
        // Soft-vinyl irradiance shoulder prevents 4x-7x multi-light rigs from bleaching baked milk-tea lace & blush.
        vec3 baseAlb=max(diffuseColor.rgb,vec3(.004));
        vec3 rawDiff=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse;
        vec3 lRatio=rawDiff/baseAlb;
        vec3 vinylRatio=(lRatio*1.05)/(vec3(.42)+.92*lRatio);
        vec3 balanced=baseAlb*vinylRatio;
        float luma=dot(balanced,vec3(.2126,.7152,.0722));
        reflectedLight.directDiffuse=max(vec3(0.),mix(vec3(luma),balanced,1.08));
        reflectedLight.indirectDiffuse=vec3(0.);
        // Crisp glossy highlights on Mary Jane shoes, sapphire brooch gem & eyes; soft matte-satin on skin/cloth.
        float eyeGloss=step(.58,vRestPos.y)*step(.11,vRestPos.z)*(1.-smoothstep(.02,.15,diffuseColor.r-diffuseColor.b))*(1.-covered);
        float gemGloss=step(abs(vRestPos.x),.022)*step(.405,vRestPos.y)*step(vRestPos.y,.452)*step(.070,vRestPos.z)*smoothstep(.02,.12,diffuseColor.b-diffuseColor.r);
        float glossMask=max(step(vRestPos.y,.058),max(eyeGloss,gemGloss));
        reflectedLight.directSpecular*=mix(.22,1.15,glossMask);
        reflectedLight.indirectSpecular*=mix(.22,1.15,glossMask);
      `)
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        totalEmissiveRadiance*=diffuseColor.rgb;
      `)
  }
  return mat
}

export async function loadCostume(encoded=window.roomAssets?.xiaoyuGlb){
  const {list,bones}=makeSkeletonNodes()
  const lid={value:0},calm={value:0}
  const glbBuf=await loadBinary(encoded)
  const {pos,nrm,uv,joints,weights,indices,ibmRaw,imgBytes,imgMime}=parseGlb(glbBuf)
  const blobUrl=URL.createObjectURL(new Blob([imgBytes],{type:imgMime}))
  let texture
  try{
    texture=await new T.TextureLoader().loadAsync(blobUrl)
  }finally{
    URL.revokeObjectURL(blobUrl)
  }
  texture.colorSpace=T.SRGBColorSpace
  texture.flipY=false
  texture.anisotropy=4
  texture.needsUpdate=true

  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.BufferAttribute(nrm,3))
  geo.setAttribute('uv',new T.BufferAttribute(uv,2))
  geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(joints,4))
  geo.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true))
  geo.setIndex(new T.BufferAttribute(indices,1))
  const fixedBox=new T.Box3(new T.Vector3(-.34,0,-.32),new T.Vector3(.34,1.005,.24))
  geo.boundingBox=fixedBox.clone()
  geo.boundingSphere=fixedBox.getBoundingSphere(new T.Sphere())

  const material=makeFigureMaterial(texture,lid,calm)
  const mesh=new T.SkinnedMesh(geo,material)
  mesh.name='XiaoyuModel'
  mesh.boundingBox=fixedBox.clone()
  mesh.boundingSphere=fixedBox.getBoundingSphere(new T.Sphere())
  mesh.frustumCulled=false
  mesh.castShadow=true
  mesh.receiveShadow=false

  const ibms=[]
  for(let i=0;i<BONES.length;i++){
    const m=new T.Matrix4().fromArray(ibmRaw,i*16)
    ibms.push(m)
  }
  mesh.bind(new T.Skeleton(list,ibms),new T.Matrix4())
  return {
    bones, rootBone:bones.Root, mesh, lid, calm,
    setLight(v){material.emissiveIntensity=Math.max(.02,Math.min(.10,(.54-v)*.24))},
  }
}
