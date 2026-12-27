import {dayAt} from './life.js'

// Keep the result of an experience, never a client-supplied mood or trait.
// A new view yielding a discovery and staying to see a change can both be
// rewarding. The same memory colours choices away from the original place.
// Give opposite outcomes comparable weight. A first sight or an occasional
// different walk is a weaker cue than discovering what a change brings.
const meaning={across:.85,recognised:-.85,firstLook:.35,detour:.5,unexpected:-.5,
  blossom:-.5,comparison:-.5,newAngle:.8,keptView:-.8}
const limit=24,span=60,week=7*86400000
const landscapes=['pond','mist','rain','snow','sunrise','sunset','lamp']
const daylight=['pond','sunrise','sunset']
const framing={open:'reed',reed:'gate',gate:'open'}
const time=t=>Number.isSafeInteger(t)&&t>=0
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))

export const emptyCharacter=(since=0)=>({schema:1,since,anchor:0,days:[],wish:null})

export function validCharacter(c){
  if(!shape(c,['schema','since','anchor','days','wish'])||c.schema!==1||
    !time(c.since)||!time(c.anchor)||c.anchor!==0&&c.anchor<c.since||
    !Array.isArray(c.days)||c.days.length>limit)return false
  if(!c.days.every((d,i)=>shape(d,['at','why'])&&time(d.at)&&d.at>=c.since&&
    typeof d.why==='string'&&Object.hasOwn(meaning,d.why)&&
    (!i||dayAt(d.at)>dayAt(c.days[i-1].at))))return false
  const w=c.wish
  return w===null||shape(w,['from','motif','mode','changed','finished'])&&time(w.from)&&w.from>=c.since&&
    landscapes.includes(w.motif)&&w.motif!=='rain'&&['frame','light'].includes(w.mode)&&
    (w.changed===null||time(w.changed)&&dayAt(w.changed)>=dayAt(w.from)+2&&w.changed-w.from<=week)&&
    (w.finished===null||time(w.finished)&&w.finished>(w.changed??w.from)&&w.finished-w.from<week+36*3600000)
}

function impression(entry,mind,book,revised){
  const {topic,at,observed}=entry
  if(observed<mind.since)return null
  const today=dayAt(at)
  const earlier=x=>x.at>=mind.since&&dayAt(x.at)<today&&today-dayAt(x.at)<span
  // Picking up yesterday's unfinished work happens automatically. It is
  // not evidence of patience or curiosity on its own.
  if(dayAt(observed)<today)return null
  // Only the outcome of changing her mind can nudge her the other way.
  // Completing an ordinary plan must not keep amplifying its own cause.
  if(revised)return revised.mode==='frame'?'newAngle':'keptView'
  const card=topic==='paint'&&book.cards.find(c=>c.at===at&&c.observed===observed)
  // The room automatically pairs a calm pond with the last rainy view.
  // Changing a weather preset should not teach her a personality.
  if(card?.from!=null&&card.motif!=='pond'&&earlier({at:card.from}))return 'comparison'
  if(topic==='garden'){
    const tended=mind.journal.filter(x=>x.topic==='garden')
    const visits=tended.filter(x=>x.at<at)
    // When only a rolling tail survives, do not invent an early growth stage.
    if(tended.length<8&&visits.length>0&&visits.length<=2&&visits.some(earlier))return 'blossom'
    return null
  }
  const seen=book.sightings.find(s=>s.at===(topic==='roam'?at:observed))
  if(seen){
    const before=book.sightings.filter(earlier).sort((a,b)=>b.at-a.at)[0]
    if(!before)return 'firstLook'
    if(seen.fish===before.fish)return 'recognised'
    if(seen.bank!==before.bank)return 'across'
    // Something new came along at the very same spot. She didn't have
    // to go looking for it, so this is evidence for waiting, too.
    return 'unexpected'
  }
  if(topic==='roam'&&entry.choice?.at===at){
    const last=mind.journal.map(x=>x.choice).filter(v=>v&&earlier(v)).sort((a,b)=>b.at-a.at)
    if(last.length>=2&&last[0].kind===last[1].kind&&last[0].kind!==entry.kind)return 'detour'
  }
  return null
}
function remember(c,entry,mind,book,revised=null){
  const {at}=entry,today=dayAt(at)
  if(at<c.since||c.days.some(d=>dayAt(d.at)===today))return c
  const why=impression(entry,mind,book,revised)
  if(!why)return c
  const days=c.days.filter(d=>today-dayAt(d.at)<span)
  days.push({at,why})
  days.sort((a,b)=>a.at-b.at)
  return {...c,days:days.slice(-limit)}
}

// A pre-1.6 host may have updated the same file. Rebuild only what can
// still be dated from completed activities. Never make a wish on migration.
export function readCharacter(prior,mind,book){
  const latest=mind.journal.at(-1)
  const anchor=latest?.times.find(t=>t>=mind.since)??0
  const retained=prior&&prior.since===mind.since&&
    (!prior.anchor||mind.journal.some(x=>x.times.includes(prior.anchor)))
  if(retained&&prior.anchor===anchor){
    // An older host can finish another walk in the same morning. The
    // opening time stays fixed, but her first clear sighting may be new.
    return anchor&&latest.at>anchor?remember(prior,latest,mind,book):prior
  }
  let c=retained?prior:emptyCharacter(mind.since)
  for(const x of mind.journal.slice().sort((a,b)=>a.at-b.at)){
    if(x.at>=c.anchor)c=remember(c,x,mind,book)
  }
  return {...c,anchor}
}

export function disposition(c,now){
  if(!c)return 0
  const today=dayAt(now)
  let total=0
  for(const {at,why} of c.days){
    const age=today-dayAt(at)
    if(at<=now&&age<span)total+=meaning[why]*(1-age/span)
  }
  return Math.tanh(total/7)
}

export function intention(c,book,now){
  const w=c?.wish
  if(!w||w.finished!==null||now<w.from||now-w.from>week)return null
  const source=book?.cards.find(card=>card.at===w.from&&card.motif===w.motif)
  if(!source||source.observed<c.since||!Object.hasOwn(framing,source.style))return null
  if(w.changed!==null&&now<w.changed)return null
  return {source,mode:w.mode,changed:w.changed,style:w.mode==='frame'?framing[source.style]:source.style}
}

// Work from the instant she actually saw the scene, even when she picks the
// pencil up in the other room the following day. A second picture with no
// change of light cannot answer a question about the light.
export function subjectFor(c,book,motif,observed){
  const aim=intention(c,book,observed)
  if(!aim||!landscapes.includes(motif)||observed<=aim.source.at)return null
  if(aim.mode==='frame')return daylight.includes(motif)&&dayAt(observed)>dayAt(aim.changed??aim.source.at)?aim:null
  return motif!==aim.source.motif?aim:null
}
export function original(c,book,card){
  const w=c?.wish
  if(!card||!w||card.at!==w.finished)return null
  return book?.cards.find(x=>x.at===w.from&&x.motif===w.motif&&x.seed===card.seed)??null
}

export function grow(c,mind,book,entry,fulfilled){
  const {at,observed}=entry
  const w=c.wish
  let next=remember(c,entry,mind,book,fulfilled&&w.changed!==null?w:null)
  next={...next,anchor:entry.times.find(t=>t>=c.since)??0}
  if(fulfilled)return {...next,wish:{...w,finished:at}}
  if(entry.topic!=='paint'||observed<c.since)return next
  const card=book.cards.at(-1)
  if(!card||card.at!==at||card.from!==null||!landscapes.includes(card.motif))return next
  const pending=intention(c,book,at)
  if(pending){
    // She can reconsider once. Two subsequent days of genuinely sketching
    // in the same conditions count. Simply being away does not.
    if(w.changed!==null||dayAt(at)!==dayAt(observed))return next
    const sameConditions=x=>w.mode==='light'?x.motif===pending.source.motif:!daylight.includes(x.motif)
    const tried=book.cards.some(x=>dayAt(x.observed)>dayAt(w.from)&&dayAt(x.at)<dayAt(observed)&&
      landscapes.includes(x.motif)&&x.from===null&&sameConditions(x))
    const alternative=w.mode==='light'?daylight.includes(card.motif):card.motif!==pending.source.motif
    if(tried&&sameConditions(card)&&alternative){
      return {...next,wish:{...w,changed:at,mode:w.mode==='light'?'frame':'light'}}
    }
    return next
  }
  if(card.motif==='rain'||w&&(at<w.from||w.finished!==null&&dayAt(at)-dayAt(w.finished)<3))return next
  // Give a finished idea some breathing room. A repeat with nothing new
  // to notice isn't a reason to start the same exercise again. Keep one
  // subject even when its old drawing has rolled out of the sketchbook.
  if(w&&card.motif===w.motif&&at-w.from<2*week)return next
  const previous=book.cards.findLast(x=>x.at>=c.since&&x.at<at&&landscapes.includes(x.motif))
  const today=next.days.find(d=>dayAt(d.at)===dayAt(at))
  if(w&&(!today||previous?.motif===card.motif&&previous.fish===card.fish))return next
  const lean=disposition(next,at)
  const explore=Math.abs(lean)>=.16?lean>0:today?meaning[today.why]>0:!!card.fish
  return {...next,wish:{from:at,motif:card.motif,mode:explore?'frame':'light',changed:null,finished:null}}
}
