import {afterthought,nextPursuit,thought} from './wishes.js'
import {motifFor,practiced} from './interests.js'
import {cardFor} from './notebook.js'
import {practiceLength} from './leisure.js'
import {answers} from './hope.js'
import {everyday,invitation,phrasing,usualVoice} from './voice.js'
import {outlook,pauseBefore,resumePlan} from './plans.js'

// The scene clock, weather and movement drive spontaneous actions.
const moodDynamics={
  calm:{tailFreq:1,tailAmp:1,breathFreq:1,breathAmp:1,earFreq:1,earAmp:.32},
  happy:{tailFreq:1.32,tailAmp:1.34,breathFreq:1.12,breathAmp:1.08,earFreq:1.35,earAmp:.88},
  tired:{tailFreq:.52,tailAmp:.48,breathFreq:.72,breathAmp:1.14,earFreq:.6,earAmp:.1},
  focused:{tailFreq:.84,tailAmp:.75,breathFreq:.94,breathAmp:.9,earFreq:.9,earAmp:.24}
}
export function moodMotion(mood){
  return Object.hasOwn(moodDynamics,mood)?moodDynamics[mood]:moodDynamics.calm
}
const clamp=n=>Math.min(1,Math.max(0,n))
const length={read:[12,26],work:[10,21],letter:[7,14],rest:[12,24],sleep:[48,105],water:[7,9],
  tea:[8,14],think:[5,11],stretch:[4.6,6],wave:[2.1,3.8],welcome:[2,4],bow:[3.2,4.1],watch:[8,18],window:[8,16],walk:[1.8,4.8]}
const basic={tea:'想喝一口茶',read:'想翻几页书',work:'整理今天的思路',letter:'想看看信笺',water:'去照看盆栽',
  think:'想理一理头绪',rest:'坐下来歇歇',sleep:'准备入睡',watch:'去院里透透气',window:'看看窗外',stretch:'活动一下肩膀',
  wave:'和你打个招呼',welcome:'给你指指路',bow:'向你问好',walk:'在屋里走走'}
const weatherShelter=new Set(['rain','storm','snow'])
export function sheltered(info){
  return Boolean(info.night||weatherShelter.has(info.weather))
}
function bedtime(info){
  return Number.isFinite(info.hour)?info.hour>=22.75||info.hour<6:!!info.night
}
export function createDirector(random=Math.random,preferences=()=>null){
  const used=new Map(),recent=[]
  let energy=.68,thirst=.24,still=0,cheer=.51,interest=.38
  let mood='calm',lastWater=-Infinity,clock=0
  let previousSleep=false,lightChange=false
  let living=false,wait=null,feeling=0,reviewed=null
  // A lap may end looking out or thinking. Remember both the trip and
  // how she stopped, but only once she actually got there.
  function remember(id,pose=id){
    used.set(id,clock)
    used.set(pose,clock)
    recent.push({id,pose})
    if(recent.length>3)recent.shift()
  }
  const lately=id=>recent.some(entry=>entry.id===id||entry.pose===id)
  function restore(saved,now,info){
    wait=null
    feeling=0
    if(!saved){
      used.clear()
      reviewed=null
      recent.length=0
      lastWater=-Infinity
      energy=.68;thirst=.24;interest=.38;cheer=.51;still=0
      return
    }
    if(now<saved.at)return
    const hours=(now-saved.at)/3600000
    // Only real, settled activity can be resumed. Time away relaxes needs
    // toward baseline and never counts as an additional experience.
    const mix=(index,base)=>base+(saved.needs[index]/100-base)*Math.exp(-hours/3)
    energy=mix(0,.77);thirst=mix(1,.26);interest=mix(2,.42);cheer=mix(3,.54)
    if(hours<.15){
      remember(saved.kind)
      if(saved.kind==='water')lastWater=clock-(now-saved.at)/1000
    }
    // A short switch between entrances can continue a quiet activity.
    // Never water twice or carry an outdoor plan into a storm.
    if(!info||now-saved.at>=90000||saved.kind==='water'||
       (saved.kind==='sleep')!==bedtime(info)||saved.kind==='watch'&&sheltered(info))return
    return plan(saved.kind)
  }
  const needs=()=>[energy,thirst,interest,cheer].map(x=>Math.round(x*100))
  function sense(dt,info,pose,settled,review,goal=pose){
    clock+=dt
    const awake=Number.isFinite(info.hour)&&info.hour>=6&&info.hour<10
    const quiet=bedtime(info)
    lightChange=quiet!==previousSleep
    previousSleep=quiet
    const resting=settled&&(pose==='rest'||pose==='sleep')
    const working=settled&&['think','read','work'].includes(pose)
    const moving=pose==='walk'||pose==='stretch'
    energy=clamp(energy+dt*(resting?.028:working?-.007:moving?-.004:awake?.001:-.0017)*(living?.58:1))
    const drying=moving?.0026:resting?.0006:working?.0017:.0011
    thirst=clamp(thirst+dt*(settled&&pose==='tea'?-.16:living?drying:.0055))
    still=clamp(still+dt*(moving?-.1:working?.019:.003))
    interest=clamp(interest+dt*(working?-.056:.005))
    if(settled&&pose==='water')lastWater=clock
    if(settled&&pose==='work'&&review&&reviewed?.item!==review){
      reviewed={item:review,light:motifFor(info)}
    }
    if(settled&&goal!==recent.at(-1)?.id)remember(goal,pose)
    const target=(info.weather==='sun'?.62:.49)+feeling
    cheer=clamp(cheer+(target-cheer)*(1-Math.exp(-dt/(living?38:15)))+
      dt*(resting||pose==='tea'||pose==='window'||pose==='watch'?.0024:working?-.0016:0))
    mood=quiet||energy<.24?'tired':cheer>.66?'happy':interest>.78?'focused':'calm'
  }
  function plan(id,reason=basic[id]){
    const [min,max]=length[id]||[4,8]
    const pace=({tired:.82,happy:1.025})[mood]||1
    return {id,reason,dwell:min+random()*(max-min),pace:pace*(.94+.09*random()),variation:random()*6.283}
  }
  function priority(info,goal){
    if(bedtime(info)){
      wait=null
      if(goal!=='sleep')return plan('sleep','夜深了，该睡了')
      return null
    }
    if(goal==='watch'&&sheltered(info))return plan('window',info.night?'天黑了，回屋看看':'回屋避一避天气')
    if(goal==='sleep'&&(lightChange||!bedtime(info)&&info.hour<10))return plan('stretch','醒了，先伸个懒腰')
    return null
  }
  function choose(info,goal,available){
    const free=!available
    available??=Object.keys(length)
    const wet=weatherShelter.has(info.weather)
    const morning=info.hour>=6&&info.hour<10,noon=info.hour>=12&&info.hour<14
    const dusk=info.dusk||info.night,high=mood==='happy'
    const quiet=mood==='tired',study=mood==='focused'
    const familiar=preferences()
    living=!!familiar?.personal
    const place=free&&living&&!sheltered(info)?familiar.personal.pattern?.place:null
    const linger=id=>place?.kind===id?place.pull:0
    const person=free&&living?familiar.personal:null
    const character=person?.manner??person?.lean??0
    const needs={tired:quiet,energy,cheer,interest,thirst,still}
    const day=person&&outlook(person,info,needs)
    const pace=next=>{
      if(person){
        next.pace*=1+.09*character+.075*day.lively
        next.expression=day.lively
      }
      return next
    }
    const memory=free&&familiar?.personal?.intention?.source
    if(free&&living){
      const resume=resumePlan(person,wait,goal)
      wait=null
      feeling=day.feeling
      const urgent=energy<.24&&goal!=='rest'?'rest':thirst>(resume?.63:.86)&&goal!=='tea'?'tea':null
      if(urgent){
        const next=plan(urgent,urgent==='rest'?'有点累，歇好了再接着做。':'先润润嗓子，等会儿再去。')
        if(resume){
          wait={...resume,id:urgent}
          next.later=wait
        }
        return next
      }
      // A diversion can take the place of a quiet pause. It never splits
      // an unfinished activity or comes at the expense of rest or sleep.
      const spark=person.spark
      if(spark&&!resume&&!person.idea&&goal!=='read'&&!quiet&&!bedtime(info)&&thirst<.72&&energy>.34){
        const id=spark.kind==='dance'?'stretch':'letter'
        const justNow=person.last?.at===spark.from&&person.now-spark.from<26000
        const pause=goal==='think'||goal==='rest'||goal==='welcome'
        const reply=answers(person.hope,spark,person.now)
        // A half-line can survive a missed pause. When she is free again,
        // she can take it to the letter directly after a walk or a cup of tea.
        const continuing=reply&&person.draft&&['tea','window','watch','prune','water','work'].includes(goal)
        const room=justNow||continuing||pause&&(reply||!person.intention&&(!person.ritual||person.pattern.started))
        if(room&&id!==goal&&random()<day.practiceNow(spark)){
          const phrase=phrasing(person)
          const next=plan(id,invitation(person,phrase))
          next.practice=spark
          next.pauseAt=phrase?.pause
          next.dwell=practiceLength(spark)+1.4
          return pace(next)
        }
      }
      const wish=nextPursuit(person,info,{...needs,day,resume},goal,random)
      if(wish){
        const pending=wish.began!==null
        const ready=pending||resume||!person.last&&!person.state.own||random()<day.interestNow(wish)
        if(ready&&(pending||wish.id!==goal||!person.last)){
          if(!resume&&!pending)wait=pauseBefore(person,wish,goal,needs)
          if(wait){
            const pause=plan(wait.id,wait.reason)
            pause.later=wait
            return pace(pause)
          }
          const next=plan(wish.id,wish.reason)
          next.wish=wish
          next.dwell=!pending?7+random()*3:wish.topic==='paint'?18+random()*12:11+random()*5
          if(wish.topic==='roam')next.dwell*=1+.5*linger(wish.id)
          if(wish.id==='watch'||wish.id==='inspect')next.dwell*=1+.35*Math.max(0,-character)
          if(pending)next.dwell*=1+(wish.topic==='paint'?day.absorbed*.15:-day.lively*.11)
          return pace(next)
        }
      }
    }
    const rain=info.weather==='rain'||info.weather==='storm'
    const together=rain&&familiar?.rain||familiar?.preferred
    const options=[]
    for(const id of available){
      if(id===goal||lately(id)||id==='sleep'&&!bedtime(info)||
        id==='watch'&&sheltered(info)||id==='water'&&(familiar?.personal||clock-lastWater<180||wet||info.night))continue
      const since=clock-(used.get(id)??0)
      // Once she has actually looked back at a picture, give her a
      // reason to take it out again: a new drawing or a change of light.
      if(id==='work'&&person?.art&&reviewed&&reviewed.item.at===(memory||person.art).at&&
         reviewed.light===motifFor(info))continue
      // Greetings have a recipient. In a quiet room she can settle into an
      // activity instead of making repeated introductory gestures.
      if(free&&living&&(id==='welcome'||id==='bow'||id==='wave'&&(!high||since<750)||
          id==='tea'&&thirst<.45&&!together||id==='stretch'&&still<.25||
          id==='letter'&&since<340||id==='read'&&since<185&&!familiar.preferred))continue
      let weight=1,reason=basic[id]
      switch(id){
        case 'work':
          weight=study?6:1+interest
          if(familiar?.personal?.art&&free){
            reason=memory?thought(familiar.personal):afterthought(familiar.personal.art)
            weight+=(memory?3.5:2)*(1-.4*character)
          }
          break
        case 'read':
          weight=1+4*interest+(wet?4:0)+(study?6:0)+(dusk?2:0)
          if(wet)reason=info.weather==='snow'?'雪天，正好读几页':'下雨天，正好读几页'
          else if(dusk)reason='灯下读几页书'
          break
        case 'letter':weight=1.5+(dusk?2:0);break
        case 'think':weight=study?5:1.4;break
        case 'tea':
          weight=1+9*thirst+(wet?6:0)+(quiet?4:0)
          if(wet)reason='天气凉，喝口热茶'
          else if(thirst>.55)reason='有些口渴了'
          break
        case 'watch':
          weight=2+(info.weather==='sun'?5:0)+(info.dusk||info.dawn?10:0)+(high?3:0)
          if(info.dusk)reason='去看一会儿落日'
          else if(info.dawn)reason='看看清晨的水院'
          else if(info.weather==='sun')reason='趁天晴去院里走走'
          break
        case 'window':
          weight=1+(wet?9:0)+(info.weather==='mist'?5:0)+(quiet?2:0)
          if(wet)reason=info.weather==='snow'?'到窗前看雪':'到窗边听听雨'
          else if(info.weather==='mist')reason='窗外起了薄雾'
          else if(quiet)reason='在窗边静静歇会儿'
          break
        case 'water':weight=morning?7:1.6;break
        case 'rest':
          weight=1+7*(1-energy)+(noon?7:0)+(quiet?8:0)
          if(noon)reason='午后小憩一会儿'
          else if(energy<.36)reason='忙了一阵，歇一歇'
          break
        case 'stretch':
          weight=1+still*7+(morning?6:0)
          if(morning)reason='早起活动一下'
          break
        case 'wave':case 'welcome':case 'bow':weight=high?5:quiet?.32:1;break
        case 'walk':weight=1+still*4+(high?3:0);break
        case 'sleep':weight=18;break
      }
      if(familiar?.personal&&(id==='tea'&&thirst<.5||id==='read'))weight*=.6
      // A favourite spot can also draw her back between projects. Quiet
      // visits never count as extra choices in the personal journal.
      if(place&&(id==='watch'||id==='window')){
        if(info.weather==='sun'&&!info.dusk&&!info.dawn)weight+=id==='window'?1.5:-2
        weight*=1+1.65*linger(id)
      }
      if(id==='walk')weight*=1+.6*character
      if(id==='think'||id==='window')weight*=1-.42*character
      if(id==='stretch')weight*=1+.35*character
      if(familiar?.favorite?.[id])weight*=1+familiar.favorite[id]*.16
      if(id===together&&!quiet){
        if(goal==='read'){
          weight+=48
          reason=id==='tea'?'读到这里，陪你喝杯茶':rain?'合上书，陪你听听雨':'读完了，陪你去窗边看看'
        }else if(rain&&familiar.rain){
          weight+=9
          reason=id==='tea'?'又下雨了，给你留一杯茶':'我们常在窗边听雨'
        }
      }
      // Unattended interests rise gradually. This is a weighted draw,
      // not an ordered itinerary or a frame-by-frame roll of the dice.
      weight*=.55+Math.min(4,since/75)
      if(since>240)weight+=living?Math.min(11,(since-240)*.08):Math.min(120,(since-240)*1.6)
      if(day)weight*=Math.max(.2,day.pauses[id]??1)
      options.push({id,reason,weight})
    }
    let pick=random()*options.reduce((n,c)=>n+c.weight,0)
    const choice=options.find(c=>(pick-=c.weight)<=0)||options.at(-1)
    const decision=choice?plan(choice.id,choice.reason):plan('think')
    if(free&&living){
      // A short look is enough at first. Later she stays longer by the
      // window or with a drawing, and a long rest actually restores her.
      if(decision.id==='walk'){
        const last=recent.findLast(entry=>entry.pose==='watch'||entry.pose==='think')
        const inward=last?last.pose==='watch':day.absorbed>day.lively
        decision.stop=inward?'think':'watch'
      }
      if(['watch','window','work','rest','think'].includes(decision.id)){
        // The more she has already done, the more time she can give to
        // an ordinary pause. A return visit doesn't restart the morning.
        const ease=Math.min(1.35,day.done*.26+clock/480)
        decision.dwell*=1.18+ease*(.62+random()*1.45)
        decision.dwell*=1+.45*linger(decision.id)
        if(['think','window','rest'].includes(decision.id))decision.dwell*=1-.28*character
        if(decision.id==='rest')decision.dwell=Math.min(decision.dwell,14+48*(1-energy))
        if(decision.id===place?.habit&&goal!=='read'&&!info.dusk&&!info.dawn){
          decision.reason=decision.id==='window'?'想靠着这扇窗，多吹一会儿风。':'想去水边多站一会儿，看看波纹。'
        }
      }
      if(decision.id!==together&&decision.id!==place?.habit){
        const line=everyday(person,decision.id,info,undefined,day)
        if(line){
          decision.reason=line
          // Keep routine sips and rests in the action description. She
          // can still comment on a real need or a recent experience.
          const justTried=person.leisure?.days.at(-1)
          decision.aside=decision.id==='tea'?thirst>.74||goal==='read':
            decision.id!=='rest'||energy<.42||
            !!(justTried&&justTried.at<=person.now&&person.now-justTried.at<600000)
          const routine=line===usualVoice(character,decision.id,info)
          // Give a lasting thought room to surface on a relevant visit.
          if(decision.id==='think'&&person.last?.topic==='garden'&&person.hope||
            routine&&(day.familiarSky||decision.id==='think'&&person.hope||
              person.hope&&decision.id==='window'&&day.done>0)||
            (day.familiarSky||person.hope)&&person.last?.topic==='paint'&&decision.id==='window')decision.aside=false
        }
      }
    }
    if(free&&decision.id==='work'&&familiar?.personal?.art){
      const {art,mind,notebook}=familiar.personal
      decision.review=memory?{...memory,topic:'paint',card:memory}:
        {...art,level:practiced(mind,'paint'),card:cardFor(notebook,art)}
    }
    return pace(decision)
  }
  return {sense,plan,choose,priority,restore,needs,cancel(){wait=null},
    get mood(){return mood},get sleepy(){return previousSleep}}
}
