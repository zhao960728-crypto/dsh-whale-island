import {dayAt} from './life.js'
import {disposition} from './character.js'
import {favourite,matches} from './hope.js'

// A passing interest is inferred from the same things she actually did.
// One unfinished opening can accompany the completed variations.
const limit=12
const subjects=['leaf','bud','bloom','drop','shade','mist','dusk','pane']
const date=t=>Number.isSafeInteger(t)&&t>=0
const exact=(v,names)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k))

export const emptyLeisure=(since=0)=>({schema:1,since,days:[]})
export function validLeisure(l){
  return exact(l,['schema','since','days'])&&l.schema===1&&date(l.since)&&
    Array.isArray(l.days)&&l.days.length<=limit&&l.days.every((x,i)=>
      exact(x,['at','from','kind','cue','form'])&&date(x.at)&&date(x.from)&&x.from>=l.since&&
      x.at-x.from>=(x.kind==='dance'?6400:7600)&&x.at-x.from<36*3600000&&[0,1,2].includes(x.form)&&
      (x.kind==='dance'?['window','path'].includes(x.cue):x.kind==='verse'&&subjects.includes(x.cue))&&
      (!i||dayAt(x.from)-dayAt(l.days[i-1].at)>=2))
}

// A familiar rhythm colours ordinary gestures and speech as well. Its
// influence is gentle, decays, and never rewrites the original impressions.
export function manner(character,leisure,now,lean=disposition(character,now)){
  if(!leisure)return lean
  let pull=0
  for(const e of leisure.days){
    const age=dayAt(now)-dayAt(e.at)
    if(e.at<=now&&age<21)pull+=(e.kind==='dance'?1:-1)*(1-age/21)
  }
  return Math.max(-1,Math.min(1,lean+Math.tanh(pull/3)*.26))
}

function plantCue(x,care){
  const stage=care.filter(v=>v.at<=x.at).length
  if(stage===1)return 'leaf'
  if(stage===2)return 'bud'
  if(stage===3)return 'bloom'
  return x.kind==='water'?'drop':'shade'
}
function moments(mind,now){
  const fresh=t=>t>=mind.since&&t<=now&&dayAt(now)-dayAt(t)<21
  const result={dance:[],verse:[]}
  const care=mind.journal.filter(x=>x.topic==='garden')
  for(const x of mind.journal){
    if(x.topic==='garden'&&fresh(x.at)&&x.observed>=mind.since&&x.at-x.observed<300000&&dayAt(x.observed)===dayAt(x.at)){
      // The journal rolls after eight days. Only the latest cue can start a line.
      result.verse.push({at:x.at,cue:plantCue(x,care)})
    }
    const stop=x.choice
    if(x.topic!=='roam'||!stop||!fresh(stop.at))continue
    if(stop.at===x.at&&(x.observed<mind.since||dayAt(x.observed)!==dayAt(x.at)||x.at-x.observed>=300000))continue
    result.dance.push({at:stop.at,cue:stop.kind==='window'?'window':'path'})
    if(stop.kind==='window'){
      // A later walk may replace the day's weather, but never the first stop.
      const cue=stop.at===x.at&&x.motif==='mist'?'mist':stop.at===x.at&&x.motif==='sunset'?'dusk':'pane'
      result.verse.push({at:stop.at,cue})
    }
  }
  return result
}

// Where did she actually find the rest of a line or a movement? The subject
// can come from an older draft. Only the final occasion, matched by identity,
// can tell us which place helped. Missing days in the journal are unknown.
const spot=x=>x.cue==='path'?'watch':['pane','dusk','mist','window'].includes(x.cue)?'window':'garden'
export function preferencesFor(mind,leisure,now){
  const neutral={verse:0,dance:0}
  if(!leisure||leisure.since!==mind.since||leisure.days.length<2)return neutral
  const stops=moments(mind,now)
  function affinity(kind){
    let near=0,window=0
    for(const work of leisure.days){
      if(work.kind!==kind||work.at>now)continue
      const stop=stops[kind].find(x=>x.at===work.from)
      if(!stop)continue
      const weight=1-(dayAt(now)-dayAt(stop.at))/21
      if(spot(stop)==='window')window+=weight
      else near+=weight
    }
    // One lucky day is too little. Opposite experiences cancel each other
    // and even a very familiar place never becomes the only possible one.
    const evidence=Math.max(0,Math.max(near,window)-1)
    return evidence?Math.tanh((near-window)/2)*Math.min(1,evidence):0
  }
  return {verse:affinity('verse'),dance:affinity('dance')}
}

// A settled visit can turn up nothing new. Look only at the latest run of
// comparable impressions, never at the time she has been away or at whether
// the player interrupted a practice. A genuine change breaks the run.
export function reconsider(mind,leisure,view,draft,now){
  if(!view||view.answer)return null
  const kind=view.aim==='dance'?'dance':'verse'
  const start=draft?.at??view.changed?.at??view.began
  const latest=leisure.days.at(-1).at
  const days=moments(mind,now)[kind].filter(x=>dayAt(x.at)>dayAt(Math.max(start,latest))).sort((a,b)=>b.at-a.at)
  const newest=days[0]
  if(!newest)return null
  const place=spot(newest)
  // At the window the first free stop is stable, the day's sky is not.
  // Never infer a new attempt from weather rewritten by a second walk.
  const same=x=>spot(x)===place&&(place!=='garden'||x.cue===newest.cue)
  let count=0
  for(const x of days){
    if(!same(x))break
    count++
  }
  if(draft){
    if(count===days.length&&latest<draft.at&&same(draft))count++
    if(count<2)return null
  }else{
    // An opening can genuinely be unavailable: this is the very detail she
    // started with, or all of its readings are already on the page.
    if(kind!=='verse'||place!==view.aim||place==='window'&&!mind.journal.some(x=>x.at===newest.at))return null
    if(newest.cue!==view.source.cue&&variation(kind,newest.cue,leisure.days.filter(
      x=>x.kind===kind&&x.at<=newest.at&&dayAt(newest.at)-dayAt(x.at)<21),0)!==undefined)return null
    count++
  }
  const taste=preferencesFor(mind,leisure,newest.at)
  const familiar=favourite(taste,kind)===place
  const patience=familiar?4:3
  let other=place==='window'?(kind==='dance'?'watch':'garden'):'window'
  // A line that cannot start here can still become a gesture.
  if(!draft&&view.source.kind==='verse')other='watch'
  return {at:newest.at,place,other,pause:count>=patience,justPaused:count===patience,kind}
}

function variation(kind,cue,prior,voice){
  const related=prior.filter(x=>kind==='dance'||x.cue===cue)
  const old=related.at(-1)
  const initial=voice>.18?2:voice<-.18?0:1
  const next=old?(old.form+(voice<0?2:1))%3:initial
  return kind==='dance'?next:[next,(next+1)%3,(next+2)%3].find(n=>!related.some(x=>x.form===n))
}

// Keep a first phrase or a movement only at the instant of a new, freely
// completed observation. A later walk can replace the day's weather in the
// journal, so retain the small recipe, never rendered words or a counter.
export function firstDraft(view,mind,character,leisure,now){
  if(!view||view.answer)return null
  const start=view.changed?.at??view.began
  if(dayAt(now)<=dayAt(start)||dayAt(now)<=dayAt(leisure.days.at(-1).at))return null
  const kind=view.aim==='dance'?'dance':'verse'
  const moment=moments(mind,now)[kind].find(x=>x.at===now)
  if(!moment||!matches({kind,cue:moment.cue},view))return null
  const prior=leisure.days.filter(x=>x.kind===kind&&dayAt(now)-dayAt(x.at)<21)
  const form=variation(kind,moment.cue,prior,manner(character,leisure,now))
  if(form===undefined)return null
  return {schema:1,since:mind.since,source:view.source.at,start,at:now,kind,cue:moment.cue,form}
}

export function inspiration(mind,character,leisure,now,voice=manner(character,leisure,now),draft=null){
  if(!leisure||leisure.since!==mind.since||mind.idea&&now-mind.idea.at<36*3600000)return null
  const today=dayAt(now),last=leisure.days.at(-1)
  if(last&&dayAt(last.at)>=today)return null
  if(draft&&today<=dayAt(draft.at))return null
  const seen=moments(mind,now)
  const recent=leisure.days.filter(x=>today-dayAt(x.at)<21)
  let choice=null
  for(const kind of ['dance','verse']){
    // Repetition of the practice itself isn't fresh inspiration. Go back
    // to living for a while before there is another reason to try it.
    const list=seen[kind].filter(x=>!last||dayAt(x.at)>dayAt(last.at)).sort((a,b)=>a.at-b.at)
    const dates=new Set(list.map(x=>dayAt(x.at)))
    const held=draft?.kind===kind
    if(held&&last&&dayAt(draft.at)>dayAt(last.at))dates.add(dayAt(draft.at))
    const source=list.at(-1)
    if(!source||dates.size<2||now-source.at>=36*3600000)continue
    // A fresh second encounter can be somewhere else. The earlier half
    // supplies the words or the gesture, the later one supplies the occasion.
    if(draft&&dayAt(source.at)<=dayAt(draft.at))continue
    const prior=recent.filter(x=>x.kind===kind)
    const level=Math.min(2,prior.length)
    const repeats=recent.slice(-2).filter(x=>x.kind===kind).length
    const affinity=(kind==='dance'?voice:-voice)
    const score=Math.min(4,dates.size)*.16+level*.18+affinity*.48+(held?.44:0)+
      (dayAt(source.at)===today?.4:0)-(repeats===2?.68:0)
    if(choice&&choice.score>=score)continue
    const cue=held?draft.cue:source.cue
    const form=held?draft.form:variation(kind,cue,prior,voice)
    if(form===undefined)continue
    choice={kind,from:source.at,cue,form,level,score,...draft&&{draft:draft.at}}
  }
  return choice
}

// The room can report a completed attempt, never supply a line, a score,
// a date or a lesson. Resolve it again against the current transaction.
export function finishPractice(state,mind,character,leisure,e,now,draft=null){
  // Older clients still use the ordinary recipe. An explicit reference
  // requires the same live draft on both ends, never a fallback recipe.
  const pick=inspiration(mind,character,leisure,now,undefined,e.draft==null?null:draft)
  if(!pick||draft&&now<draft.at||state.version!==e.base||e.kind!==pick.kind||pick.from!==e.from||e.draft!==pick.draft||
     now-pick.from<practiceLength(pick)*1000)return {state,mind,leisure,conflict:true,now}
  const {kind,from,cue,form}=pick
  const days=leisure.days.filter(d=>dayAt(now)-dayAt(d.at)<21).slice(1-limit)
  days.push({at:now,kind,from,cue,form})
  return {state:{...state,version:state.version+1},mind,leisure:{...leisure,days},conflict:false,now}
}
export const practiceLength=p=>p.kind==='dance'?6.4+p.level*1.6:7.6
