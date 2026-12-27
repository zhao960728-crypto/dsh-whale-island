// A small ink study, drawn locally. The two entrances use the same observation
// for the paper, tablet and desk. No image data or paths go into the archive.
const inks={
  pond:['池云','#a8d4d3','#fff5de','#5f9d9a','#254f55','#fffbee'],
  rain:['听雨','#718ea0','#e1e6df','#699594','#264150','#ebede7'],
  mist:['烟岚','#bdccca','#fbf4e5','#a8c5bb','#506f70','#fff9eb'],
  snow:['初雪','#9eb4c6','#fcfaf6','#92b6c3','#364e68','#ffffff'],
  sunrise:['朝晖','#afbfc1','#ffe3ad','#81b3b0','#405965','#fff7cf'],
  sunset:['落照','#bc969a','#ffdbab','#8c9294','#5e4553','#ee723e'],
  lamp:['夜泊','#1d3051','#67979e','#204660','#162841','#ffcc7c'],
  sprout:['新芽','#c1d9b3','#fff4d8','#8db8ab','#345e55','#fffced'],
  bud:['含苞','#b8d3cd','#fff1d9','#87ac99','#2e5051','#fffcf4'],
  flower:['山茶','#efd1bf','#fff4d8','#82aea9','#365358','#fff9ee']
}
export function paintCourtyard(canvas,motif,level,observed=0,card=null,almanac=null){
  const c=canvas.getContext('2d')
  const modern=card&&card.style!=='legacy'
  if(card){level=card.level;observed=card.seed}
  const [title,sky,haze,water,ink,light]=inks[motif]||inks.pond
  const dark=motif==='lamp',snow=motif==='snow',rain=motif==='rain'
  const sun=motif==='sunrise'||motif==='sunset'
  let seed=observed>>>0
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  c.save()
  c.scale(canvas.width/768,canvas.height/432)
  c.lineCap=c.lineJoin='round'
  const rgba=(hex,a)=>{
    const n=parseInt(hex.slice(1),16)
    return `rgba(${n>>16},${(n>>8)&255},${n&255},${a})`
  }
  function wash(top,bottom,a,b){
    const g=c.createLinearGradient(0,top,0,bottom)
    g.addColorStop(0,a);g.addColorStop(1,b)
    return g
  }
  function path(d,color,opacity=1,width=0){
    const p=new Path2D(d)
    c.globalAlpha=opacity
    if(width){c.lineWidth=width;c.strokeStyle=color;c.stroke(p)}
    else{c.fillStyle=color;c.fill(p)}
  }
  function oval(x,y,w,h,color,opacity=1,angle=0){
    c.globalAlpha=opacity;c.beginPath();c.ellipse(x,y,w,h,angle,0,Math.PI*2)
    c.fillStyle=color;c.fill()
  }
  function rect(x,y,w,h,color,opacity=1){
    c.globalAlpha=opacity;c.fillStyle=color;c.fillRect(x,y,w,h)
  }
  rect(0,0,768,270,wash(0,218,sky,haze))
  rect(0,252,768,180,wash(252,449,haze,water))
  const glow=259+rand()*92
  if(sun||dark){
    oval(glow,dark?98:137,36,36,dark?'#fff7df':light,.93)
    if(dark)oval(glow+12,87,33,33,sky,.95)
  }
  for(let i=0;i<32;i++){
    const x=rand()*768,y=62+rand()*118
    oval(x,y,14+rand()*94,1+rand()*5,haze,.06+rand()*.22)
  }
  // The far bank loses its edges in the mist, accented with hemp-fiber cun strokes & waist cloud bands.
  for(let j=0;j<3;j++){
    const pts=[]
    let d='M-5 248'
    const phase=rand()*2
    for(let x=-5;x<783;x+=8){
      const h=(32-4*j)*Math.sin(x*.015+phase+j*2)+12*Math.cos(x*.037+j)+4*rand()
      const y=147+33*j+h+36*Math.sin(x*.005)
      pts.push([x,y])
      d+=' L'+x+' '+y
    }
    path(d+' L783 255 Z',wash(134,263,ink,haze),(motif==='mist'?.08:.19)+j*.13)
    path(pts.map(([x,y],i)=>(i?' L':'M')+x+' '+y).join(''),ink,(motif==='mist'?.055:.10)+j*.04,.85+j*.15)
    c.save()
    c.strokeStyle=ink
    c.lineWidth=.7+j*.18
    for(let i=2;i<pts.length-2;i+=2){
      const [px,py]=pts[i]
      if(py>224)continue
      const len=(22+rand()*26)*(1-j*.12),drift=(rand()-.35)*14
      c.globalAlpha=(motif==='mist'?.03:.055)+j*.025
      c.beginPath();c.moveTo(px,py+2)
      c.quadraticCurveTo(px+drift*.6,py+len*.55,px+drift,Math.min(238,py+len))
      c.stroke()
    }
    c.restore()
    if(j<2){
      const ym=178+j*22,cloudAlpha=motif==='mist'?.36:.22
      rect(0,ym,768,26,wash(ym,ym+26,rgba(haze,0),rgba(haze,cloudAlpha)),1)
      rect(0,ym+26,768,22,wash(ym+26,ym+48,rgba(haze,cloudAlpha),rgba(haze,0)),1)
    }
  }
  for(let i=0;i<56;i++){
    const y=188+rand()*62
    oval(rand()*778,y,24+rand()*112,1.2+rand()*4.5,i%3?haze:light,(y<220?.08:.14)+rand()*.24)
  }
  if(motif==='pond'){
    for(const [x,y,w] of [[145,145,62],[247,121,50],[336,136,31]]){
      for(const k of [-1,0,1]){
        oval(x+w*k*.6,y+Math.abs(k)*9,w*.6,k?8:16,light,.51)
        oval(x+w*k*.6,486-y-Math.abs(k)*6,w*.56,k?6:10,light,.33)
      }
    }
  }
  for(let i=0;i<160;i++){
    const y=254+rand()*184
    oval(rand()*768,y,4+rand()*36,.45+rand(),i%5?sky:haze,.12+rand()*.42)
  }
  c.save()
  for(let i=0;i<46;i++){
    const y=264+rand()*158,t=(y-252)/180
    const x=rand()*730,w=20+t*56+rand()*28,dip=1.2+t*2.4
    c.globalAlpha=.09+rand()*.13
    c.strokeStyle=i%4===0?ink:(i%2?light:haze)
    c.lineWidth=.75+t*.65
    c.beginPath();c.moveTo(x,y)
    c.quadraticCurveTo(x+w*.5,y+dip*(i%2?1:-1),x+w,y+(rand()-.5)*1.5)
    c.stroke()
  }
  c.restore()
  if(sun||dark){
    for(let i=0;i<42;i++)oval(glow+(rand()-.5)*59,264+i*2.95,3+rand()*27,.9+rand()*1.4,light,.28+rand()*.48)
  }
  // Reflections first, then the arched bridge and the curved tile roofs.
  path('M405 259 Q551 292 774 261 L777 337 Q582 313 520 302 Z',ink,.19)
  path('M108 258 Q257 366 400 261 Q252 393 108 258',ink,.12)
  path('M-4 254 Q112 247 168 234 Q260 189 347 234 Q406 258 525 244 L526 267 L319 267 C300 215 217 215 193 267 L-4 267Z',ink,.85)
  path('M123 239 Q166 231 193 216 Q255 190 321 216 Q372 240 424 242',ink,.81,3)
  for(let i=-4;i<=4;i++){
    const x=256+i*27,y=202+i*i*2.15
    path('M'+x+' '+(y-3)+' v14',ink,.85,3)
  }
  path('M368 264 Q411 241 529 249 Q628 220 773 233 V275 Q581 261 368 268',ink,.92)
  for(let i=0;i<38;i++){
    const x=415+rand()*359
    oval(x,234+rand()*17,6+rand()*20,6+rand()*28,ink,.22+rand()*.57)
  }
  function house(x,y,s){
    c.save();c.translate(x,y);c.scale(s,s)
    rect(-57,-53,114,55,dark?sky:'#fffae8',.94)
    rect(-57,-53,23,54,ink,.24)
    for(const u of [-40,-14,12,38]){
      rect(u-7,-41,14,26,ink)
      rect(u-5,-39,10,19,dark?light:water)
      rect(u-1,-39,2,20,ink)
      rect(u-6,-29,12,1.8,ink)
    }
    path('M-82 -66 Q-48 -52 -22 -91 L27 -91 Q51 -56 82 -66 Q54 -43 0 -49 Q-62 -46 -82 -66',ink)
    path('M-82 -66 Q-48 -52 -22 -91 L27 -91 Q51 -56 82 -66',snow?light:ink,1,snow?6:3)
    path('M-32 -95 Q2 -90 35 -95',snow?light:ink,1,4)
    path('M-64 -58 Q0 -49 64 -58',haze,.6,2)
    if(s>1){
      path('M-63 -54 v37',ink,1,2)
      oval(-63,-34,9,12,dark?light:'#d34f36')
      path('M-63 -22 v10','#bc4434',1,2)
      if(dark)for(let j=0;j<13;j++)oval(-63+rand()*10,19+j*4,3+rand()*7,1,light,.66)
    }
    c.restore()
  }
  house(668,247,.83);house(465,253,.67);house(571,254,1.16)
  for(let j=0;j<44;j++)oval(400+rand()*400,265+rand()*67,rand()*32,1,j%2?ink:haze,.34)
  if(rain){
    for(let i=0;i<19;i++){
      const x=55+rand()*655,y=281+rand()*145,r=9+rand()*31
      for(const f of [1,.6]){
        c.globalAlpha=.73;c.beginPath();c.ellipse(x,y,r*f,5*f,0,0,Math.PI*2)
        c.lineWidth=1.6;c.strokeStyle=i%3?light:ink;c.stroke()
      }
    }
  }else if(snow){
    for(let i=0;i<223;i++)oval(rand()*768,rand()*432,2,2,light,.78)
  }else if(!dark){
    const x=374+rand()*44,y=57+rand()*47
    for(let i=0;i<3;i++){
      c.save();c.translate(x+i*27,y+Math.abs(i-1)*10);c.rotate(-.13+i*.09)
      path('M-11 -4 Q-4 -5 0 2 Q4 -5 11 -5 Q6 -4 0 5 Q-6 -3 -11 -4',ink,.82)
      c.restore()
    }
  }
  if(level>=2){
    path('M776 -5 Q700 24 621 9 Q566 0 523 39 Q576 10 630 24 Q720 47 776 9',ink,.94)
    for(let i=0;i<16;i++){
      const x=545+rand()*225,y=x<586?23:16,len=48+rand()*111
      path('M'+x+' '+y+' q10 '+len*.36+' -17 '+len,ink,.72,1.8)
      for(let j=0;j<10;j++){
        const u=.15+rand()*.85
        oval(x+20*u-37*u*u+(j%2?4:-4),y+len*(.72*u+.28*u*u),2.5,10,ink,.64+rand()*.35,j%2?-.34:.63)
      }
    }
  }
  if(level>=3&&!modern){
    c.save();c.translate(441+rand()*134,356+rand()*39);c.rotate(rand()-.7)
    path('M-29 0 Q-14 -3 -6 -9 C15 -24 39 -7 22 1 Q6 12 -29 0 M-21 0 Q-39 -11 -45 -6 Q-41 0 -49 6 Q-35 7 -21 0',dark?light:'#c64126',.91)
    oval(1,-4,8,8,'#fff3dc',.94);oval(19,-4,1.7,1.7,ink)
    oval(12,9,25,1,haze,.82)
    c.restore()
  }
  if(modern&&card.fish){
    // The orange and white markings belong to the koi she noticed. The
    // contour, tail wash and ripples stay legible on the small desk copy.
    const [body,patch,fin]={
      redcap:['#fffcf0','#d13e26','#fff9e7'],
      gold:['#dc831e','#ffdd63','#ffedac'],
      orange:['#da5128','#fff7d6','#f6ba83']
    }[card.fish]
    c.save()
    c.translate(372+observed%51,347+observed%17)
    path('M-108 8 Q-100 -5 -42 -6 M71 2 Q125 9 75 15 M-65 20 Q-12 24 25 22',light,.86,2)
    c.rotate(-.13-(observed%13)*.012)
    oval(2,11,67,14,ink,.22)
    path('M-36 -1 Q-57 -3 -75 -19 Q-69 -4 -62 2 Q-71 7 -81 15 Q-58 16 -36 3',fin,.88)
    path('M14 -9 Q16 -25 -9 -26 Q-6 -19 6 -10 M20 11 Q18 24 -3 24 Q3 12 7 9',fin,.95)
    path('M-49 1 C-23 -2 -18 -17 17 -17 C43 -17 63 -5 54 6 Q38 23 3 14 C-17 9 -21 4 -49 4Z',ink,.84)
    path('M-51 1 C-23 -3 -14 -17 17 -16 C45 -16 63 -3 53 5 Q32 20 3 13 C-17 7 -22 4 -51 3Z',body)
    path('M10 -14 C7 -4 20 1 11 12 L-3 10 Q-11 2 -8 -9 Q-4 -14 10 -14 M32 -13 Q54 -7 44 2 Q30 11 22 3 Q19 -4 32 -13',patch)
    path('M-35 1 Q-6 -4 6 -1 L-8 2 Z',fin,.84)
    oval(45,-6,2.4,2.3,ink)
    oval(45,6,2.3,2.2,ink)
    oval(43,-6,.8,.8,light)
    path('M-29 -10 Q-3 -20 14 -16 M58 -2 q8 -7 15 -5',light,.75,1.9)
    c.restore()
  }
  if(modern&&card.style==='gate'){
    const wall=dark?'#364756':'#f5edda'
    // A second framing of the same view through the round gate.
    c.save()
    c.beginPath();c.rect(-2,-2,772,436);c.arc(392,227,228,0,2*Math.PI,true)
    c.clip('evenodd')
    rect(0,0,768,432,wash(0,436,wall,dark?sky:'#d6d7c6'))
    for(let i=0;i<60;i++)oval(rand()*768,rand()*430,12+rand()*67,3+rand()*18,ink,.025)
    rect(0,372,768,60,ink,.76)
    rect(0,366,768,5,ink,.87)
    c.restore()
    for(const [r,col,w] of [[236,ink,18],[242,wall,2],[228,ink,5]]){
      c.globalAlpha=.93;c.beginPath();c.arc(392,227,r,0,Math.PI*2)
      c.strokeStyle=col;c.lineWidth=w;c.stroke()
    }
    for(const [x,k] of [[723,-1],[696,1],[756,-1]]){
      const bend=rand()*31
      path('M'+x+' 452 q'+k*bend+' -156 '+k*(24+bend)+' -506',ink,.77,6)
      for(let j=0;j<5;j++){
        const y=358-j*81+rand()*25,a=x+k*(430-y)*.107
        c.save();c.translate(a,y);c.rotate(-.24+rand()*.56)
        path('M0 0 Q-22 -42 -95 -51',ink,.79,1.7)
        for(let q=0;q<7;q++){
          c.save();c.translate(-14-11*q,-17-q*8+q*q*.31)
          c.rotate((q%2?-1:1)*(.45+rand()*.94))
          path('M0 0 Q-16 -11 -47 1 Q-9 1 0 0',ink,.55+rand()*.41)
          c.restore()
        }
        c.restore()
      }
    }
  }
  if(modern&&card.style==='reed'){
    // Long dry brush strokes, dark in front of the pale reflected bank.
    for(let j=0;j<2;j++){
      c.save()
      c.translate(j?768:0,434)
      c.scale(j?-.79:1,j?1.09:1)
      for(let i=0;i<31;i++){
        const x=rand()*177,h=rand()*142+48,b=rand()*76-17
        c.save();c.translate(x,0)
        path('M0 0 Q0 '+(-h*.77)+' '+b+' '+(-h)+' Q5 '+(-h*.6)+' 7 0',ink,.48+rand()*.51)
        if(i%5===0){
          const y=-h-62
          path('M0 0 Q5 '+(y*.74)+' '+b+' '+y,ink,.9,2)
          for(let k=0;k<18;k++)oval(b+(k-9)*.64+rand()*4,y-k*2,2.6,6,k%3?ink:'#be9659',.89,.55)
        }
        c.restore()
      }
      c.restore()
    }
  }
  if(['sprout','bud','flower'].includes(motif)){
    // A study of the same curved stem as the plant she tended. The two
    // leaves remain on the branch as the bud opens in later observations.
    c.save();c.translate(10+(modern?observed%38:rand()*38),0)
    path('M-70 427 C16 377 93 419 133 354 Q152 330 225 308 Q158 334 143 362 C104 427 10 388 -70 452','#683f2f')
    path('M89 390 Q146 368 130 300 M169 332 Q198 322 235 276','#755339',.94,4)
    function leaf(x,y,angle,size,color){
      c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size)
      path('M0 0 Q26 -46 99 -23 Q57 24 0 0',color)
      path('M3 -2 Q46 -11 97 -22 Q57 22 3 -2',ink,.32)
      path('M1 -1 Q47 -11 90 -20','#e6dfac',.64,1.5)
      c.restore()
    }
    leaf(138,353,3.74,1.18,'#305f55')
    leaf(147,350,.57,1.14,'#487755')
    leaf(115,376,.98,1.05,'#325c4a')
    leaf(167,337,5.09,.9,'#3e7060')
    leaf(184,324,.32,1.34,'#326456')
    leaf(230,281,5.02,.91,'#a8b957')
    leaf(232,277,-.27,1.07,'#709f59')
    if(motif==='bud'){
      oval(238,257,15,24,'#cf4852',1,.31)
      oval(246,253,8,17,'#ff987f',1,.22)
      leaf(234,276,-.46,.34,'#376e50')
    }
    if(motif==='flower'){
      c.translate(244,245)
      for(let ring=0;ring<3;ring++){
        for(let i=0;i<7;i++){
          c.rotate(Math.PI*2/7)
          oval(0,29-ring*9,23-ring*5,24-ring*4,['#bd3345','#ed6260','#ff9c80'][ring],.98,.13+rand()*.24)
        }
        c.rotate(.65)
      }
      for(let i=0;i<19;i++)oval(rand()*23-12,rand()*18-9,2.2,2.4,'#ffdf80')
    }
    c.restore()
  }
  // Paper flecks, Xuan-paper fibers and her seal.
  const fleckAlphas=[.015,.035,.055,.075],fleckColors=[ink,'#fffcdd']
  const flecks=Array.from({length:8},()=>[])
  for(let i=0;i<8600;i++){
    const x=rand()*768,y=rand()*432,w=1+rand()*2,a=rand()*.08
    const bucket=((i%2?0:1)<<2)|Math.min(3,(a*50)|0)
    flecks[bucket].push(x,y,w)
  }
  c.save()
  for(let b=0;b<8;b++){
    const list=flecks[b]
    if(!list.length)continue
    c.fillStyle=fleckColors[b>>2]
    c.globalAlpha=fleckAlphas[b&3]
    c.beginPath()
    for(let k=0;k<list.length;k+=3)c.rect(list[k],list[k+1],list[k+2],1)
    c.fill()
  }
  c.restore()
  const fiberAlphas=[.033,.055],fiberColors=[ink,'#fffbe8']
  const fibers=Array.from({length:4},()=>[])
  for(let i=0;i<280;i++){
    const x=rand()*768,y=rand()*432,len=4+rand()*11,ang=rand()*Math.PI*2
    const cx=x+Math.cos(ang+.35)*len*.5,cy=y+Math.sin(ang+.35)*len*.5
    const ex=x+Math.cos(ang)*len,ey=y+Math.sin(ang)*len
    const a=.024+rand()*.042;rand()
    const bucket=((i%3?0:1)<<1)|(a<.045?0:1)
    fibers[bucket].push(x,y,cx,cy,ex,ey)
  }
  c.save();c.lineWidth=.75
  for(let b=0;b<4;b++){
    const list=fibers[b]
    if(!list.length)continue
    c.strokeStyle=fiberColors[b>>1]
    c.globalAlpha=fiberAlphas[b&1]
    c.beginPath()
    for(let k=0;k<list.length;k+=6){c.moveTo(list[k],list[k+1]);c.quadraticCurveTo(list[k+2],list[k+3],list[k+4],list[k+5])}
    c.stroke()
  }
  c.restore()
  c.fillStyle=dark?'#ffefd7':ink;c.globalAlpha=1
  c.textAlign='center';c.font='600 36px "STKaiti","KaiTi","SimSun",serif'
  c.fillText(title[0],68,67);c.fillText(title[1],68,108)
  rect(55,122,26,26,'#b83f33')
  c.font='bold 20px "KaiTi","SimSun",serif';c.fillStyle='#ffeed4';c.fillText('屿',68,142)
  if(almanac&&almanac.term){
    const chars=[...String(almanac.term)]
    c.fillStyle=dark?'#ffefd7':ink
    c.globalAlpha=.46
    c.font='16px "STKaiti","KaiTi","SimSun",serif'
    for(let i=0;i<chars.length;i++)c.fillText(chars[i],102,68+i*20)
    if(almanac.houLabel){
      const hou=[...String(almanac.houLabel)]
      c.globalAlpha=.34
      c.font='12px "STKaiti","KaiTi","SimSun",serif'
      const startY=68+chars.length*20+6
      for(let i=0;i<hou.length;i++)c.fillText(hou[i],102,startY+i*15)
    }
  }
  c.restore()
}
