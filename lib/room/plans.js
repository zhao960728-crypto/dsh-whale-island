import {dayAt} from './life.js'
import {partOfDay} from './rhythm.js'
import {indoors,motifFor} from './interests.js'
import {answers,favourite} from './hope.js'

const clamp=(x,low,high)=>Math.max(low,Math.min(high,x))

// Look for what is missing. Once the opening is there, she can find a
// second impression elsewhere, including at the plant on a wet day.
function opportunity(p,info,visits,energy){
  const {hope,draft,now,spark,taste,rethink}=p
  if(!hope||hope.answer||energy<=.4||rethink?.pause||!rethink&&answers(hope,spark,now))return null
  const today=dayAt(now)
  if(today<=dayAt(draft?.at??hope.changed?.at??hope.began)||
    today<=dayAt(p.leisure.days.at(-1).at))return null
  const inside=indoors(info)
  let place=hope.aim
  if(rethink)place=rethink.other
  else if(draft||place==='dance'){
    const moving=place==='dance'
    const preferred=favourite(taste,moving?'dance':'verse')
    if(preferred)place=preferred
    else if(moving&&draft)place=draft.cue==='window'?'watch':'window'
    else if(!moving)place=place==='window'?'garden':'window'
    if(!moving&&inside)place='garden'
  }
  const topic=place==='garden'?'garden':'roam'
  if(visits[topic]||inside&&topic==='roam'||p.idea&&p.idea.topic!==topic)return null
  return {topic,place}
}

// Familiar enough to want to come back, or still full of the last attempt?
// Only completed attempts count. A different subject is a reason to return
// sooner. Both familiarity and the need for a change fade without practice.
export function appetite(leisure,kind,now,cue){
  const today=dayAt(now)
  const days=leisure?.days.filter(x=>x.at<=now&&today-dayAt(x.at)<21)??[]
  const same=days.filter(x=>x.kind===kind),last=same.at(-1)
  if(!last)return 0
  const age=today-dayAt(last.at)
  const familiar=Math.min(1,same.reduce((sum,x)=>sum+(1-(today-dayAt(x.at))/21)*.45,0))
  const recent=days.slice(-2).filter(x=>x.kind===kind&&today-dayAt(x.at)<8)
  const repeated=recent.length===2
  const fullness=Math.max(0,1-age/(repeated?6:2))*(repeated?1.3:.66)
  const fresh=cue&&cue!==last.cue
  return familiar*.52-fullness*(fresh?.36:1)
}

// Read the current day, rather than assigning jobs to hours. A second view
// of a finished activity, a manual invitation or an open tab adds no weight.
export function outlook(p,info,{energy,cheer,interest,still}){
  const {mind,leisure,now}=p,day=dayAt(now),period=partOfDay(now)
  const today=t=>t>=mind.since&&t<=now&&dayAt(t)===day
  const visits={paint:0,roam:0,garden:0}
  let done=0
  for(const item of mind.journal){
    for(const t of item.times){
      if(!today(t))continue
      visits[item.topic]++
      if(partOfDay(t)===period)done++
    }
  }
  const piece=leisure?.days.at(-1)
  const before=mind.journal.findLast(x=>x.at>=mind.since&&dayAt(x.at)<day)
  const familiarSky=!!before&&day-dayAt(before.at)<=3&&before.motif===motifFor(info)
  if(piece&&today(piece.at)&&partOfDay(piece.at)===period)done++
  const verse=appetite(leisure,'verse',now),dance=appetite(leisure,'dance',now)
  const lively=clamp((cheer-.54)*4+(energy-.65)*1.6,-1,1)
  const absorbed=clamp((interest-.48)*2,-1,1)
  const last=p.last?.at>=mind.since&&p.last.at<=now?p.last:null
  const lately=last&&now-last.at<12*60000
  const opening=p.pattern.opening.last
  const changing=info.dawn||info.dusk
  // A story, a walk and tending the camellia compete with ordinary quiet
  // time too. Familiar beginnings still matter, but leave room to wander.
  const pull={
    paint:(1+.57*absorbed)/(1+visits.paint*(changing?.64:1.5)),
    roam:(1+.44*lively+.36*dance+.3*still)/(1+visits.roam*1.6),
    garden:1-.27*lively+.44*verse
  }
  if(!p.pattern.started&&opening&&day-dayAt(opening.at)<5){
    pull[opening.kind]*=opening.kind===p.ritual?.76:.58
  }
  if(lately)pull[last.topic]*=.53
  // A successful place nudges ordinary free choices too. Don't let it
  // steer her back to the very place she is taking a break from.
  const versePlace=p.rethink?0:p.taste?.verse??0
  const dancePlace=p.rethink?0:p.taste?.dance??0
  const stopBias=indoors(info)?0:.17*dancePlace+.1*Math.min(0,versePlace)
  if(!indoors(info)){
    pull.garden*=1+.48*versePlace
    pull.roam*=1-.28*versePlace+.14*Math.abs(dancePlace)
  }
  if(p.rethink?.pause)pull[p.rethink.place==='garden'?'garden':'roam']*=.66
  const readiness=clamp(.54+(energy-.6)*.62+.16*lively+.12*absorbed,.16,.88)
  // Look for the next observation on a free day. A walk to take shelter
  // would not give her a voluntary stop, and a second lap adds no evidence.
  const hope=p.hope,openingFor=opportunity(p,info,visits,energy)
  const returning=openingFor?.place??null
  if(openingFor)pull[openingFor.topic]*=1+readiness*(p.draft?2.1:1.65)
  const {weight=0,next}=p.after??{}
  const resting=next==='rest'
  const follow=next&&!resting&&energy>.4&&(next==='garden'||!indoors(info))?next:null
  if(follow)pull[follow==='garden'?'garden':'roam']*=1+weight*1.65
  function interestNow(wish){
    const {topic}=wish
    const timely=wish.study||topic==='paint'&&(wish.id==='inspect'||changing)
    const familiar=topic===p.ritual&&!p.pattern.started
    const seeking=openingFor?.topic===topic
    const urge=(readiness+(timely?.2:0)+(familiar?.07:0)+(seeking?.16:0))*(resting?1-.38*weight:1)
    return Math.min(.96,urge/(1+done*.72+visits[topic]*(timely?.28:.8)))
  }
  // Both installed versions must recognise the same candidate in the
  // shared archive. Her present mood decides whether to give it time.
  function practiceNow(spark){
    if(p.rethink?.pause&&p.rethink.kind===spark.kind)return 0
    const fit=spark.kind==='dance'?lively:(absorbed-lively)/2
    const pull=appetite(leisure,spark.kind,now,spark.cue)
    const reply=answers(hope,spark,now)?readiness*.34:0
    const chance=clamp(.19+.14*spark.score+.15*fit+.21*pull+reply-(resting?.23*weight:0),.05,reply?.8:.68)
    return p.rethink?.kind===spark.kind?chance*.28:chance
  }
  const pauses={
    walk:1+.35*lively+.38*dance,stretch:1+.42*lively+.4*dance,
    think:1+.5*absorbed+.32*verse,window:1-.34*lively+.24*Math.max(0,verse),
    rest:1-.36*lively,letter:1+.52*verse,read:1+.45*absorbed
  }
  if(resting){
    pauses.rest*=1+2.8*weight
    pauses.tea=1+.8*weight
    pauses.stretch*=1-.5*weight
  }else if(follow){
    if(follow==='garden')pauses.think*=1+.6*weight
    else pauses[follow]=(pauses[follow]??1)*(1+weight)
  }
  const impression=p.character?.days.at(-1)
  const lift=entry=>entry&&entry.at>=mind.since&&entry.at<=now?Math.max(0,1-(now-entry.at)/600000):0
  const feeling=.13*lift(piece)+.11*lift(impression)-.045*Math.max(0,done-1)+
    weight*(resting?-.035:p.after?.feeling==='surprise'?.09:.055)
  return {lively,absorbed,pull,pauses,interestNow,practiceNow,feeling,done,familiarSky,returning,follow,stopBias}
}

// One short detour while she still has something in mind. A thought is
// never an observation. It becomes a saved project only after she goes there.
export function pauseBefore(p,wish,goal,needs){
  const {energy,thirst,still}=needs
  if(wish.began!==null||goal==='read')return
  let id,why
  if(energy<.46){
    id='rest';why='腿有点沉。等我坐一会儿，再'
  }else if(thirst>.63){
    id='tea';why='嗓子有点干。喝两口再'
  }else if(still>.57&&wish.topic!=='roam'){
    id='stretch';why='坐久了。先舒展一下，再'
  }else if(wish.recall&&needs.interest-.5*needs.cheer>.13+.2*p.manner){
    id='letter';why=wish.recall+'先翻出信来念念，再'
  }else return
  if(goal===id)return
  const place=wish.topic==='roam'?'走一圈':wish.id==='inspect'?'去看看山茶':'去找个角度取景'
  const plant=wish.topic==='paint'&&wish.id==='inspect'?wish.motif:null
  return {id,reason:why+place+'。',topic:wish.topic,plant,at:p.now,since:p.mind.since,
    last:p.last?.at,piece:p.leisure?.days.at(-1)?.at,edit:p.state.edit}
}
export function resumePlan(p,wait,goal){
  if(!wait||!p||p.idea||wait.id!==goal||p.now<wait.at||p.now-wait.at>300000||
    dayAt(p.now)!==dayAt(wait.at)||p.mind.since!==wait.since||wait.edit!==p.state.edit||
    p.last?.at!==wait.last||p.leisure?.days.at(-1)?.at!==wait.piece||
    wait.plant&&wait.plant!==p.plant||!p.available.includes(wait.topic))return null
  return wait
}
