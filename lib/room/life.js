// This module is shared verbatim by the local save, the DSH host and the room.
// Only named events are accepted. Neither client can replace a save or supply a date.
export const bookTitle='檐下'
export const pages=[
  '雨停了，屋檐还在下。',
  '瓦尖吊着一滴水，把院子倒过来，装进了自己。',
  '池塘里有一尾鱼，正仰头看那座小小的院子。',
  '风穿过月洞门，轻轻碰了一下檐角。',
  '那座小院落下去，碎成一圈，又一圈。',
  '鱼摆了摆尾巴，游过半扇窗、两片云和一颗刚亮起来的星。',
  '我端着茶站了很久，等水面把屋顶重新拼好。',
  '第二天，檐下多了一只浅碟。下回落雨，我想留住一座小院。'
]
export const activitiesToRemember=['read','tea','window','water','watch','rest']
const spontaneous=[...activitiesToRemember,'sleep','work','think']
const pauses=['tea','window']
const skies=['sun','cloud','mist','rain','storm','snow']
const dayMs=86400000
export const dayAt=time=>Math.floor((time+8*3600000)/dayMs)
export const rainy=sky=>sky==='rain'||sky==='storm'
export const emptyLife=()=>({schema:1,version:0,edit:0,book:null,last:null,own:null,days:[]})

const int=n=>Number.isSafeInteger(n)&&n>=0
const page=p=>int(p)&&p<pages.length
const needList=v=>Array.isArray(v)&&v.length===4&&v.every(x=>int(x)&&x<=100)
const exact=(v,names)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k))
const moment=(v,names)=>int(v.at)&&names.includes(v.kind)&&skies.includes(v.sky)

export function validLife(s) {
  if(!exact(s,['schema','version','edit','book','last','own','days'])||
    s.schema!==1||!int(s.version)||!int(s.edit)||s.edit>s.version)return false
  if(s.book!==null&&!(exact(s.book,['page','at','stop'])&&page(s.book.page)&&int(s.book.at)&&
    (s.book.stop===null||pauses.includes(s.book.stop))))return false
  if(s.last!==null&&!(exact(s.last,['at','kind','sky'])&&moment(s.last,activitiesToRemember)))return false
  if(s.own!==null&&!(exact(s.own,['at','kind','sky','needs'])&&moment(s.own,spontaneous)&&needList(s.own.needs)))return false
  return Array.isArray(s.days)&&s.days.length<=42&&s.days.every((d,i)=>
    exact(d,['day','shared','after','rain'])&&int(d.day)&&(!i||d.day>s.days[i-1].day)&&
    Array.isArray(d.shared)&&d.shared.length<=activitiesToRemember.length&&
    d.shared.every((kind,j)=>activitiesToRemember.includes(kind)&&d.shared.indexOf(kind)===j)&&
    (d.after===null||pauses.includes(d.after))&&typeof d.rain==='boolean')
}

export function validEvent(e) {
  if(!e||typeof e!=='object'||Array.isArray(e))return false
  if(e.type==='sync')return exact(e,['type'])
  if(!int(e.base))return false
  switch(e.type){
    case 'reset':case 'forget':return exact(e,['type','base'])
    case 'read':case 'next':case 'reread':
      return exact(e,['type','base','page','sky'])&&page(e.page)&&skies.includes(e.sky)
    case 'share':return exact(e,['type','base','kind','sky','from'])&&
      e.kind!=='read'&&activitiesToRemember.includes(e.kind)&&skies.includes(e.sky)&&
      (e.from===null||pauses.includes(e.kind)&&page(e.from))
    case 'own':return exact(e,['type','base','kind','sky','needs'])&&spontaneous.includes(e.kind)&&
      skies.includes(e.sky)&&needList(e.needs)
    default:return false
  }
}

// edit is the revision of deliberate interactions. Autonomous updates advance
// version but cannot invalidate the reader's next turn. Stale edits never replay.
export function applyEvent(current,event,now=Date.now()){
  if(!validEvent(event))throw new TypeError('无效的水院动作')
  const done=(state=current,conflict=false)=>({state,conflict,now})
  const e=event
  if(e.type==='sync')return done()
  if(e.base!==(e.type==='own'?current.version:current.edit))return done(current,true)
  const s=structuredClone(current)
  s.version++
  if(e.type==='own'){
    if(s.own&&now>=s.own.at&&(now-s.own.at<20000||
      s.own.kind===e.kind&&now-s.own.at<120000))return done()
    s.own={at:now,kind:e.kind,sky:e.sky,needs:e.needs.slice()}
    return done(s)
  }
  s.edit++
  if(e.type==='reset')return done({...emptyLife(),version:s.version,edit:s.edit})
  if(e.type==='forget'){
    s.days=[]
    if(s.book)s.book.stop=null
    s.last=null
    return done(s)
  }
  const today=dayAt(now)
  // If the OS clock is corrected, keep later entries. Never turn a clock
  // change into a command to delete history or create a duplicate date.
  s.days=s.days.filter(d=>today-d.day<42)
  let day=s.days.find(d=>d.day===today)
  if(!day){
    day={day:today,shared:[],after:null,rain:false}
    s.days.push(day)
    s.days.sort((a,b)=>a.day-b.day)
    if(s.days.length>42)s.days.shift()
  }
  let kind=e.kind
  if(e.type!=='share'){
    const pos=s.book?.page??0
    if(e.page!==pos||e.type==='next'&&(!s.book||pos+1>=pages.length))return done(current,true)
    if(e.type==='reread'&&pos!==pages.length-1)return done(current,true)
    kind='read'
    const next=e.type==='next'?pos+1:e.type==='reread'?0:pos
    s.book={page:next,at:now,stop:e.type==='read'?(s.book?.stop??null):null}
  }else if(e.from!==null){
    if(!s.book||s.book.page!==e.from)return done(current,true)
    day.after=kind
    day.rain=rainy(e.sky)
    s.book.stop=kind
  }
  if(!day.shared.includes(kind))day.shared.push(kind)
  s.last={kind,at:now,sky:e.sky}
  return done(s)
}

// Each day supplies at most one vote. A changed choice replaces today's
// vote. Older choices fade; autonomous activities are never votes.
export function habits(s,now=Date.now()){
  const today=dayAt(now)
  const recent=s.days.filter(d=>d.day<=today&&today-d.day<42)
  const after=recent.filter(d=>d.after).slice(-5)
  const likely=days=>pauses.find(kind=>days.filter(d=>d.after===kind).length>=3)||null
  const preferred=likely(after)
  const favorite={}
  for(const k of activitiesToRemember){
    const count=recent.slice(-7).filter(d=>d.shared.includes(k)).length
    if(count>=3)favorite[k]=count
  }
  return {preferred,rain:likely(after.filter(d=>d.rain)),favorite}
}

export function recall(s){
  if(!s.book)return '我们还没一起读过《'+bookTitle+'》。'
  const next={tea:'那时，你想歇一歇，喝杯茶。',window:'那时，你想去窗边坐一会儿。'}
  return '上次读到「'+pages[s.book.page]+'」'+(next[s.book.stop]||'书签还在这儿。')
}

export function habitLine({preferred,favorite}){
  if(preferred==='tea')return '读完书，我总想和你喝杯茶。'
  if(preferred==='window')return '读完书，我喜欢和你去窗边坐一会儿。'
  const names={read:'读几页书',water:'去看那盆花',tea:'喝杯茶',window:'去窗边',watch:'去院里走走',rest:'歇一歇'}
  const best=Object.keys(favorite).sort((a,b)=>favorite[b]-favorite[a])[0]
  return best?'最近我们常一起'+names[best]+'。':''
}
