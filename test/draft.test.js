import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {emptyLife} from '../lib/room/life.js'
import {emptyCharacter} from '../lib/room/character.js'
import {emptyInterests,profile} from '../lib/room/interests.js'
import {emptyLeisure,practiceLength} from '../lib/room/leisure.js'
import {advanceRoom,emptyNotebook,validCommand} from '../lib/room/notebook.js'
import {validDraft,consistentDraft} from '../lib/room/hope.js'
import {thread,recollection,invitation} from '../lib/room/voice.js'
import {outlook} from '../lib/room/plans.js'
import {nextPursuit} from '../lib/room/wishes.js'
import {createDirector} from '../lib/room/behavior.js'
import {createMotion} from '../lib/room/motion.js'
import {connectLife} from '../lib/room/link.js'
import {companion} from '../lib/room/companion.js'

const day=86400000,at=d=>Date.parse('2026-08-01T08:15:00+08:00')+d*day
const sun={weather:'sun',night:false,hour:8.25},rain={...sun,weather:'rain'}
const needs={energy:.78,thirst:.2,interest:.53,cheer:.57,still:.17}
const see=(r,t=r.now)=>profile(r.mind,r.state,t,r.notebook,r.character,r.leisure,r.hope,r.draft)
const initial=()=>({state:emptyLife(),mind:emptyInterests(),notebook:emptyNotebook(),
  character:emptyCharacter(),leisure:emptyLeisure(),hope:null,draft:null,now:at(0)})
const apply=(r,e,t)=>advanceRoom(r.state,r.mind,r.notebook,e,t,r.character,r.leisure,r.hope,r.draft)
const command=(r,e)=>({...e,base:['pursuit','practice','own'].includes(e.type)?r.state.version:r.state.edit})
function step(r,event,t,send=apply){
  const out=send(r,command(r,event),t)
  assert(!out.conflict,JSON.stringify(event))
  if(out.draft)assert(consistentDraft(out.draft,out.hope,out.leisure,out.mind))
  return out
}
const activity=(topic,kind,began,sky='sun')=>({type:'pursuit',topic,kind,began,sky,night:false,
  motif:sky==='sun'?'pond':sky,needs:[78,20,53,57]})
function visit(r,d,kind,send,sky='sun',elapsed=15000){
  const topic=kind==='prune'||kind==='water'?'garden':kind==='work'?'paint':'roam'
  const start=activity(topic,{garden:'inspect',roam:'stretch',paint:'watch'}[topic],null,sky)
  return step(step(r,start,at(d),send),activity(topic,kind,at(d),sky),at(d)+elapsed,send)
}
function practice(r){
  const {kind,from,draft}=see(r).spark
  return {type:'practice',kind,from,...draft!=null&&{draft}}
}
const finish=(r,send)=>step(r,practice(r),r.now+15000,send)
function bud(send,r=initial()){
  return visit(finish(visit(visit(r,0,'prune',send),1,'prune',send),send),2,'prune',send)
}
const mist=(send,r)=>visit(bud(send,r),3,'window',send,'mist')
const ready=(d=4,send,r)=>visit(mist(send,r),d,'prune',send,'rain')
const rolls=Array.from({length:400},(_,i)=>(i+.5)/400)
const wish=(p,roll,sky=sun)=>nextPursuit(p,sky,{...needs,day:outlook(p,sky,needs)},'think',()=>roll)
const choose=(p,roll,goal='welcome')=>createDirector(()=>roll,()=>({personal:p})).choose(sun,goal)

test('the first unforced observation fixes the actual opening, even when the weather or the room changes',()=>{
  const thought=bud(),begin=activity('roam','stretch',null)
  const half=step(thought,begin,at(3))
  assert.equal(half.draft,null)
  assert.equal(visit(thought,3,'window',undefined,'rain').draft,null)
  assert.equal(visit(thought,3,'window',undefined,'sun',300000).draft,null)
  assert.equal(visit(thought,3,'watch').draft,null)
  assert.equal(visit(thought,3,'work').draft,null)
  assert.equal(step(thought,{type:'share',kind:'window',from:null,sky:'sun'},at(3)).draft,null)
  const midnight=Date.parse('2026-08-04T23:59:57+08:00')
  const late=step(step(thought,begin,midnight),activity('roam','window',midnight),midnight+9000)
  assert.equal(late.draft,null)
  const stored=mist(),d=stored.draft
  assert.equal(d.cue,'mist')
  assert.equal(d.at,stored.now)
  assert.match(thread(see(stored)),/花苞.*半句.*雾/)
  assert.equal(see(stored).spark,null)
  const back=visit(stored,3.25,'watch')
  assert.equal(back.mind.journal.at(-1).motif,'pond')
  assert.equal(back.draft,d)
  assert.equal(thread(see(back)),thread(see(stored)))
  assert(!consistentDraft({...d,at:d.at+1},back.hope,back.leisure,back.mind))
  let rolling=back
  for(let i=4;i<13;i++)rolling=visit(rolling,i,'watch')
  assert(!rolling.mind.journal.some(x=>x.choice?.at===d.at))
  assert.equal(rolling.draft,d)
  assert.match(recollection(see(finish(visit(rolling,13,'prune')))),/雾/)
  const next=visit(back,5,'prune',undefined,'rain'),p=see(next)
  assert.equal(p.spark.cue,'mist')
  assert.equal(p.spark.from,next.now)
  assert.equal(p.spark.form,d.form)
  assert.match(invitation(p),/雾/)
  const done=finish(next)
  assert.equal(done.hope.finished,done.now)
  assert.equal(done.draft,null)
  assert.match(recollection(see(done)),/雾/)
  assert.equal(done.leisure.days.length,2)
  assert.equal(done.leisure.days.at(-1).from,next.now)
  assert.equal(see(done).spark,null)
})

test('a fragment changes the next actual destination and gives a missed attempt another occasion',t=>{
  const waiting=mist(),p=see(waiting,at(5)),plain={...p,draft:null}
  assert.equal(outlook(p,rain,needs).returning,'garden')
  assert.equal(outlook(plain,rain,needs).returning,null)
  assert.equal(outlook(p,sun,{...needs,energy:.3}).returning,null)
  const n=q=>rolls.filter(x=>wish(q,x,rain).topic==='garden').length
  assert(n(p)>n(plain)&&n(p)<rolls.length)
  const r=ready(),later=see(r,r.now+120000)
  assert.equal(choose(later,0,'tea').practice.draft,r.draft.at)
  assert(!choose(later,.999,'tea').practice)
  assert(!choose(later,0,'read').practice)
  const away=see(r,at(9))
  assert(!away.spark&&away.draft)
  assert.equal(outlook(away,rain,needs).returning,'garden')
  const renewed=visit(r,9,'prune')
  assert.equal(see(renewed).spark.draft,r.draft.at)
  assert.equal(finish(renewed).hope.finished,renewed.now+15000)
  assert.equal(see(r,r.draft.at-1).draft,null)
  assert.equal(see(r,at(22)).draft,null)
  assert.equal(see(r,at(22)).after,null)
  assert.equal(see(r,at(22)).hope,null)
  t.diagnostic('rain, same 400 draws, garden without / with opening '+n(plain)+' / '+n(p))
})

test('a change of direction leads to a new movement and the dance keeps the old beat',()=>{
  const start=bud(),turn=finish(visit(visit(start,3,'watch'),4,'watch'))
  assert.equal(turn.hope.changed,turn.now)
  assert(!turn.draft)
  const stop=visit(turn,5,'watch'),p=see(stop,at(6))
  assert.equal(p.draft.cue,'path')
  assert.match(thread(p),/池边.*花苞/)
  assert.doesNotMatch(thread(p),/先先|undefined/)
  assert.equal(outlook(p,rain,needs).returning,null)
  assert.equal(outlook(p,sun,needs).returning,'window')
  assert.equal(wish(p,.999).lead,p.draft.form===1?-1:1)
  const walk=visit(stop,6,'window')
  const action=choose(see(walk),0)
  assert.equal(action.practice.form,p.draft.form)
  assert.equal(action.pauseAt,.6)
  const result=see(finish(walk))
  assert.equal(result.after.feeling,'surprise')
  assert.match(thread(result),/花苞.*手.*绕了个弯/)
  assert.equal(result.after.next,'window')
  const halfway=step(finish(walk),activity('roam','stretch',null),at(7))
  const there=see(halfway,at(7)+6000),without={...there,after:null}
  const count=q=>rolls.filter(x=>wish(q,x).id==='window').length
  assert(count(there)>count(without))
})

test('identical phrases can leave curiosity or relief, changing real choices and fading with experience',t=>{
  // A first fish adds a little curiosity to the same pair of plant studies.
  const walk=step(bud(),activity('roam','stretch',null),at(3))
  const fish=step(walk,{...activity('roam','watch',walk.now),bank:'east',fish:'gold'},at(3)+14000)
  const open=visit(fish,4,'window',undefined,'mist')
  const early=finish(visit(open,5,'prune')),late=finish(visit(open,12,'prune'))
  assert.equal(recollection(see(early)),recollection(see(late)))
  assert.equal(see(early).after.next,'garden')
  assert.equal(see(late).after.next,'rest')
  assert.match(thread(see(early)),/好奇.*山茶/)
  assert.match(thread(see(late)),/惦记.*搁下/)
  const q=see(early,at(6)),no={...q,after:null}
  const gardens=p=>rolls.filter(x=>wish(p,x).topic==='garden').length
  assert(gardens(q)>gardens(no)&&gardens(q)<rolls.length)
  const rest=see(late),ordinary={...rest,after:null}
  const rests=p=>rolls.filter(x=>choose(p,x,'read').id==='rest').length
  assert(rests(rest)>rests(ordinary)&&rests(rest)<rolls.length)
  const seen=see(visit(early,6,'prune'))
  assert(seen.after.tried&&seen.after.weight<q.after.weight)
  assert.match(thread(seen),/凑近才看见/)
  assert(see(early,at(8)).after.weight<q.after.weight)
  assert.equal(see(early,at(12)).after,null)
  assert.equal(see(late,at(19)).after,null)
  assert.equal(see(early,early.now-1).after,null)
  assert.equal(visit(early,8,'window').hope,early.hope)
  t.diagnostic('400 equal draws, garden '+gardens(no)+' -> '+gardens(q)+', rest '+rests(ordinary)+' -> '+rests(rest))
  t.diagnostic(thread(see(early))+' / '+thread(see(late)))
})

test('a later genuine occasion is necessary, fresh reads and a clock crossing cannot write a continuation',()=>{
  const r=mist(),copy=structuredClone(r)
  for(let i=0;i<100;i++){
    const check=apply(r,{type:'sync'},at(5))
    assert(!see(check).spark)
    assert.equal(check.draft,r.draft)
    assert.equal(check.state,r.state)
  }
  assert.deepEqual(r,copy)
  const active=ready(),e=practice(active)
  for(const bad of [{draft:e.draft+1},{from:e.from-1},{kind:'dance'}])
    assert(apply(active,command(active,{...e,...bad}),active.now+20000).conflict)
  assert(apply(active,command(active,e),active.now+5000).conflict)
  assert(apply(active,command(active,e),active.now+36*3600000).conflict)
  for(const extra of [{draft:'one'},{draft:null},{at:active.now},{cue:'mist'},{form:2},{words:'hello'}])
    assert(!validCommand(command(active,{...e,...extra})))
  for(const extra of [{at:r.hope.began},{form:NaN},{schema:2},{cue:'text'},{words:'x'}])
    assert(!validDraft({...r.draft,...extra}))
})

test('a satisfying answer leaves space for ordinary work and does not feed itself back into the next hope',()=>{
  const end=finish(ready(12))
  assert.equal(see(end).after.next,'rest')
  const newer=finish(visit(visit(end,13,'watch'),14,'watch'))
  assert.equal(newer.leisure.days.at(-1).kind,'dance')
  const again=visit(newer,15,'watch')
  assert.equal(again.hope.finished,end.now)
  assert.equal(see(again).hope,null)
  assert(see(again).after.weight<see(end).after.weight)
  const later=visit(again,19,'watch')
  assert.equal(later.hope.source,newer.now)
  assert(!see(later).after)
})

async function archives(t){
  const home=await mkdtemp(join(tmpdir(),'whale-draft-'))
  let now=at(0)
  const a=createArchive({home,clock:()=>now}),b=createArchive({home,clock:()=>now})
  const read=db=>db.update({type:'sync'})
  const send=db=>(r,event,time)=>{now=time;return db.update(event)}
  const start=step(read(a),{type:'read',page:0,sky:'sun'},at(0)-60000,send(a))
  const sql=new DatabaseSync(join(home,'xiaoyu.sqlite'))
  t.after(async()=>{a.close();b.close();sql.close();await rm(home,{force:true,recursive:true})})
  return {read,send,start,a,b,sql}
}

test('two hosts, a bookmark and a rollback keep the opening and permit exactly one finish',async t=>{
  const {read,send,start,a,b,sql}=await archives(t)
  const thought=bud(send(a),start)
  const walk=step(thought,activity('roam','stretch',null,'mist'),at(3),send(a))
  const stop=activity('roam','window',walk.now,'mist')
  sql.exec("CREATE TRIGGER fail BEFORE INSERT ON draft BEGIN SELECT RAISE(ABORT,'fragment'); END")
  assert.throws(()=>step(walk,stop,walk.now+15000,send(b)),/fragment/)
  assert.deepEqual(read(a),{...walk,now:walk.now+15000})
  sql.exec('DROP TRIGGER fail')
  const first=step(walk,stop,walk.now+15000,send(b))
  assert(a.update(command(walk,stop)).conflict)
  const saved=()=>sql.prepare('SELECT data FROM draft').get()?.data
  assert.equal(JSON.parse(saved()).at,first.now)
  assert(!saved().includes('雾'))
  a.close();b.close()
  const mark=step(read(a),{type:'next',page:0,sky:'sun'},at(3)+90000,send(a))
  assert.deepEqual(read(b).draft,first.draft)
  const later=visit(mark,6,'prune',send(b),'rain'),e=command(later,practice(later))
  sql.exec("CREATE TRIGGER fail BEFORE DELETE ON draft BEGIN SELECT RAISE(ABORT,'clear'); END")
  assert.throws(()=>finish(later,send(a)),/clear/)
  assert.deepEqual(read(b),{...later,now:later.now+15000})
  sql.exec('DROP TRIGGER fail')
  const done=finish(later,send(a))
  assert(b.update(e).conflict)
  assert.equal(saved(),undefined)
  assert.equal(done.hope.finished,done.now)
  assert.equal(done.state.book.page,1)
  assert.equal(done.state.version,later.state.version+1)
  a.close();b.close()
  assert.deepEqual(read(b),done)
  assert.deepEqual(see(read(a)).after,see(done).after)
  assert.equal(sql.prepare('PRAGMA quick_check').get().quick_check,'ok')
})

test('forget and reset retire both a pending fragment and the influence of a finished one',async t=>{
  for(const type of ['forget','reset'])for(const complete of [false,true]){
    const {read,send,start,a,b,sql}=await archives(t)
    const r=ready(4,send(a),start),stale=command(r,practice(r))
    const current=complete?finish(r,send(a)):r
    assert(complete?see(current).after:current.draft)
    const clean=step(current,{type},current.now+20000,send(b))
    assert(!clean.draft&&!clean.hope&&!see(clean).after)
    assert.equal(Boolean(clean.state.book),type==='forget')
    assert.equal(sql.prepare('SELECT count(*) AS n FROM draft').get().n,0)
    assert(a.update(stale).conflict)
    assert.deepEqual(read(a),clean)
  }
})

test('a damaged fragment is never silently used or overwritten',async t=>{
  const {start,a,b,read,sql,send}=await archives(t)
  const r=mist(send(a),start),data=JSON.stringify({...r.draft,cue:'shade'})
  sql.prepare('UPDATE draft SET data=?').run(data)
  assert.throws(()=>read(b),/片段/)
  assert.throws(()=>a.update(command(r,{type:'next',page:0,sky:'sun'})),/片段/)
  assert.equal(sql.prepare('SELECT data FROM draft').get().data,data)
  let response=r
  const client=connectLife(()=>response,()=>{},()=>r.now)
  assert(await client.sync())
  response={...r,draft:JSON.parse(data)}
  assert(!await client.sync())
  assert.equal(client.status,'offline')
  assert.deepEqual(client.draft,r.draft)
})

test('room motion waits through pause, cancels, drops a disconnected attempt and resumes once after re-entry',async t=>{
  const {start,send,read,a,b}=await archives(t)
  const r=ready(5,send(a),start)
  let now=r.now+120000,online=true
  const original=Date.now,events={},traffic=[]
  const idle=()=>new Promise(resolve=>setImmediate(resolve))
  const el=()=>({dataset:{},hidden:true,contains:()=>false,append(){},replaceChildren(){}})
  globalThis.document={hidden:false,body:el(),documentElement:el(),getElementById:el,
    querySelector:el,createElement:el,addEventListener:(k,f)=>events[k]=f}
  globalThis.window={addEventListener:(k,f)=>events[k]=f}
  Date.now=()=>now
  t.after(()=>{
    events.pagehide?.()
    delete globalThis.document
    delete globalThis.window
    Date.now=original
  })
  async function enter(db){
    events.pagehide?.()
    let life
    const motion=createMotion({random:()=>0,preferences:()=>life?.preferences()})
    const act=id=>{motion.select(id);life.select(id)}
    life=companion({motion,act,ui:{hint(){},dismissHint(){}},display(){},sky:()=>sun,
      send:e=>{
        if(!online)throw Error('test disconnect')
        traffic.push(e.type)
        return send(db)(null,e,now)
      }})
    await idle()
    const tick=()=>{
      now+=100
      const s=motion.tick(.1,sun)
      life.see(s)
      return s
    }
    const reach=async predicate=>{
      for(let i=0;i<600;i++){
        const s=tick()
        if(i%5===0)await idle()
        if(predicate(s))return s
      }
      assert.fail('expected a motion in the room')
    }
    const mid=await reach(s=>s.practice&&s.pose==='letter'&&s.age>=4)
    assert.equal(mid.practice.draft,r.draft.at)
    return {mid,motion,act,tick,reach}
  }
  const first=await enter(a)
  first.act('pause')
  for(let i=0;i<180;i++)assert.equal(first.tick().age,first.mid.age)
  first.motion.resume()
  assert.equal(first.tick().practice,first.mid.practice)
  first.act('rest')
  for(let i=0;i<70;i++)assert(!first.tick().practice)
  assert.deepEqual(read(b).draft,r.draft)
  const second=await enter(b)
  online=false
  events.focus()
  await idle()
  assert.equal(document.documentElement.dataset.save,'offline')
  second.tick()
  online=true
  events.focus()
  await idle()
  assert.equal(document.documentElement.dataset.save,'ready')
  await second.reach(s=>s.age>practiceLength(second.mid.practice)+.4)
  assert(!traffic.includes('practice'))
  assert.equal(read(a).state.version,r.state.version)
  const third=await enter(a)
  await third.reach(s=>s.age>=practiceLength(third.mid.practice))
  await idle()
  for(let i=0;i<9;i++)third.tick()
  assert.equal(traffic.filter(k=>k==='practice').length,1)
  const done=read(b)
  assert(done.hope.finished&&!done.draft)
  assert.equal(done.state.version,r.state.version+1)
  assert.deepEqual(done.state.book,r.state.book)
  assert.match(recollection(see(done)),/雾/)
})
