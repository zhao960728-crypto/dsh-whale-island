import {dayAt} from './life.js'

export const partOfDay=t=>{
  const hour=Math.floor(t/3600000+8)%24
  return hour<6||hour>=18?'evening':hour<12?'morning':'afternoon'
}

// The same rule handles a time of day, a freely chosen spot and a sequence.
// No running counters. Reconstruct the inclination from dated completions so
// an extra window, a restart or forgetting cannot leave a second, stale score.
const span=28,near=5*60000
function inclination(days,now){
  const today=dayAt(now),ranked=days.slice(-5).reverse()
  const sums=new Map(),counts=new Map()
  for(const [i,{kind,at}] of ranked.entries()){
    const age=today-dayAt(at)
    const weight=(1-age/span)*.82**i
    sums.set(kind,(sums.get(kind)||0)+weight)
    counts.set(kind,(counts.get(kind)||0)+1)
  }
  const [leader,other]=[...sums].sort((a,b)=>b[1]-a[1])
  if(!leader)return {kind:null,pull:0,habit:null,last:null,changedFrom:null}
  const [best,high]=leader,second=other?.[1]??0
  // Repeated agreement builds up gradually. A competing memory weakens the
  // old pull before the new one is strong enough to call a habit.
  const pull=Math.min(1,Math.max(0,high-second)/3.2)
  const familiar=counts.get(best)>=3&&pull>=.25
  // Two recent departures from a clear three-day pattern can be noticed
  // before it is time to call the new choice a habit.
  const changedFrom=ranked.length===5&&today-dayAt(ranked[1].at)<7&&
    ranked[0].kind===ranked[1].kind&&ranked[1].kind!==ranked[2].kind&&
    ranked.slice(2).every(entry=>entry.kind===ranked[2].kind)?ranked[2].kind:null
  return {kind:pull?best:null,pull,habit:familiar?best:null,last:ranked[0],changedFrom}
}

export function rhythm(m,now,notebook){
  const dates=new Map(),choices=[]
  const today=dayAt(now),when=partOfDay(now),valid=t=>t>=m.since&&t<=now&&today-dayAt(t)<span
  for(const x of m.journal){
    if(x.choice&&valid(x.choice.at))choices.push(x.choice)
    for(const at of x.times){
      if(!valid(at))continue
      const d=dayAt(at)
      if(!dates.has(d))dates.set(d,[])
      // A second drawing can replace the day's last journal entry. Where
      // available, the exact card still tells us when the first one began.
      const source=at===x.at?x:x.topic==='paint'?notebook?.cards.find(c=>c.at===at):null
      const uncertain=!source&&x.topic==='paint'&&!!notebook
      const delayed=source&&(source.observed<m.since||at-source.observed>near||
        dayAt(source.observed)!==d||partOfDay(source.observed)!==partOfDay(at))
      // Keep a gap in its original position. A missing recipe must not
      // promote the next activity to be the first one of the morning.
      dates.get(d).push({kind:x.topic,at,skip:uncertain||delayed})
    }
  }
  const starts=[],pairs=[]
  let current=null,started=false
  for(const [d,list] of dates){
    list.sort((a,b)=>a.at-b.at)
    const opening=list.find(e=>partOfDay(e.at)===when)
    if(opening&&!opening.skip)starts.push(opening)
    if(d===today)started=!!opening
    // Only the first two different pursuits in a short stretch. Later
    // in the same stretch cooldowns can leave only a single possible choice.
    const [first,next]=list
    if(first.skip)continue
    if(d===today&&opening===first&&now-first.at<near)current={first,next}
    if(!next||next.skip||first.kind===next.kind||next.at-first.at>=near||
       partOfDay(first.at)!==partOfDay(next.at))continue
    pairs.push({from:first.kind,fromAt:first.at,kind:next.kind,at:next.at})
  }
  const byTime=(a,b)=>a.at-b.at
  const opening=inclination(starts.sort(byTime),now)
  const place=inclination(choices.sort(byTime),now)
  let following=null
  if(current){
    const {kind:from,at:fromAt}=current.first
    const past=pairs.filter(p=>p.from===from).sort(byTime)
    following={...inclination(past,now),from,fromAt,done:!!current.next}
  }
  return {opening,place,started,following}
}

export const ritual=(m,now,notebook)=>rhythm(m,now,notebook).opening.habit
export const favoriteView=(m,now)=>rhythm(m,now).place.habit
