// A private line of activity alongside the shared bookmark. A single unfinished
// observation can travel between windows. Only the host supplies dates.
import {applyEvent,dayAt,validEvent} from './life.js'
import {partOfDay,rhythm} from './rhythm.js'
import {disposition,intention} from './character.js'
import {inspiration,manner,preferencesFor,reconsider} from './leisure.js'
import {aftermath,belongs,hopeView,matches} from './hope.js'
export {partOfDay,ritual,favoriteView} from './rhythm.js'

export const topics=['paint','garden','roam']
const plantStudies=['sprout','bud','flower']
export const motifs=['pond','mist','rain','snow','sunrise','sunset','lamp',...plantStudies]
const finishes={paint:['work'],garden:['water','prune'],roam:['watch','window']}
const beginnings={paint:['watch','window','inspect'],garden:['inspect'],roam:['stretch']}
const span=36*3600000
const integer=n=>Number.isSafeInteger(n)&&n>=0
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k))
const described=x=>topics.includes(x.topic)&&motifs.includes(x.motif)&&integer(x.at)&&
  (x.topic==='paint'||!plantStudies.includes(x.motif))
export const emptyInterests=()=>({schema:1,idea:null,journal:[],watered:0,since:0})
export function validInterests(m){
  if(!shape(m,['schema','idea','journal','watered','since'])||m.schema!==1||
     !integer(m.watered)||!integer(m.since)||!Array.isArray(m.journal)||m.journal.length>24)return false
  if(m.idea!==null&&(!shape(m.idea,['topic','motif','at'])||!described(m.idea)))return false
  const used=new Set(),counts={paint:0,garden:0,roam:0}
  return m.journal.every(x=>{
    const fields=['topic','motif','at','times','kind','observed']
    if(x?.topic==='paint'){
      fields.push('subjects')
      if(!Array.isArray(x.subjects)||x.subjects.length>motifs.length||x.subjects.at(-1)!==x.motif||
         !x.subjects.every((v,i)=>motifs.includes(v)&&x.subjects.indexOf(v)===i))return false
    }
    if(x?.topic==='roam'){
      fields.push('choice')
      const v=x.choice
      if(v!==null&&(!shape(v,['at','kind'])||!integer(v.at)||v.at>x.at||
        dayAt(v.at)!==dayAt(x.at)||!finishes.roam.includes(v.kind)))return false
    }
    if(!shape(x,fields)||!described(x)||!Array.isArray(x.times)||!x.times.length||x.times.length>3||
       !x.times.every(t=>integer(t)&&t<=x.at&&dayAt(t)===dayAt(x.at))||
       new Set(x.times.map(partOfDay)).size!==x.times.length||!integer(x.observed)||
       x.at-x.observed<1800||x.at-x.observed>=span||!finishes[x.topic].includes(x.kind)||++counts[x.topic]>8)return false
    const id=x.topic+dayAt(x.at)
    if(used.has(id))return false
    used.add(id)
    return true
  })
}
export function validAction(e){
  if(e?.type!=='pursuit')return validEvent(e)
  if(!shape(e,['type','base','topic','motif','began','kind','sky','night','needs'])||
    !integer(e.base)||!topics.includes(e.topic)||!motifs.includes(e.motif)||typeof e.night!=='boolean'||
    !(e.began===null?beginnings[e.topic].includes(e.kind):integer(e.began)&&finishes[e.topic].includes(e.kind)))return false
  const plant=plantStudies.includes(e.motif)
  if(plant&&e.topic!=='paint')return false
  if(e.topic==='paint'&&e.began===null&&plant!==(e.kind==='inspect'))return false
  return validEvent({type:'own',kind:'think',sky:e.sky,needs:e.needs,base:e.base})
}

export function motifFor({weather,night,dawn,dusk}){
  if(weather==='snow')return 'snow'
  if(weather==='rain'||weather==='storm')return 'rain'
  if(weather==='mist')return 'mist'
  if(dusk)return 'sunset'
  if(dawn)return 'sunrise'
  return night?'lamp':'pond'
}
export const indoors=({weather,night})=>!!night||['rain','storm','snow'].includes(weather)
export function activeIdea(m,now){
  const idea=m.idea
  return idea&&now>=idea.at&&now-idea.at<span?idea:null
}
export const practiced=(mind,topic)=>Math.min(3,mind.journal.filter(x=>x.topic===topic).length)
export const latest=(m,topic)=>m.journal.findLast(x=>x.topic===topic)
export function plantSubject(m,now,approach=0){
  const plant=latest(m,'garden')
  if(!plant||now<plant.at||now-plant.at+approach>=span)return null
  const subject=plantStudies[practiced(m,'garden')-1]
  if(m.journal.some(x=>x.subjects?.includes(subject)))return null
  return subject
}
export function canWater(m,state,now,info){
  if(indoors(info)||m.watered&&(dayAt(m.watered)===dayAt(now)||now-m.watered<18*3600000))return false
  if(state.own?.kind==='water'&&now-state.own.at<18*3600000)return false
  return !state.days.some(d=>d.day===dayAt(now)&&d.shared.includes('water'))
}

function availableTopics(mind,now){
  return topics.filter(k=>{
    const prior=latest(mind,k)
    if(!prior)return true
    if(k==='garden')return dayAt(prior.at)<dayAt(now)
    return now-prior.at>=(k==='paint'?300000:540000)
  })
}
export function profile(mind,state,now,notebook=null,character=null,leisure=null,hope=null,draft=null){
  const pattern=rhythm(mind,now,notebook)
  const lean=disposition(character,now),voice=manner(character,leisure,now,lean)
  const view=hopeView(hope,leisure,now)
  const held=belongs(draft,hope)&&draft.at<=now&&matches(draft,view)?draft:null
  const taste=preferencesFor(mind,leisure,now)
  const rethink=reconsider(mind,leisure,view,held,now)
  return {mind,state,now,notebook,pattern,character,lean,taste,rethink,
    leisure,manner:voice,spark:inspiration(mind,character,leisure,now,voice,held),hope:view,
    draft:held,after:aftermath(hope,leisure,mind,now,state.own),
    intention:intention(character,notebook,now),last:mind.journal.at(-1),available:availableTopics(mind,now),
    idea:activeIdea(mind,now),ritual:pattern.opening.habit,view:pattern.place.habit,
    // Allow time to cross the room, put down a prop and take a good look.
    plant:plantSubject(mind,now,30000),art:latest(mind,'paint')}
}

// 'pursuit' is background work, never a vote about the person or a manual
// edit. Check the observation identity as well as the normal save revision.
export function advance(state,mind,e,now=Date.now()){
  if(!validAction(e))throw new TypeError('无效的水院动作')
  if(e.type!=='pursuit'){
    const result=applyEvent(state,e,now)
    if(result.state!==state){
      if(e.type==='reset')mind=emptyInterests()
      else if(e.type==='forget')mind={...mind,since:now+1}
      else if(e.kind==='water')mind={...mind,watered:now}
    }
    return {...result,mind}
  }
  const reject=()=>({state,mind,conflict:true,now})
  if(e.base!==state.version)return reject()
  const idea=activeIdea(mind,now)
  const {topic,motif,kind}=e
  const info={weather:e.sky,night:e.night}
  if(kind==='watch'&&indoors(info))return reject()
  let updated
  if(e.began===null){
    const last=mind.journal.at(-1),art=latest(mind,'paint')
    if(idea||!availableTopics(mind,now).includes(topic)||last&&now-last.at<26000)return reject()
    if(topic==='paint'&&kind==='inspect'&&motif!==plantSubject(mind,now))return reject()
    if(topic==='paint'&&art&&dayAt(art.at)===dayAt(now)&&art.subjects.includes(motif))return reject()
    updated={...mind,idea:{topic,motif,at:now}}
  }else{
    if(!idea||idea.at!==e.began||idea.topic!==topic||idea.motif!==motif||now-e.began<1800)return reject()
    if(kind==='water'&&!canWater(mind,state,now,info))return reject()
    const existing=mind.journal.find(x=>x.topic===topic&&dayAt(x.at)===dayAt(now))
    const times=(existing?.times||[]).filter(t=>t>=mind.since)
    if(!times.some(t=>partOfDay(t)===partOfDay(now)))times.push(now)
    const entry={topic,motif:topic==='roam'?motifFor(info):motif,kind,observed:idea.at,at:now,times}
    if(topic==='paint')entry.subjects=[...new Set([...(existing?.subjects||[]),motif])]
    if(topic==='roam'){
      // Keep the first voluntary stop. A later walk or taking shelter must
      // not rewrite which place she freely chose earlier in the day.
      const prior=existing?.choice
      const shelter=indoors(info)||kind==='window'&&['rain','snow','lamp'].includes(idea.motif)
      const resumed=dayAt(idea.at)!==dayAt(now)||now-idea.at>=300000
      entry.choice=prior&&prior.at>=mind.since?prior:shelter||resumed||idea.at<mind.since?null:{kind,at:now}
    }
    const journal=mind.journal.filter(x=>x!==existing)
    journal.push(entry)
    // Keep at most eight distinct dates per pursuit, including her latest work.
    if(journal.filter(x=>x.topic===topic).length>8)journal.splice(journal.findIndex(x=>x.topic===topic),1)
    updated={...mind,idea:null,journal,watered:kind==='water'?now:mind.watered}
  }
  const next={...state,version:state.version+1}
  if(validEvent({type:'own',kind,base:e.base,sky:e.sky,needs:e.needs})){
    next.own={at:now,kind,sky:e.sky,needs:e.needs.slice()}
  }
  return {state:next,mind:updated,conflict:false,now}
}
