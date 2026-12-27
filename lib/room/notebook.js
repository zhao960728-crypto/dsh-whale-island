// Compact recipes and observations. This row can be added to a 1.2/1.3
// archive without changing either of the older, strictly validated rows.
import {dayAt} from './life.js'
import {advance,latest,motifs,practiced,validAction} from './interests.js'
import {disposition,emptyCharacter,grow,subjectFor} from './character.js'
import {emptyLeisure,finishPractice,firstDraft,preferencesFor} from './leisure.js'
import {belongs,hopeView,onPractice,onReturn} from './hope.js'

const day=86400000
const fishIds=['redcap','gold','orange']
const possible=(fish,bank)=>fishIds.includes(fish)&&
  (bank==='west'&&fish!=='gold'||bank==='east'&&fish!=='redcap')
const clearSubjects=['pond','sunrise','sunset']
const follows={pond:'rain',flower:'bud',bud:'sprout'}
const time=x=>Number.isSafeInteger(x)&&x>=0
const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&
  Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))
export const emptyNotebook=()=>({schema:1,sightings:[],cards:[]})
export function validNotebook(n){
  if(!exact(n,['schema','sightings','cards'])||n.schema!==1||!Array.isArray(n.sightings)||
     n.sightings.length>12||!Array.isArray(n.cards)||n.cards.length>12)return false
  const seen=new Set()
  for(const s of n.sightings){
    if(!exact(s,['at','fish','bank','expected','contrast'])||!time(s.at)||!possible(s.fish,s.bank)||
       s.expected!==null&&!possible(s.expected,s.bank)||
       s.contrast!==null&&(!fishIds.includes(s.contrast)||s.expected!==null)||seen.has(dayAt(s.at)))return false
    seen.add(dayAt(s.at))
  }
  return n.cards.every(c=>exact(c,['at','observed','motif','level','seed','style','fish','from'])&&
    time(c.at)&&time(c.observed)&&c.at-c.observed>=1800&&c.at-c.observed<36*3600000&&
    motifs.includes(c.motif)&&[1,2,3].includes(c.level)&&time(c.seed)&&
    ['open','gate','reed','legacy'].includes(c.style)&&
    (c.fish===null||fishIds.includes(c.fish)&&clearSubjects.includes(c.motif))&&
    (c.from===null||time(c.from)&&c.from<=c.observed&&!!follows[c.motif]))
}

export const clearWater=({weather,night})=>!night&&(weather==='sun'||weather==='cloud')
export function validCommand(event){
  if(event?.type==='practice')return (exact(event,['type','base','kind','from'])||
    exact(event,['type','base','kind','from','draft'])&&time(event.draft))&&
    time(event.base)&&time(event.from)&&['dance','verse'].includes(event.kind)
  if(!event||!Object.hasOwn(event,'fish'))return validAction(event)
  const {fish,bank,...e}=event
  return e.type==='pursuit'&&e.kind==='watch'&&possible(fish,bank)&&
    clearWater({weather:e.sky,night:e.night})&&(e.topic==='roam'||clearSubjects.includes(e.motif))&&validAction(e)
}

// A tentative guess, never a filter on what she can actually see. One
// counterexample suspends a guess, and old evidence loses its influence.
function recentDays(n,since,now){
  return n?.sightings.filter(s=>s.at>=since&&dayAt(s.at)<dayAt(now)&&
    dayAt(now)-dayAt(s.at)<14).sort((a,b)=>a.at-b.at).slice(-5)??[]
}
export function expectation(n,since,now){
  const recent=recentDays(n,since,now)
  const fish=recent.at(-1)?.fish
  if(!fish||recent.length>=3&&recent.at(-2).fish===recent.at(-3).fish&&recent.at(-2).fish!==fish)return null
  return recent.at(-2)?.fish===fish||recent.filter(s=>s.fish===fish).length>=3?fish:null
}
export function sighting(n,since,now){
  return n?.sightings.find(s=>s.at>=since&&s.at<=now&&dayAt(s.at)===dayAt(now))??null
}
export function surprise(n,since,now){
  const last=n?.sightings.filter(s=>s.at>=since&&s.at<=now&&dayAt(now)-dayAt(s.at)<7)
    .sort((a,b)=>b.at-a.at)[0]
  return last?.expected&&last.expected!==last.fish?last:null
}
export function pondPlan(n,since,now,character=null){
  if(!n||sighting(n,since,now))return null
  const other=bank=>bank==='east'?'west':'east'
  const wrong=surprise(n,since,now)
  if(wrong){
    if(disposition(character,wrong.at)<-.23)return {bank:wrong.bank,retry:true,wait:true}
    return {bank:other(wrong.bank),retry:true}
  }
  const expected=expectation(n,since,now)
  if(!expected)return null
  const recent=recentDays(n,since,now),bank=recent.at(-1).bank
  // A discovery from another bank can make her question an easy guess
  // sooner. Even a familiar spot never becomes a permanent assignment.
  const repeats=disposition(character,now)>.23?2:3
  if(recent.length>=repeats&&recent.slice(-repeats).every(s=>s.bank===bank&&s.fish===expected)){
    return {bank:other(bank),contrast:expected}
  }
  return {bank,expected}
}
export function cardFor(n,entry){
  return entry&&n?.cards.findLast(c=>c.at===entry.at&&c.observed===entry.observed&&c.motif===entry.motif)||null
}
export function pairedWith(n,card){
  if(card?.from==null)return null
  return n?.cards.findLast(c=>c.at===card.from&&c.motif===follows[card.motif])??null
}

// A question stays open through unrelated sketches. The old journal provides
// chronology when a previous edition didn't store the drawing itself.
export function unresolved(mind,n,subject,now){
  const source=follows[subject]
  if(!source)return null
  const recent=x=>x.at>=mind.since&&x.at<=now&&now-x.at<=7*day
  const records=mind.journal.filter(x=>x.topic==='paint'&&recent(x))
  const cards=n?.cards.filter(recent)??[]
  const prior=[...cards,...records].filter(c=>c.motif===source).sort((a,b)=>b.at-a.at)[0]
  if(!prior)return null
  // A day can contain several paintings. Its ordered subjects outlive
  // individual recipes, so evicting a paired drawing cannot reopen a question.
  if(cards.some(c=>c.at>=prior.at&&c.motif===subject))return null
  for(const x of records){
    const answer=x.subjects.indexOf(subject)
    if(x.at<prior.at||answer<0)continue
    if(dayAt(x.at)!==dayAt(prior.at)||answer>x.subjects.indexOf(source))return null
  }
  return prior
}

function legacy(entry,mind){
  const {at,observed,motif}=entry
  return {at,observed,motif,level:practiced(mind,'paint'),seed:observed,style:'legacy',fish:null,from:null}
}
export function makeCard(mind,n,entry,level,character=null){
  const {at,observed,motif}=entry
  const source=unresolved(mind,n,motif,observed)
  const prior=cardFor(n,source)
  const aim=!source&&subjectFor(character,n,motif,observed)
  const study=n?.cards.findLast(c=>c.motif===motif&&c.at<=observed)
  const isPlant=['sprout','bud','flower'].includes(motif)
  const style=prior&&prior.style!=='legacy'?prior.style:isPlant||!study?'open':
    study.style==='gate'?'reed':study.style==='reed'?'open':'gate'
  const fish=clearSubjects.includes(motif)?sighting(n,mind.since,observed)?.fish??null:null
  return {at,observed,motif,level,style:aim?.style??style,seed:prior?.seed??aim?.source.seed??observed,fish,from:prior?.at??null}
}
export function advanceRoom(state,mind,notebook,event,now=Date.now(),character=null,leisure=null,hope=null,draft=null){
  if(!validCommand(event))throw new TypeError('无效的水院动作')
  if(event.type==='practice'){
    const active=belongs(draft,hope)&&hopeView(hope,leisure,now)
    const result=finishPractice(state,mind,character,leisure,event,now,active?draft:null)
    if(result.state!==state){
      hope=onPractice(hope,result.leisure,now)
      if(!belongs(draft,hope)||event.kind===draft.kind)draft=null
    }
    return {...result,notebook,character,hope,draft}
  }
  const {fish,bank,...action}=event
  const result=advance(state,mind,action,now)
  const output=()=>({...result,notebook,...character&&{character},...leisure&&{leisure,hope,draft}})
  if(result.state===state)return output()
  if(action.type==='reset'||action.type==='forget'){
    if(character)character=emptyCharacter(result.mind.since)
    if(leisure)leisure=emptyLeisure(result.mind.since)
    hope=null
    draft=null
  }
  if(action.type==='reset')notebook=emptyNotebook()
  if(action.type==='forget')notebook={...notebook,sightings:[]}
  if(fish&&!notebook.sightings.some(s=>dayAt(s.at)===dayAt(now))){
    const plan=pondPlan(notebook,mind.since,now,character)
    const match=plan?.bank===bank?plan:null
    const seen={at:now,fish,bank,expected:match?.expected??null,contrast:match?.contrast??null}
    notebook={...notebook,sightings:[...notebook.sightings.slice(-11),seen]}
  }
  let fulfilled=false
  if(action.type==='pursuit'&&action.kind==='work'){
    const old=latest(mind,'paint')
    const cards=notebook.cards.slice()
    // A 1.3 client might have completed the last drawing between two 1.4 saves.
    if(old&&!cardFor(notebook,old))cards.push(legacy(old,mind))
    const entry=latest(result.mind,'paint')
    const card=makeCard(mind,{...notebook,cards},entry,practiced(result.mind,'paint'),character)
    const source=cards.find(c=>c.at===character?.wish?.from)
    fulfilled=!!source&&character.wish.finished===null&&card.from===null&&card.seed===source.seed&&
      !!subjectFor(character,notebook,entry.motif,entry.observed)
    cards.push(card)
    if(cards.length>12){
      const keep=new Set([card,pairedWith({cards},card)])
      if(source&&(fulfilled||character.wish.finished===null&&now-source.at<=7*day))keep.add(source)
      for(const target of Object.keys(follows)){
        const pending=unresolved(result.mind,{cards},target,now)
        if(pending)keep.add(cardFor({cards},pending))
      }
      while(cards.length>12)cards.splice(cards.findIndex(c=>!keep.has(c)),1)
    }
    notebook={...notebook,cards}
  }
  if(action.type==='pursuit'&&action.began!==null){
    const entry=result.mind.journal.at(-1)
    if(character)character=grow(character,result.mind,notebook,entry,fulfilled)
    if(leisure){
      hope=onReturn(hope,leisure,entry,preferencesFor(result.mind,leisure,now))
      if(!belongs(draft,hope))draft=firstDraft(hopeView(hope,leisure,now),result.mind,character,leisure,now)
    }
  }
  return output()
}
