import {dayAt} from './life.js'

// Keep one thread across visits. The sentence and the gesture already
// exist in leisure. Hold their identities, never a second copy or a task list.
const age=(now,then)=>dayAt(now)-dayAt(then)
const time=t=>Number.isSafeInteger(t)&&t>=0
const fields=['schema','since','source','began','aim','changed','finished']
const subject=x=>x.kind==='dance'?'dance':['pane','mist','dusk'].includes(x.cue)?'window':'garden'
const find=(leisure,at)=>leisure.days.find(x=>x.at===at)
const later=(at,start)=>time(at)&&age(at,start)>=2
const fresh=(piece,start,now)=>piece.from>start&&age(piece.from,start)>0&&age(now,start)>=2
const fits=(source,aim,piece)=>subject(piece)===aim&&piece.cue!==source.cue

function turningPoint(h,source,piece,leisure){
  if(!fresh(piece,h.began,piece.at)||subject(piece)===h.aim)return false
  if(subject(piece)!==subject(source))return true
  // One more line on a familiar subject is just a detour. Two later
  // attempts about another detail can make her want to stay with it.
  const prior=leisure.days.findLast(x=>x.at<piece.at)
  return source.kind==='verse'&&piece.cue!==source.cue&&prior&&
    age(prior.from,h.began)>0&&fits(source,subject(source),prior)
}

export function validHope(h,leisure){
  if(!h||typeof h!=='object'||Array.isArray(h)||Object.keys(h).length!==fields.length||
    !fields.every(k=>Object.hasOwn(h,k))||h.schema!==1||!time(h.since)||!time(h.source)||h.source<h.since||
    !time(h.began)||age(h.began,h.source)<1||age(h.began,h.source)>7||
    !['window','garden','dance'].includes(h.aim)||
    h.changed!==null&&!later(h.changed,h.began)||
    h.finished!==null&&!later(h.finished,h.changed??h.began)||
    age(h.finished??h.changed??h.began,h.source)>=21)return false
  if(!leisure)return true
  const source=find(leisure,h.source),change=find(leisure,h.changed),answer=find(leisure,h.finished)
  if(h.since!==leisure.since||!source||subject(source)===h.aim)return false
  if(h.changed!==null&&(!change||!turningPoint(h,source,change,leisure)))return false
  return h.finished===null||!!answer&&fresh(answer,h.changed??h.began,answer.at)&&
    fits(source,change?subject(change):h.aim,answer)
}

// A clock change or a read can hide an old thought, never revise it.
export function hopeView(h,leisure,now){
  if(!leisure||!validHope(h,leisure)||now<(h.finished??h.changed??h.began)||
    age(now,h.source)>=21||h.finished!==null&&age(now,h.finished)>=3)return null
  const source=find(leisure,h.source),changed=find(leisure,h.changed)
  const aim=changed?subject(changed):h.aim
  return {source,began:h.began,original:h.aim,aim,staying:aim===subject(source),
    changed:changed??null,answer:find(leisure,h.finished)??null}
}

// A small inclination can colour an ordinary walk long before she has
// enough reason to recognise a favourite or form an idea around it.
export function favourite(taste,kind){
  const pull=taste?.[kind]
  if(!(Math.abs(pull)>.32))return null
  return pull<0?'window':kind==='dance'?'watch':'garden'
}

// Only a real return to the place or movement can leave something open.
// Resuming yesterday's walk, taking shelter and manual visits do not count.
export function onReturn(h,leisure,entry,taste){
  const source=leisure?.days.at(-1)
  if(!source||age(entry.at,source.at)<1||age(entry.at,source.at)>7||
    entry.observed<leisure.since||age(entry.at,entry.observed)!==0||entry.at-entry.observed>=300000)return h
  if(h&&(entry.at<(h.finished??h.changed??h.began)||hopeView(h,leisure,entry.at)||
    source.at<=(h.finished??h.changed??h.source)))return h
  const place=subject(source)
  // Let a satisfying ending stand on its own. Another practice is still
  // welcome, but returning to it need not immediately start another thread.
  if(h?.finished!=null&&age(entry.at,h.finished)<7&&age(entry.at,h.source)<21){
    const end=hopeView(h,leisure,h.finished)
    if(end&&(responseTo(end).next==='rest'||place===end.aim||source.cue===end.source.cue))return h
  }
  if(place==='garden'?entry.topic!=='garden':
    entry.topic!=='roam'||entry.choice?.at!==entry.at||place==='window'&&entry.kind!=='window')return h
  // The preceding experiment can colour what she wants next. Decide on
  // this return, before that older trace rolls out of the journal.
  const prior=leisure.days.at(-2)
  const old=prior&&age(entry.at,prior.at)<21?prior:null
  let aim
  if(place==='dance'){
    aim=old?.kind==='verse'?subject(old):entry.kind==='window'?'garden':'window'
    // Sometimes the place where words came easily matters more than the
    // last subject. Leave a repeated route open to a different experiment.
    if(old?.kind==='verse')aim=favourite(taste,'verse')??aim
  }else{
    const beat=old?.kind==='dance'&&old.form===2
    aim=beat||source.form===2?'dance':place==='window'?'garden':'window'
    if(old?.kind==='verse'&&subject(old)===place&&favourite(taste,'dance'))aim='dance'
  }
  return {schema:1,since:leisure.since,source:source.at,began:entry.at,aim,changed:null,finished:null}
}

export function answers(hope,piece,now){
  return !!hope&&!hope.answer&&!!piece&&fresh(piece,hope.changed?.at??hope.began,now)&&fits(hope.source,hope.aim,piece)
}

// The first detail belongs to one direction of one thought. Old rooms can
// still change direction or finish it. Never transplant a draft across that
// boundary, even if the new thought happens to be about the same place.
const draftKeys=['schema','since','source','start','at','kind','cue','form']
export function validDraft(d){
  return !!d&&typeof d==='object'&&!Array.isArray(d)&&Object.keys(d).length===draftKeys.length&&
    draftKeys.every(k=>Object.hasOwn(d,k))&&d.schema===1&&time(d.since)&&time(d.source)&&d.source>=d.since&&
    time(d.start)&&age(d.start,d.source)>0&&time(d.at)&&age(d.at,d.start)>0&&age(d.at,d.source)<21&&
    [0,1,2].includes(d.form)&&(d.kind==='dance'?['window','path'].includes(d.cue):
      d.kind==='verse'&&['leaf','bud','bloom','drop','shade','mist','dusk','pane'].includes(d.cue))
}
export function belongs(d,h){
  return !!d&&h?.finished===null&&d.since===h.since&&d.source===h.source&&d.start===(h.changed??h.began)
}
export function matches(d,view){
  return !!view&&!view.answer&&fits(view.source,view.aim,d)
}
export function consistentDraft(d,h,leisure,mind){
  if(!validDraft(d)||!belongs(d,h)||!matches(d,hopeView(h,leisure,d.at)))return false
  if(leisure.days.some(x=>dayAt(x.at)===dayAt(d.at)&&x.at<=d.at||
    x.kind===d.kind&&(x.at>d.at||d.kind==='verse'&&age(d.at,x.at)<21&&x.cue===d.cue&&x.form===d.form)))return false
  // Check the original stop while that day is still in the rolling journal.
  // Its weather may have changed on a second lap, its first free choice cannot.
  const garden=subject(d)==='garden'
  const past=mind.journal.filter(x=>x.topic===(garden?'garden':'roam'))
  const entry=past.find(x=>age(x.at,d.at)===0)
  if(!entry)return past.length===8&&past.every(x=>x.at>d.at)
  if(!garden)return entry.choice?.at===d.at&&entry.choice.kind===(d.cue==='path'?'watch':'window')
  return entry.at===d.at&&entry.observed>=d.since&&age(d.at,entry.observed)===0&&d.at-entry.observed<300000
}

// The ending is a reading of the finished pair, fixed at completion.
// Only its influence changes. A newer pursuit can answer the little
// question in the letter without starting another long-lived hope.
function responseTo({answer,aim,staying,changed,source,began}){
  const long=age(answer.at,began)>=8
  const feeling=long?'relief':staying?'enough':changed?'surprise':
    answer.form===0?'quiet':source.kind==='dance'||aim==='dance'?'rhythm':'curious'
  const rest=['enough','quiet','relief'].includes(feeling)
  const next=rest?'rest':aim==='dance'?(answer.cue==='path'?'window':'watch'):
    aim==='garden'?'window':'garden'
  return {answer,feeling,next}
}
export function aftermath(h,leisure,mind,now,own){
  if(h?.finished==null||now<h.finished||age(now,h.finished)>=7||age(now,h.source)>=21)return null
  const end=hopeView(h,leisure,h.finished)
  if(!end)return null
  const {answer,feeling,next}=responseTo(end)
  const later=t=>t>answer.at&&t<=now
  const visits=mind.journal.filter(x=>later(x.at))
  const found=visits.find(x=>next==='garden'?x.topic==='garden'&&later(x.observed)&&
    x.at-x.observed<300000&&age(x.at,x.observed)===0:x.choice?.kind===next&&later(x.choice.at))
  const met=found?.choice?.at??found?.at
  const tried=met!=null
  const work=leisure.days.filter(x=>later(x.at)).length
  const settled=next==='rest'&&own&&later(own.at)
  const weight=(1-age(now,answer.at)/7)*.74**visits.length*.44**work*(tried?.18:settled?.35:1)
  return {answer,feeling,next,weight,tried,met}
}

// Completing a different experiment can change her mind once. The very
// thing that changed it cannot also be the answer to the new question.
export function onPractice(h,leisure,now){
  const hope=hopeView(h,leisure,now)
  if(!hope||hope.answer)return h&&age(now,h.source)>=21?null:h
  const piece=leisure.days.at(-1)
  if(answers(hope,piece,now))return {...h,finished:piece.at}
  if(!hope.changed&&turningPoint(h,hope.source,piece,leisure))return {...h,changed:piece.at}
  return h
}
