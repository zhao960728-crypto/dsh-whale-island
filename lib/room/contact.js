import * as T from './three.js'

// One depth pass shared by the whole room. Avoid a second mesh traversal, use
// short view-space samples to ground furniture and keep far scenery untouched.
export function contactPass(renderer,camera){
  if(!renderer.capabilities.isWebGL2||!renderer.extensions.has('EXT_color_buffer_float'))return null
  const buffer=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,samples:Math.min(4,renderer.capabilities.maxSamples)})
  buffer.depthTexture=new T.DepthTexture(2,2)
  const size=new T.Vector2()
  const styles={natural:0,watercolor:1,inkwash:2}
  const styleNames=['natural','watercolor','inkwash']
  let currentStyle='natural'
  const shader=new T.ShaderMaterial({
    depthWrite:false,depthTest:false,
    uniforms:{image:{value:buffer.texture},depthMap:{value:buffer.depthTexture},pixels:{value:size},
      inverseP:{value:camera.projectionMatrixInverse},focal:{value:1},artMode:{value:0}},
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:/* glsl */`
      varying vec2 v;
      uniform sampler2D image;
      uniform sampler2D depthMap;
      uniform vec2 pixels;
      uniform mat4 inverseP;
      uniform float focal,artMode;
      vec3 point(vec2 t){
        float d=texture2D(depthMap,t).r;
        vec4 p=inverseP*vec4(2.*t-1.,2.*d-1.,1.);
        return p.xyz/p.w;
      }
      vec3 side(vec3 p,vec2 d){
        vec3 a=point(v+d)-p,b=p-point(v-d);
        return abs(a.z)<abs(b.z)?a:b;
      }
      float paperHash(vec2 p){
        p=fract(p*vec2(127.1,311.7));
        p+=dot(p,p+34.23);
        return fract(p.x*p.y);
      }
      float depthEdge(vec2 texel,float cz){
        float zL=point(v-vec2(texel.x,0.)).z;
        float zR=point(v+vec2(texel.x,0.)).z;
        float zD=point(v-vec2(0.,texel.y)).z;
        float zU=point(v+vec2(0.,texel.y)).z;
        float dz=max(abs(zR-zL),abs(zU-zD));
        return smoothstep(.045,.22,dz/max(.6,-cz));
      }
      void main(){
        vec4 pixel=texture2D(image,v);
        vec3 c=pixel.rgb;
        vec3 p=point(v);
        if(p.z>-18.&&pixel.a>.01){
          vec3 n=normalize(cross(side(p,vec2(1./pixels.x,0.)),side(p,vec2(0.,1./pixels.y))));
          float occ=0.;
          float rad=clamp(-p.z*.156,.115,.68);
          vec2 stepSize=vec2(pixels.y/pixels.x,1.)*min(focal*rad/(-p.z),.245);
          vec2 dir=vec2(1.,0.);
          for(int i=0;i<24;i++){
            dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
            float t=(float(i)+.4)/24.;
            vec3 d=point(v+stepSize*dir*t*t)-p;
            float l=max(.0004,length(d));
            occ+=max(0.,dot(d,n)/l-.064)*max(0.,1.-l/rad);
          }
          c*=1.-pixel.a*min(.66,occ*.142);
        }
        if(artMode>.5){
          vec2 texel=1./max(pixels,vec2(1.));
          float edge=p.z>-38.?depthEdge(texel*1.25,p.z):0.;
          vec2 px=v*pixels;
          float fiber=(paperHash(floor(px*.65))*.6+paperHash(floor(px*vec2(.35,1.25)))*.4)-.5;
          if(artMode<1.5){
            // Watercolor mode: soft pigment bleed, Xuan-paper grain, warm shadow lift & gentle ink contour.
            vec3 cWarm=texture2D(image,clamp(v+texel*vec2(1.35,-.65),.001,.999)).rgb;
            vec3 cCool=texture2D(image,clamp(v-texel*vec2(1.15,.85),.001,.999)).rgb;
            vec3 bleed=vec3(mix(c.r,cWarm.r,.26),c.g,mix(c.b,cCool.b,.26));
            float luma=dot(bleed,vec3(.2126,.7152,.0722));
            vec3 shadowLift=mix(bleed,bleed*1.08+vec3(.032,.024,.014),1.-smoothstep(0.,.48,luma));
            shadowLift*=1.+fiber*.052;
            c=mix(shadowLift,vec3(.19,.24,.25),edge*.34);
          }else{
            // Inkwash mode: Jiangnan slate-ink tonal wash + Xuan-paper warmth + preserved cinnabar reds.
            float luma=dot(c,vec3(.2126,.7152,.0722));
            float tone=smoothstep(.02,.96,pow(clamp(luma,0.,1.),.88));
            vec3 paper=vec3(.95,.91,.82)*(1.+fiber*.06);
            vec3 inkCol=vec3(.10,.15,.17);
            vec3 wash=mix(inkCol,paper,tone);
            float redSpot=smoothstep(.06,.24,c.r-max(c.g,c.b)*.88)*smoothstep(.05,.20,c.r);
            vec3 cinnabar=c*vec3(1.12,.92,.84);
            c=mix(wash,cinnabar,clamp(redSpot*.92,0.,1.));
            c=mix(c,vec3(.07,.10,.12),edge*.52);
          }
        }
        vec2 off=v-.5;
        c*=1.-dot(off,off)*.23;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),shader)
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  quad.frustumCulled=false
  // Cache a stationary camera's opaque room and its depth, then depth-test the
  // moving mascot, water and precipitation against it. A changed light or clock
  // sets shadowMap.needsUpdate and invalidates both. Never cache a moving eye.
  let still=null,valid=false,frames=0
  const vp=new T.Matrix4(),previous=new T.Matrix4()
  const copy=new T.Mesh(quad.geometry,new T.ShaderMaterial({
    uniforms:{rgb:{value:null},z:{value:null}},
    vertexShader:shader.vertexShader,
    fragmentShader:`
      varying vec2 v;
      uniform sampler2D rgb;
      uniform sampler2D z;
      void main(){
        gl_FragColor=texture2D(rgb,v);
        gl_FragDepth=texture2D(z,v).x;
      }`,
    depthTest:true,depthWrite:true,depthFunc:T.AlwaysDepth
  }))
  copy.frustumCulled=false
  function drawWorld(world,eye){
    eye.updateMatrixWorld()
    vp.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    const changed=!vp.equals(previous)||size.x!==buffer.width||size.y!==buffer.height
    previous.copy(vp)
    if(changed)frames=0
    if(changed||renderer.shadowMap.needsUpdate)valid=false
    buffer.setSize(size.x,size.y)
    // Refresh the sun map with *all* casters present. Once it is ready,
    // the next frame can cache the room without repeating that render.
    if(frames++<1||renderer.shadowMap.needsUpdate||size.x*size.y>2100000){
      renderer.setRenderTarget(buffer)
      renderer.render(world,eye)
      return
    }
    const background=world.background,auto=renderer.autoClear
    const visible=world.children.filter(c=>c.visible&&!c.isLight)
    try{
      if(!valid){
        if(!still){
          still=new T.WebGLRenderTarget(2,2,{type:T.HalfFloatType,samples:buffer.samples})
          still.depthTexture=new T.DepthTexture(2,2)
          copy.material.uniforms.rgb.value=still.texture
          copy.material.uniforms.z.value=still.depthTexture
        }
        still.setSize(size.x,size.y)
        for(const c of visible)c.visible=!c.userData.dynamic
        renderer.setRenderTarget(still)
        renderer.render(world,eye)
        valid=true
      }
      for(const c of visible)c.visible=!!c.userData.dynamic
      renderer.setRenderTarget(buffer)
      renderer.render(copy,ortho)
      world.background=null;renderer.autoClear=false
      renderer.render(world,eye)
    }finally{
      world.background=background;renderer.autoClear=auto
      for(const c of visible)c.visible=true
    }
  }
  const pass=(world,eye,slow)=>{
    if(slow&&buffer.samples){
      // Reallocate once without multisampling when the device falls behind.
      buffer.dispose()
      still?.dispose()
      buffer.samples=0
      still=null
      valid=false
    }
    renderer.getDrawingBufferSize(size)
    shader.uniforms.focal.value=camera.projectionMatrix.elements[5]*.5
    drawWorld(world,eye)
    renderer.setRenderTarget(null)
    renderer.render(quad,ortho)
  }
  pass.setStyle=mode=>{
    const key=Object.hasOwn(styles,mode)?mode:'natural'
    currentStyle=key
    shader.uniforms.artMode.value=styles[key]
  }
  pass.getStyle=()=>currentStyle
  pass.styles=styleNames
  pass.reset=()=>{
    valid=false
    frames=0
    previous.elements.fill(0)
  }
  return pass
}
