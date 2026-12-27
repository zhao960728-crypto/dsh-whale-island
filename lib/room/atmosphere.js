import * as T from './three.js'
const clamp=T.MathUtils.clamp
const smooth=(x,a,b)=>T.MathUtils.smoothstep(x,a,b)
const _tmpColA=new T.Color(),_tmpColB=new T.Color(),_tmpColC=new T.Color()
const _warmTint=new T.Color(0xffdbb0),_coolTint=new T.Color(0xd4e6ff)
const _driftColors={
  spring:[new T.Color(0xf8cdd8),new T.Color(0xfff5f7)],
  summer:[new T.Color(0xcce4ba),new T.Color(0xf6efe0)],
  autumn:[new T.Color(0xe6be68),new T.Color(0xa6bd78)],
  winter:[new T.Color(0xf0e4e8),new T.Color(0xe8eef4)],
}
const _seasonPalettes={
  spring:{sun:new T.Color(0xfff1dc),hemi:new T.Color(0xe8f6ec),fog:new T.Color(0xe4f0e8)},
  summer:{sun:new T.Color(0xfff6e5),hemi:new T.Color(0xdff1ff),fog:new T.Color(0xdfecec)},
  autumn:{sun:new T.Color(0xffe0b8),hemi:new T.Color(0xf6e8d4),fog:new T.Color(0xf0e4d4)},
  winter:{sun:new T.Color(0xeaf2ff),hemi:new T.Color(0xd6e4f8),fog:new T.Color(0xdbe4ed)},
}
const tint=(a,b,k,out=_tmpColA)=>out.set(a).lerp(_tmpColB.set(b),k)

function precipitation(scene){
  const time={value:0},wind={value:new T.Vector2()},snow={value:0}
  function layer(flakes){
    const g=new T.BufferGeometry(),vertices=[],extra=[]
    for(let i=0;i<2300;i++){
      const x=(Math.random()-.5)*15.15,y=Math.random()*7,z=-7.93-Math.random()*6.91
      for(let n=0;n<(flakes?1:2);n++){vertices.push(x,y,z);extra.push(n,Math.random())}
    }
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    g.setAttribute('info',new T.Float32BufferAttribute(extra,2))
    const mat=new T.ShaderMaterial({uniforms:{time,wind,snow},transparent:true,depthWrite:false,
      vertexShader:`
        attribute vec2 info;
        uniform float time,snow;
        uniform vec2 wind;
        void main(){
          vec3 p=position;
          float speed=mix(7.7,1.05,snow)*(.88+.21*sin(p.x+p.z));
          float h=mod(p.y-time*speed,7.);
          p.y=h+info.x*.124;
          p.xz+=wind*(1.-p.y/7.)+snow*.15*vec2(sin(p.y+time+p.x),cos(p.y+p.x));
          vec4 v=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*v;
          gl_PointSize=clamp((10.+info.y*16.)/max(1.,-v.z),1.5,7.);
        }`,
      fragmentShader:flakes?
        'void main(){gl_FragColor=vec4(.94,.98,1.,.9*(1.-smoothstep(.16,.5,distance(gl_PointCoord,vec2(.5)))));}':
        'void main(){gl_FragColor=vec4(.72,.82,.88,.295);}'})
    const p=flakes?new T.Points(g,mat):new T.LineSegments(g,mat)
    p.userData.dynamic=true
    p.frustumCulled=false;p.visible=false;scene.add(p)
    return p
  }
  const rain=layer(false),flakes=layer(true)
  return {time,apply(data){
    snow.value=Number(data.type==='snow')
    flakes.visible=!!snow.value;rain.visible=['storm','rain'].includes(data.type)
    const dir=data.from*Math.PI/180,velocity=Math.min(1.7,data.wind*.046)
    wind.value.set(Math.sin(dir)*velocity,-Math.cos(dir)*velocity)
    rain.geometry.setDrawRange(0,2*Math.round(clamp(461+data.wet*510,540,2300)))
    return rain.visible||flakes.visible
  }}
}

// A reflected camera is only updated when the garden is visible and the
// viewpoint or light changes. Waves use its projected UVs between updates.
function waterMirror(renderer,scene,camera,pond){
  const rt=new T.WebGLRenderTarget(640,384)
  const mirror=new T.PerspectiveCamera(),v=new T.Vector3(),matrix=new T.Matrix4()
  const u={clock:{value:0},water:{value:rt.texture},mirror:{value:matrix},
    tint:{value:new T.Color()},rough:{value:0},rain:{value:0},night:{value:0},warm:{value:0},
    uRipples:{value:[new T.Vector4(0,0,-999,0),new T.Vector4(0,0,-999,0),new T.Vector4(0,0,-999,0),new T.Vector4(0,0,-999,0)]}}
  pond.userData.dynamic=true
  pond.material=new T.ShaderMaterial({uniforms:u,transparent:true,
    vertexShader:`
      uniform mat4 mirror;
      varying vec4 reflected;
      varying vec3 world;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;
        reflected=mirror*p;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec4 reflected;
      varying vec3 world;
      uniform sampler2D water;
      uniform vec3 tint;
      uniform float clock,rough,rain,night,warm;
      uniform vec4 uRipples[4];
      float hash21(vec2 p){
        p=fract(p*vec2(123.34,456.21));
        p+=dot(p,p+45.32);
        return fract(p.x*p.y);
      }
      vec3 rainLayer(vec2 xz,float scale,float speed){
        vec2 p=xz*scale;
        vec2 id=floor(p),gv=fract(p)-.5;
        vec3 acc=vec3(0.);
        for(int y=-1;y<=1;y++){
          for(int x=-1;x<=1;x++){
            vec2 o=vec2(float(x),float(y));
            vec2 cid=id+o;
            float h=hash21(cid);
            float t=fract(clock*speed+h);
            vec2 pos=o+(vec2(hash21(cid+17.1),hash21(cid+31.7))-.5)*.55-gv;
            float d=length(pos);
            float r=t*.52;
            float ring=exp(-abs(d-r)*26.)*smoothstep(0.,.1,t)*(1.-t)*(1.-smoothstep(0.,.54,d));
            float w=sin((d-r)*46.)*ring;
            vec2 dir=d>.0001?pos/d:vec2(0.);
            acc.xy+=dir*w;
            acc.z+=max(0.,ring);
          }
        }
        return acc;
      }
      float causticWave(vec2 uv,float t){
        vec2 p=uv*2.35;
        float a=sin(p.x*1.7+sin(p.y*1.3+t*.85)+t*.55);
        float b=cos(p.y*1.9+sin(p.x*1.5-t*.72)-t*.48);
        vec2 q=vec2(p.x*.866-p.y*.5,p.x*.5+p.y*.866)*1.45;
        float c=sin(q.x*1.6+cos(q.y*1.4+t*.65)-t*.42);
        float d=cos(q.y*1.8+cos(q.x*1.2-t*.78)+t*.51);
        float v1=1.-abs(a+b)*.5;
        float v2=1.-abs(c+d)*.5;
        return pow(clamp(v1*v2,0.,1.),3.2)*.75+pow(clamp(1.-abs(a-c)*.5,0.,1.),5.)*.42;
      }
      void main(){
        vec2 st=reflected.xy/reflected.w*.5+.5;
        float a=sin(24.*world.z+clock*1.55+sin(world.x*3.4))*sin(12.*world.x+clock*.6);
        float b=sin(4.2*world.x+clock*.35+sin(16.*world.z+clock*1.45));
        float c1=sin(34.*world.x+19.*world.z+clock*2.25+sin(world.z*7.5-clock*.8));
        float c2=cos(27.*world.x-31.*world.z-clock*1.95+cos(world.x*6.2+clock*.7));
        float breeze=(c1+c2)*.5;
        vec3 drops=vec3(0.);
        if(rain>.01){
          drops=rainLayer(world.xz,1.45,.88)+rainLayer(world.xz+vec2(4.7,2.3),2.35,1.18)*.7;
          drops*=rain;
        }
        vec2 uv=st+vec2(a*.0038+c1*.0012,b*.008+a*.0045+c2*.0012)*(1.+rough)+drops.xy*.018;
        float rippleGlow=0.;
        for(int i=0;i<4;i++){
          vec4 rp=uRipples[i];
          if(rp.w>.001){
            float age=clock-rp.z;
            if(age>=0.&&age<4.5){
              vec2 delta=world.xz-rp.xy;
              float dist=length(delta);
              float rad=age*1.15;
              float env=exp(-age*.95)*exp(-abs(dist-rad)*3.8)*smoothstep(0.,.08,age)*rp.w;
              float ring=sin((dist-rad)*22.)*env;
              vec2 rdir=dist>.0001?delta/dist:vec2(0.);
              uv+=rdir*ring*.014;
              rippleGlow+=max(0.,ring*.5+env*.45);
            }
          }
        }
        vec3 r=texture2D(water,clamp(uv,.002,.998)).rgb;
        float f=1.-normalize(cameraPosition-world).y;
        vec3 base=mix(tint,r,.32+.5*f)+tint*.18*max(a*b,0.)+tint*.075*max(breeze,0.)*(1.-night*.6);
        base+=vec3(.82,.94,.96)*min(rippleGlow,.85)*.22;
        // Subtle sunlit pond-bed caustics strongest near shallow banks, dimming in rain/cloud/night.
        float edgeZ=smoothstep(-10.2,-7.6,world.z)+smoothstep(-13.2,-15.,world.z);
        float edgeX=smoothstep(3.2,6.4,abs(world.x));
        float shallow=clamp(max(edgeZ,edgeX)*.85+.24,0.,1.);
        float sunVis=(1.-clamp(rough,0.,1.)*.74)*(1.-clamp(rain,0.,1.)*.9)*(1.-clamp(night,0.,1.)*.92);
        float caus=causticWave(world.xz+vec2(a,b)*.09,clock*.92)*shallow*sunVis;
        vec3 causCol=mix(vec3(.56,.88,.82),vec3(1.,.86,.60),clamp(warm*.75+.22,0.,1.));
        base+=causCol*caus*.24;
        // Warm lantern reflection shimmer along the gallery & moon-gate water edge.
        vec2 closeLight=(vec2(abs(world.x),world.z)-vec2(2.15,-8.4))*vec2(1.48,.53);
        vec2 farLight=(vec2(abs(world.x),world.z)-vec2(3.56,-9.4))*vec2(1.72,.67);
        float shimmer=.53+.24*a+.14*b+.09*sin(world.z*34.+clock*1.67+world.x*6.);
        float glow=(exp(-dot(closeLight,closeLight))+.85*exp(-dot(farLight,farLight)))*shimmer;
        base+=vec3(1.,.47,.21)*glow*(.08+.34*night+.14*warm);
        base+=vec3(.78,.88,.92)*drops.z*(.18+.1*(1.-night));
        float alpha=clamp(.56+.28*f+.06*rain,.56,.88);
        gl_FragColor=vec4(base,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`})
  const last=new T.Matrix4(),vp=new T.Matrix4()
  let dirty=true, rippleSlot=0, currentClock=0, lastRender=-Infinity
  return {
    set(l,rough,rain,night,warm){
      u.tint.value.copy(tint(0x112732,0x478276,l))
      u.rough.value=rough;u.rain.value=rain;u.night.value=night;u.warm.value=warm
      dirty=true
    },
    invalidate(){
      dirty=true
      lastRender=-Infinity
    },
    ripple(x,z,strength=1){
      u.uRipples.value[rippleSlot].set(Number(x)||0,Number(z)||0,currentClock,clamp(Number(strength)||0,0,2))
      rippleSlot=(rippleSlot+1)%4
    },
    draw(t,slow=false){
      currentClock=t
      u.clock.value=t
      if(camera.position.z> -1.8&&!dirty)return
      camera.updateMatrixWorld()
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      if(!dirty&&last.equals(vp))return
      if(!dirty&&t>=lastRender&&t-lastRender<(slow?.12:.05))return
      lastRender=t
      last.copy(vp);dirty=false
      mirror.position.copy(camera.position)
      mirror.position.y=2*pond.position.y-camera.position.y
      camera.getWorldDirection(v);v.y*=-1
      mirror.up.set(0,-1,0);mirror.lookAt(v.add(mirror.position))
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.updateMatrixWorld()
      matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
      const saved=renderer.getRenderTarget(),shadows=renderer.shadowMap.needsUpdate
      pond.visible=false;renderer.shadowMap.needsUpdate=false
      try{renderer.setRenderTarget(rt);renderer.render(scene,mirror)}
      finally{pond.visible=true;renderer.setRenderTarget(saved);renderer.shadowMap.needsUpdate=shadows}
    }
  }
}
export function atmosphere({renderer,scene,camera,objects,pet,sun,hemisphere,fill}){
  const fall=precipitation(scene),water=waterMirror(renderer,scene,camera,objects.yard.pond)
  const uniforms={top:{value:new T.Color()},low:{value:new T.Color()},direct:{value:new T.Vector3()},
    moonDir:{value:new T.Vector3(-.36,.42,-.83).normalize()},power:{value:1},
    clock:{value:0},cloud:{value:.3},day:{value:1},warm:{value:0},night:{value:0}}
  const sky=new T.Mesh(new T.SphereGeometry(80,32,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec3 dir;
      uniform vec3 top,low,direct,moonDir;
      uniform float power,clock,cloud,day,warm,night;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
      }
      float fbm(vec2 p){
        float v=0.,a=.5;
        for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.03+vec2(13.1,7.7);a*=.5;}
        return v;
      }
      void main(){
        vec3 d=normalize(dir);
        float l=max(dot(d,direct),0.);
        vec3 c=mix(low,top,smoothstep(-.02,.56,d.y));
        c+=warm*vec3(1.,.48,.19)*exp(-max(d.y,0.)*6.5)*.45;
        if(d.y>.005){
          vec2 cp=d.xz/(d.y+.18)*1.35+vec2(clock*.007,clock*.003);
          float n=fbm(cp);
          float cov=smoothstep(.74-cloud*.46,.95-cloud*.24,n)*smoothstep(.005,.16,d.y);
          vec3 dayCloud=mix(vec3(.78,.86,.9),vec3(.99,.99,.97),smoothstep(.2,.85,n));
          vec3 sunsetCloud=mix(vec3(.72,.44,.42),vec3(1.,.74,.44),pow(l,1.8)*.75+.25);
          vec3 nightCloud=vec3(.14,.2,.33);
          vec3 cloudCol=mix(nightCloud,mix(dayCloud,sunsetCloud,warm),day);
          c=mix(c,cloudCol,cov*(.35+.55*day+.25*warm));
        }
        if(night>.01&&d.y>.02){
          vec3 ad=abs(d);
          vec2 sc=ad.y>=ad.x&&ad.y>=ad.z?d.xz/ad.y:ad.x>=ad.z?d.yz/ad.x:d.xy/ad.z;
          vec2 sg=sc*95.,sid=floor(sg),sf=fract(sg)-.5;
          float sh=hash(sid);
          if(sh>.968){
            float tw=.65+.35*sin(clock*2.1+sh*90.);
            float star=(1.-smoothstep(0.,.26,length(sf)))*tw*smoothstep(.02,.24,d.y);
            c+=vec3(.88,.93,1.)*star*night*(1.-cloud*.85)*1.25;
          }
          float m=dot(d,moonDir);
          float moonMask=smoothstep(.9983,.999,m)*(1.-cloud*.65);
          float halo=pow(max(m,0.),38.)*(1.-cloud*.55);
          c+=vec3(.96,.95,.88)*moonMask*night*2.1+vec3(.38,.5,.75)*halo*night*.55;
        }
        c+=power*vec3(1.,.72,.4)*(.58*pow(l,26.)+3.8*pow(l,1100.));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`}))
  scene.add(sky)
  scene.fog=new T.FogExp2(0xe7eee7,.019)
  // 1) Procedural window raindrop glass planes on south-facing lattice windows (rain/storm only).
  const glassU={clock:{value:0},intensity:{value:0},night:{value:0}}
  const glassMat=new T.ShaderMaterial({uniforms:glassU,transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 vUv;
      uniform float clock,intensity,night;
      float hash21(vec2 p){
        p=fract(p*vec2(123.34,456.21));
        p+=dot(p,p+45.32);
        return fract(p.x*p.y);
      }
      vec2 dropGrid(vec2 uv,float scale,float speed){
        vec2 st=uv*vec2(scale,scale*.45);
        st.y+=clock*speed;
        vec2 id=floor(st);
        vec2 gv=fract(st)-.5;
        float h=hash21(id);
        float t=clock*speed*.7+h*6.283;
        float x=(h-.5)*.48+.12*sin(t);
        float y=-sin(t+sin(t)*.5)*.34;
        vec2 pos=gv-vec2(x,y);
        float d=length(pos*vec2(1.,.72));
        float drop=smoothstep(.16,.03,d);
        float trail=smoothstep(.08,.01,abs(gv.x-x))*smoothstep(-.05,.38,gv.y-y)*(1.-smoothstep(.35,.5,gv.y));
        return vec2(drop,trail*.55);
      }
      void main(){
        vec2 d1=dropGrid(vUv,16.,.52);
        vec2 d2=dropGrid(vUv+vec2(.37,.19),26.,.78);
        float drop=clamp(d1.x+d2.x*.75,0.,1.);
        float trail=clamp(d1.y+d2.y*.65,0.,1.);
        float mist=.04+.06*intensity;
        vec3 col=mix(vec3(.72,.84,.90),vec3(.32,.42,.54),night);
        col+=vec3(.88,.95,1.)*(drop*.55+trail*.22);
        float alpha=clamp((mist+drop*.38+trail*.14)*intensity,0.,.62);
        gl_FragColor=vec4(col,alpha);
      }`})
  const rainGlass=new T.Group()
  rainGlass.userData.dynamic=true
  rainGlass.visible=false
  const paneGeo=new T.PlaneGeometry(2.78,2.28)
  for(const side of [-1,1]){
    const pane=new T.Mesh(paneGeo,glassMat)
    pane.position.set(side*3.568,1.987,-4.962)
    rainGlass.add(pane)
  }
  scene.add(rainGlass)

  // 2) Single-draw-call summer-night lotus pond fireflies (18 particles).
  const fireflyCount=18
  const ffGeo=new T.BufferGeometry(),ffPos=[],ffSeed=[]
  for(let i=0;i<fireflyCount;i++){
    const u=(i+.5)/fireflyCount
    const fx=-5.2+u*10.4+Math.sin(i*2.7)*.55
    const fy=-.04+.78*((i*7%11)/10)
    const fz=-8.35-5.6*((i*5%13)/12)
    ffPos.push(fx,fy,fz)
    ffSeed.push(i*1.73,0.55+(i%5)*.22,0.45+(i%4)*.18)
  }
  ffGeo.setAttribute('position',new T.Float32BufferAttribute(ffPos,3))
  ffGeo.setAttribute('aSeed',new T.Float32BufferAttribute(ffSeed,3))
  const ffU={clock:{value:0},opacity:{value:0}}
  const fireflies=new T.Points(ffGeo,new T.ShaderMaterial({uniforms:ffU,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 aSeed;
      uniform float clock;
      varying float vGlow;
      void main(){
        vec3 p=position;
        p.x+=sin(clock*aSeed.z*.75+aSeed.x)*.42;
        p.y+=sin(clock*aSeed.z*1.1+aSeed.x*1.7)*.18;
        p.z+=cos(clock*aSeed.z*.65+aSeed.x*1.3)*.38;
        vGlow=pow(.5+.5*sin(clock*aSeed.y*1.6+aSeed.x*3.1),2.6);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(32./max(1.,-mv.z),2.5,11.)*(.65+.45*vGlow);
      }`,
    fragmentShader:`
      uniform float opacity;
      varying float vGlow;
      void main(){
        float d=length(gl_PointCoord-vec2(.5));
        float glow=exp(-d*d*18.)*(1.-smoothstep(.35,.5,d));
        gl_FragColor=vec4(1.,.88,.45,glow*vGlow*opacity);
      }`}))
  fireflies.userData.dynamic=true
  fireflies.frustumCulled=false
  fireflies.visible=false
  scene.add(fireflies)

  // 3) Soft dawn/dusk light shafts slanting through moon gate & lattice windows.
  const shaftU={clock:{value:0},intensity:{value:0},tint:{value:new T.Color(0xffca84)}}
  const shaftMat=new T.ShaderMaterial({uniforms:shaftU,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`
      varying vec2 vUv;
      uniform float clock,intensity;
      uniform vec3 tint;
      void main(){
        float along=smoothstep(0.,.14,vUv.y)*pow(1.-vUv.y,1.65);
        float across=exp(-pow((vUv.x-.5)*2.35,2.));
        float mote=.88+.12*sin(vUv.y*14.-clock*.55+vUv.x*8.);
        float alpha=along*across*mote*intensity*.14;
        gl_FragColor=vec4(tint,alpha);
      }`})
  const lightShafts=new T.Group()
  lightShafts.userData.dynamic=true
  lightShafts.visible=false
  for(const [sx,sy,sw,sh] of [[0,1.42,2.35,3.4],[-3.568,1.55,1.85,3.1],[3.568,1.55,1.85,3.1]]){
    const cone=new T.Mesh(new T.PlaneGeometry(sw,sh),shaftMat)
    cone.position.set(sx,sy,-3.65)
    cone.rotation.x=-.92
    lightShafts.add(cone)
  }
  scene.add(lightShafts)

  // 4) Single-draw-call curling tea steam above the tea table (12 particles).
  const steamCount=12
  const steamGeo=new T.BufferGeometry(),steamPos=[],steamSeed=[]
  for(let i=0;i<steamCount;i++){
    const a=i*2.1
    steamPos.push(-0.03+Math.cos(a)*.085,0.74,0.35+Math.sin(a)*.07)
    steamSeed.push(i/steamCount,.14+(i%4)*.025,a)
  }
  steamGeo.setAttribute('position',new T.Float32BufferAttribute(steamPos,3))
  steamGeo.setAttribute('aSeed',new T.Float32BufferAttribute(steamSeed,3))
  const steamU={clock:{value:0},boost:{value:0}}
  const teaSteam=new T.Points(steamGeo,new T.ShaderMaterial({uniforms:steamU,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 aSeed;
      uniform float clock;
      varying float vAlpha;
      void main(){
        float life=fract(clock*aSeed.y+aSeed.x);
        vec3 p=position;
        p.y+=life*.42;
        float swirl=life*5.+aSeed.z;
        p.x+=cos(swirl)*(.012+.032*life);
        p.z+=sin(swirl)*(.012+.032*life);
        vAlpha=sin(life*3.14159265)*(1.-life*.42);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((14.+16.*life)/max(1.,-mv.z),2.,12.);
      }`,
    fragmentShader:`
      uniform float boost;
      varying float vAlpha;
      void main(){
        float d=length(gl_PointCoord-vec2(.5));
        float puff=exp(-d*d*11.)*(1.-smoothstep(.34,.5,d));
        gl_FragColor=vec4(.96,.98,.99,puff*vAlpha*(.11+.21*boost));
      }`}))
  teaSteam.userData.dynamic=true
  teaSteam.frustumCulled=false
  scene.add(teaSteam)

  // 5) Single-draw-call seasonal falling petals / leaves over courtyard pond & eaves (22 particles).
  const driftCount=22
  const driftGeo=new T.BufferGeometry(),driftPos=[],driftSeed=[]
  for(let i=0;i<driftCount;i++){
    const u=(i+.5)/driftCount
    driftPos.push(-5.2+u*10.4+Math.sin(i*3.1)*.4,3.6,-5.4-8.4*((i*7%13)/12))
    driftSeed.push((i*19%23)/23,.055+(i%5)*.012,.22+(i%4)*.08)
  }
  driftGeo.setAttribute('position',new T.Float32BufferAttribute(driftPos,3))
  driftGeo.setAttribute('aSeed',new T.Float32BufferAttribute(driftSeed,3))
  const driftU={clock:{value:0},opacity:{value:0},kind:{value:0},
    colA:{value:new T.Color(0xf8cdd8)},colB:{value:new T.Color(0xfff5f7)},wind:{value:new T.Vector2(.14,-.04)}}
  const seasonalDrift=new T.Points(driftGeo,new T.ShaderMaterial({uniforms:driftU,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 aSeed;
      uniform float clock,kind;
      uniform vec2 wind;
      varying float vAlpha,vMix,vRot,vKind;
      void main(){
        float drop=fract(clock*aSeed.y+aSeed.x);
        vec3 p=position;
        p.y=mix(3.6,-.12,drop);
        float swirl=clock*(1.1+aSeed.z*2.1)+aSeed.x*12.566;
        p.xz+=wind*(drop*2.8)+vec2(cos(swirl),sin(swirl*.85))*(.14+aSeed.z*.8)+vec2(sin(clock*1.05+aSeed.x*18.),cos(clock*.92+aSeed.x*15.))*aSeed.z;
        vMix=fract(aSeed.x*7.13);
        vRot=clock*(1.2+fract(aSeed.x*5.7)*1.6)+aSeed.x*6.2831;
        vKind=kind;
        vAlpha=smoothstep(0.,.12,drop)*(1.-smoothstep(.82,1.,drop));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(28./max(1.,-mv.z),3.,12.);
      }`,
    fragmentShader:`
      uniform float opacity;
      uniform vec3 colA,colB;
      varying float vAlpha,vMix,vRot,vKind;
      void main(){
        vec2 uv=gl_PointCoord-vec2(.5);
        float cs=cos(vRot),sn=sin(vRot);
        vec2 q=vec2(uv.x*cs-uv.y*sn,uv.x*sn+uv.y*cs);
        // Spring/winter cupped petal with gentle arc & apical notch.
        vec2 qp=q;
        qp.y+=qp.x*qp.x*.95;
        float tipW=mix(.36,.18,smoothstep(-.34,.36,qp.y));
        float notch=smoothstep(.16,.40,qp.y)*exp(-qp.x*qp.x*44.)*.08;
        float pd=length(vec2(qp.x/max(tipW,.08),(qp.y+notch)/.37));
        float petal=1.-smoothstep(.76,1.,pd);
        // Autumn/summer slender curved bamboo leaf with tapered tips.
        vec2 ql=q;
        ql.y+=ql.x*ql.x*.65;
        float lw=.135*(1.-smoothstep(.04,.41,abs(ql.x)));
        float ld=length(vec2(ql.x/.41,ql.y/max(lw,.018)));
        float leaf=1.-smoothstep(.74,1.,ld);
        float kLeaf=smoothstep(.2,.8,vKind);
        float shape=mix(petal,leaf,kLeaf);
        float trans=mix(1.-smoothstep(0.,.78,pd)*.28,exp(-abs(ql.y)*16.)*.24+.78,kLeaf);
        vec3 col=mix(colA,colB,vMix)*(.88+.2*trans);
        gl_FragColor=vec4(col,shape*vAlpha*opacity);
      }`}))
  seasonalDrift.userData.dynamic=true
  seasonalDrift.frustumCulled=false
  seasonalDrift.visible=false
  scene.add(seasonalDrift)

  let wet=false, status, seasonState=null, lastSky=null
  function setTeaSteam(boost=0){
    steamU.boost.value=clamp(Number(boost)||0,0,1)
  }
  function setSeason(almanac){
    if(!almanac){
      seasonState=null
    }else{
      const warmth=clamp(Number(almanac.warmth)||0,-1,1)
      const season=Object.hasOwn(_seasonPalettes,almanac.season)?almanac.season:null
      seasonState={season,warmth}
    }
    if(lastSky)apply(lastSky)
  }
  function apply(skyArg){
    lastSky=skyArg
    const {time:t, pos, data}=skyArg
    objects.setTime(t)
    const {altitude:h,direction}=pos
    const cloud=data.cloud,fog=data.type==='mist',storm=data.type==='storm'
    const day=smooth(h,-6,9),warm=smooth(h,-6,1)*(1-smooth(h,2,24))*(1-cloud*.67)
    const daylight=day*(1-.36*cloud-(storm?.17:0))
    const direct=smooth(h,-.65,6)*(1-.948*cloud**1.6)*(fog?.18:1)
    const lamps=.33+2.42*(1-daylight)+.35*warm
    const night=h< -5
    const nightLevel=1-smooth(h,-7,1)
    const rainLevel=data.type==='storm'?1:data.type==='rain'?.72:0
    uniforms.direct.value.fromArray(direction)
    uniforms.power.value=direct
    uniforms.cloud.value=cloud
    uniforms.day.value=day
    uniforms.warm.value=warm
    uniforms.night.value=nightLevel
    uniforms.top.value.copy(tint(0x0b142c,0x659aca,day)).lerp(_tmpColC.set(0xadbcc2),cloud*day*.87)
    uniforms.low.value.copy(tint(0x1b2d4c,0xd7e6e9,daylight)).lerp(_tmpColC.set(pos.morning?0xffcca4:0xffab72),warm)
    scene.fog.density=(fog?.058:storm?.036:data.wet?.028:.016)+.005*cloud
    sun.position.fromArray(direction).multiplyScalar(22).add(sun.target.position)
    sun.color.copy(tint(0xffeed7,pos.morning?0xffb77d:0xff994f,warm))
    sun.intensity=direct*(3.38+1.3*smooth(h,5,41))
    sun.shadow.radius=1.85+3*cloud
    hemisphere.color.copy(tint(0x83a4f0,0xe5f1ff,day)).lerp(_tmpColC.set(0xffd9b9),warm*.59)
    hemisphere.groundColor.copy(tint(0x74768c,0xf0ceae,day))
    hemisphere.intensity=.48+1.28*daylight
    fill.color.copy(tint(0x9fc0f6,0xffefdf,daylight))
    fill.intensity=.19+.56*daylight
    if(seasonState){
      const {season,warmth}=seasonState
      const weight=.35+.65*day
      if(season){
        const pal=_seasonPalettes[season]
        const sk=.11*weight
        sun.color.lerp(pal.sun,sk)
        hemisphere.color.lerp(pal.hemi,sk)
        uniforms.low.value.lerp(pal.fog,sk*.9)
      }
      if(warmth){
        const wk=Math.abs(warmth)*.08*weight
        const wCol=warmth>0?_warmTint:_coolTint
        sun.color.lerp(wCol,wk)
        hemisphere.color.lerp(wCol,wk*.8)
        uniforms.low.value.lerp(wCol,wk*.75)
      }
    }
    scene.fog.color.copy(uniforms.low.value)
    objects.lights.forEach(l=>l.intensity=l.userData.power*lamps)
    objects.bulb.emissiveIntensity=.48+.62*lamps
    objects.yard.windowLight.emissiveIntensity=(1-day)*.94
    objects.yard.red.emissiveIntensity=.38+.52*lamps
    objects.yard.bud.emissiveIntensity=.54+.66*lamps
    pet.setLight(.326+.338*daylight)
    wet=fall.apply(data)
    water.set(daylight,cloud,rainLevel,nightLevel,warm)
    glassU.intensity.value=rainLevel
    glassU.night.value=nightLevel
    rainGlass.visible=rainLevel>.05
    const noPrecip=!['rain','storm','snow'].includes(data.type)
    const warmSeason=!seasonState||(seasonState.season?seasonState.season!=='winter':seasonState.warmth>-0.2)
    const fireflyAmt=nightLevel>.45&&noPrecip&&warmSeason?smooth(nightLevel,.45,.75):0
    ffU.opacity.value=fireflyAmt
    fireflies.visible=fireflyAmt>.01
    const shaftAmt=warm>.15&&noPrecip&&cloud<.72?smooth(warm,.15,.45)*(1-cloud*.55)*(fog?.65:1):0
    shaftU.intensity.value=shaftAmt
    shaftU.tint.value.copy(tint(0xffaa68,0xffd696,pos.morning?.65:.25))
    lightShafts.visible=shaftAmt>.005
    const clearSky=noPrecip&&!fog
    const driftAmt=day>.25&&clearSky?smooth(day,.25,.6)*(1-cloud*.35):0
    driftU.opacity.value=driftAmt*.68
    seasonalDrift.visible=driftAmt>.01
    if(seasonalDrift.visible){
      const sName=seasonState?.season||'spring'
      const pair=_driftColors[sName]||_driftColors.spring
      driftU.kind.value=sName==='autumn'||sName==='summer'?1:0
      driftU.colA.value.copy(pair[0])
      driftU.colB.value.copy(pair[1])
      const wDir=data.from*Math.PI/180,wVel=Math.min(.38,data.wind*.014)
      driftU.wind.value.set(Math.sin(wDir)*wVel,-Math.cos(wDir)*wVel)
    }
    const localDate=new Date(t+8*3600000)
    status={
      night,
      weather:data.type,
      hour:localDate.getUTCHours()+localDate.getUTCMinutes()/60,
      dawn:pos.morning&&h>=-6&&h<=10,
      dusk:!pos.morning&&h>=-6&&h<=10
    }
    renderer.shadowMap.needsUpdate=true
  }
  function draw(t,slow=false){
    uniforms.clock.value=t
    if(wet)fall.time.value=t
    if(rainGlass.visible)glassU.clock.value=t
    if(fireflies.visible)ffU.clock.value=t
    if(lightShafts.visible)shaftU.clock.value=t
    if(teaSteam.visible)steamU.clock.value=t
    if(seasonalDrift.visible)driftU.clock.value=t
    water.draw(t,slow)
  }
  return {apply, draw, setSeason, setTeaSteam, ripple:water.ripple, invalidate:water.invalidate, get wet(){return wet}, get status(){return status}}
}
