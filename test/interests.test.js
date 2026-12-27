import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {connectLife} from '../lib/room/link.js'
import {emptyLife,validLife,applyEvent,habits} from '../lib/room/life.js'
import {emptyInterests,validInterests,advance,validAction,profile,activeIdea,practiced,plantSubject,
  ritual,favoriteView,canWater,motifFor,partOfDay} from '../lib/room/interests.js'
import {reflection,routineLine,nextPursuit,wondering} from '../lib/room/wishes.js'

const first=Date.parse('2026-08-12T08:35:10.000+08:00'),day=86400000,hour=3600000
const blank=()=>({state:emptyLife(),mind:emptyInterests()})
const sun={weather:'sun',hour:8.6,night:false},rain={...sun,weather:'rain'}
const needs=[77,21,46,58]
const act=(topic,kind,base=0,began=null,motif='pond',info=sun)=>({
  type:'pursuit',base,began,topic,kind,motif,sky:info.weather,night:info.night,needs
})
function change(o,event,at){
  const frozen=structuredClone(o)
  const r=advance(o.state,o.mind,event,at)
  assert.deepEqual(o,frozen)
  assert.equal(r.conflict,false,JSON.stringify(event))
  assert.ok(validLife(r.state)&&validInterests(r.mind))
  return r
}
const begin=(o,at,topic,kind,motif='pond',info=sun)=>change(o,act(topic,kind,o.state.version,null,motif,info),at)
const finish=(o,at,kind,info=sun)=>{
  const i=o.mind.idea
  return change(o,act(i.topic,kind,o.state.version,i.at,i.motif,info),at)
}
function complete(o,at,topic='paint',kind='work',info=sun){
  const start={paint:'window',garden:'inspect',roam:'stretch'}[topic]
  return finish(begin(o,at,topic,start,motifFor(info),info),at+10000,kind,info)
}
const inspect=o=>profile(o.mind,o.state,o.now)

test('a voluntary plan survives page turns and remembers the observed light, without inventing shared history',()=>{
  const a=change(blank(),{type:'read',page:0,sky:'sun',base:0},first)
  const b=begin(a,first+100,'paint','window','rain',rain)
  assert.match(reflection(inspect(b)),/没画完/)
  assert.equal(practiced(b.mind,'paint'),0)
  const c=change(b,{type:'next',base:1,page:0,sky:'sun'},first+500)
  assert.deepEqual(b.mind,c.mind)
  const d=finish(c,first+12*hour,'work')
  assert.equal(d.mind.journal[0].motif,'rain')
  assert.equal(d.mind.idea,null)
  assert.match(reflection(inspect(d)),/水纹/)
  assert.equal(d.state.edit,2)
  assert.deepEqual(d.state.book,c.state.book)
  assert.deepEqual(d.state.days,c.state.days)
  assert.equal(habits(d.state,d.now).preferred,null)
  assert.equal(d.state.book.page,1)
})

test('stale, duplicate, premature and mismatched completions cannot change her or displace a plan',()=>{
  const b=begin(blank(),first,'paint','watch')
  const event=act('paint','work',1,first)
  const denied=(e,at=first+12000,o=b)=>{
    const r=advance(o.state,o.mind,e,at)
    assert.equal(r.conflict,true)
    assert.equal(r.state,o.state)
    assert.equal(r.mind,o.mind)
  }
  denied({...event,base:0})
  denied({...event,motif:'snow'})
  denied({...event,began:first+1})
  denied(event,first+1799)
  denied(event,first+36*hour)
  denied(act('garden','inspect',1))
  denied(act('roam','window',1,first))
  assert.equal(activeIdea(b.mind,first-1),null)
  const done=finish(b,first+2200,'work')
  denied(event,first+3500,done)
  denied({...event,base:2},first+3700,done)
  denied(act('roam','stretch',2),first+7000,done)
  denied(act('paint','window',2),first+290000,done)
  const newIdea=begin(b,first+37*hour,'garden','inspect')
  assert.equal(newIdea.mind.idea.topic,'garden')
  assert.deepEqual(newIdea.mind.journal,[])
})

test('host rejects forged history, made-up stages and impossible activities',()=>{
  const e=act('paint','watch')
  for(const bad of [{topic:'tea'},{kind:'work'},{motif:'a'},{needs:[-1,1,1,1]},{sky:'hot'},
    {extra:1},{now:234},{journal:[]},{base:1.4},{began:-1},{night:1},{motif:'flower'},{kind:'inspect'}]){
    assert.equal(validAction({...e,...bad}),false,JSON.stringify(bad))
  }
  assert.equal(validAction(act('garden','inspect',0,null,'bud')),false)
  assert.equal(advance(emptyLife(),emptyInterests(),act('paint','inspect',0,null,'flower'),first).conflict,true)
  assert.equal(advance(emptyLife(),emptyInterests(),{...e,night:true},first).conflict,true)
  const {mind}=complete(blank(),first)
  const entry=mind.journal[0]
  const badList=[{idea:{}},{schema:2},{since:-1},{watered:'x'},{journal:[entry,entry]},
    {journal:[{...entry,kind:'watch'}]},{journal:[{...entry,times:[entry.at-day]}]},
    {journal:[{...entry,times:[entry.at,entry.at]}]},
    {journal:[{...entry,observed:entry.at+1}]},{journal:[{...entry,at:'y'}]}]
  for(const bad of badList)assert.equal(validInterests({...mind,...bad}),false)
})

test('distinct dates grow a skill, actual hours shape a habit, new choices gradually replace it',()=>{
  let o=blank()
  const light=[sun,rain,{weather:'mist'},{weather:'snow'},{...sun,dawn:true},{...sun,dusk:true},{...sun,night:true}]
  for(let i=0;i<light.length;i++)o=complete(o,first+i*330000,'paint','work',{...sun,...light[i]})
  assert.equal(o.mind.journal.length,1)
  assert.equal(o.mind.journal[0].subjects.length,7)
  assert.equal(advance(o.state,o.mind,act('paint','watch',o.state.version),first+3*hour).conflict,true)
  assert.equal(practiced(o.mind,'paint'),1)
  assert.equal(ritual(o.mind,o.now),null)
  assert.equal(partOfDay(first),'morning')
  for(const i of [1,2])o=complete(o,first+i*day)
  assert.equal(practiced(o.mind,'paint'),3)
  assert.equal(ritual(o.mind,o.now),'paint')
  assert.match(routineLine(inspect(o)),/画/)
  assert.equal(ritual(o.mind,o.now+6*hour),null)
  assert.equal(ritual(o.mind,o.now+30*day),null)
  for(const i of [3,4,5])o=complete(o,first+i*day,'roam','watch')
  assert.equal(ritual(o.mind,o.now),'roam')
  assert.equal(favoriteView(o.mind,o.now),'watch')
  const dropped=change(o,{type:'forget',base:0},o.now+1)
  assert.equal(ritual(dropped.mind,dropped.now),null)
  assert.equal(favoriteView(dropped.mind,dropped.now),null)
  assert.deepEqual(dropped.mind.journal,o.mind.journal)
  assert.equal(practiced(dropped.mind,'paint'),3)
  const reset=change(dropped,{type:'reset',base:1},dropped.now+2)
  assert.deepEqual(reset.mind,emptyInterests())
  assert.equal(reset.state.own,null)
})

test('a route chosen for safety never becomes a preference, free choices can replace an old favourite',()=>{
  let o=blank()
  for(let i=0;i<3;i++)o=complete(o,first+i*day,'roam','window',rain)
  assert.equal(favoriteView(o.mind,o.now),null)
  for(let i=3;i<6;i++)o=complete(o,first+i*day,'roam','watch')
  assert.equal(favoriteView(o.mind,o.now),'watch')
  const p=inspect(begin(o,first+6*day,'roam','stretch'))
  const choose=(info,n)=>nextPursuit(p,info,{thirst:.1,still:.3},'stretch',()=>n)
  assert.equal(choose(sun,.75).id,'watch')
  assert.equal(choose(sun,.96).id,'window')
  assert.equal(choose(rain,.01).id,'window')
  for(let i=6;i<9;i++)o=complete(o,first+i*day,'roam','window')
  assert.equal(favoriteView(o.mind,o.now),'window')
  assert.equal(favoriteView(o.mind,o.now+30*day),null)
})

test('an evening indoors does not erase a freely chosen morning walk or its time of day',()=>{
  let o=blank()
  for(let d=0;d<3;d++){
    const at=first+d*day
    o=complete(o,at,'roam','watch')
    o=complete(o,at+6*hour,'garden','prune')
    o=complete(o,at+11*hour,'roam','window',{...sun,night:true,weather:'mist'})
  }
  assert.equal(favoriteView(o.mind,o.now),'watch')
  assert.equal(ritual(o.mind,o.now),'roam')
  assert.equal(ritual(o.mind,o.now+11*hour),'roam')
  assert.equal(ritual(o.mind,o.now+18*hour),'garden')
  assert.equal(o.mind.journal.length,6)
})

test('only a tended shoot can inspire a matching sketch, the bud and blossom have a history',()=>{
  let o=blank()
  for(const [index,subject] of ['sprout','bud','flower'].entries()){
    const at=first+index*day
    o=complete(o,at,'garden','water')
    assert.equal(practiced(o.mind,'garden'),index+1)
    assert.match(reflection(inspect(o)),[/嫩叶/,/花苞/,/花开/][index])
    assert.equal(plantSubject(o.mind,o.now),subject)
    const p=profile(o.mind,o.state,o.now+70000)
    const view=nextPursuit(p,sun,{thirst:.21,still:.15},'think',()=>0)
    assert.equal(view.id,'inspect')
    assert.equal(view.motif,subject)
    if(index===2){
      assert.match(wondering(p),/花苞/)
      assert.match(view.reason,/原来的角度/)
    }
    o=finish(begin(o,at+72000,'paint','inspect',subject),at+90000,'work')
    assert.equal(plantSubject(o.mind,o.now),null)
    if(index===1){
      assert.match(wondering(inspect(o)),/等它开/)
      const tomorrow=profile(o.mind,o.state,at+day)
      const check=nextPursuit(tomorrow,rain,{thirst:.3,still:.1},'welcome',()=>.56)
      assert.equal(check.id,'inspect')
      assert.match(check.reason,/上次画的/)
    }
    assert.equal(practiced(o.mind,'paint'),index+1)
    assert.equal(o.state.edit,0)
  }
  assert.match(reflection(inspect(o)),/上回还是花苞/)
  assert.equal(wondering(inspect(o)),'')
  assert.equal(o.state.book,null)
  assert.deepEqual(o.state.days,[])
})

test('a question left by the rain changes the next sunny choice, then resolves or fades',()=>{
  const o=complete(blank(),first,'paint','work',rain)
  const p=profile(o.mind,o.state,first+day)
  assert.match(wondering(p),/倒影/)
  const choice=nextPursuit(p,sun,{thirst:.2,still:.1},'welcome',()=>.45)
  assert.equal(choice.topic,'paint')
  assert.match(choice.reason,/没有雨点/)
  const done=complete(o,first+day)
  assert.equal(wondering(inspect(done)),'')
  assert.equal(wondering(profile(o.mind,o.state,first+9*day)),'')
  assert.equal(wondering(inspect(change(o,{type:'forget',base:0},first+day))),'')
})

test('the second subject of a day cannot send her back and forth between two identical sketches',()=>{
  let o=complete(blank(),first,'garden','prune')
  o=finish(begin(o,first+60000,'paint','inspect','sprout'),first+70000,'work')
  const pending=begin(o,first+450000,'paint','watch')
  const drawing=nextPursuit(inspect(pending),sun,{thirst:.3,still:.2},'watch',()=>0)
  assert.equal(drawing.level,1)
  const done=finish(pending,first+465000,'work')
  const later=profile(done.mind,done.state,first+1000000)
  assert.deepEqual(later.art.subjects,['sprout','pond'])
  assert.equal(later.plant,null)
  assert.equal(practiced(done.mind,'paint'),1)
  assert.equal(nextPursuit(later,sun,{thirst:.1,still:.1},'think',()=>0).topic,'roam')
})

test('care adapts to the weather and a watering by the user, also across midnight',()=>{
  const when=first+14*hour
  const user=change(blank(),{type:'share',base:0,sky:'sun',kind:'water',from:null},when)
  for(const info of [rain,{weather:'snow'},{...sun,night:true}])assert.equal(canWater(emptyInterests(),emptyLife(),first,info),false)
  assert.equal(canWater(user.mind,user.state,when+12*hour,sun),false)
  assert.equal(canWater(user.mind,user.state,when+19*hour,sun),true)
  const o=begin(user,when+12*hour,'garden','inspect')
  assert.equal(advance(o.state,o.mind,act('garden','water',2,o.now),o.now+7000).conflict,true)
  const p=finish(o,o.now+10000,'prune')
  assert.equal(p.mind.watered,when)
  assert.equal(p.mind.journal[0].kind,'prune')
  assert.equal(profile(p.mind,p.state,p.now+hour).available.includes('garden'),false)
})

test('a year remains bounded to eight dates per pursuit, and one morning only casts one vote',()=>{
  let o=blank()
  for(let i=0;i<366;i++){
    const at=first+day*i
    o=complete(o,at,'garden','water')
    o=complete(o,at+75000,'roam','watch')
    o=complete(o,at+160000)
  }
  assert.equal(o.mind.journal.length,24)
  assert(JSON.stringify(o.mind).length<4200)
  assert.equal(practiced(o.mind,'garden'),3)
  assert.equal(ritual(o.mind,o.now),'garden')
  assert.equal(o.state.edit,0)
})

async function temp(t,close=()=>{}){
  const home=await mkdtemp(join(tmpdir(),'whale-interest-'))
  t.after(async()=>{close();await rm(home,{recursive:true,force:true})})
  return home
}
test('two live entrances resume one real observation across reopen and deduplicate the finish',async t=>{
  const home=await temp(t,()=>{a.close();b.close()})
  let time=first
  const clock=()=>time
  const a=createArchive({home,clock}),b=createArchive({home,clock})
  const left=connectLife(async e=>a.update(e),()=>{},clock),right=connectLife(async e=>b.update(e),()=>{},clock)
  await Promise.all([left.sync(),right.sync()])
  const opening=act('paint','window',0,null,'rain',rain)
  const started=await Promise.all([left.request(opening),right.request(opening)])
  assert.equal(started.filter(Boolean).length,1)
  a.close();b.close();time+=9*hour
  await right.sync()
  assert.equal(right.mind.idea.motif,'rain')
  assert.equal(right.mind.journal.length,0)
  const finishing=act('paint','work',1,first,'rain')
  const finished=await Promise.all([right.request(finishing),left.request(finishing)])
  assert.equal(finished.filter(Boolean).length,1)
  await Promise.all([left.sync(),right.sync()])
  assert.equal(left.mind.journal.length,1)
  assert.equal(left.mind.journal[0].motif,'rain')
  assert.deepEqual(right.mind,left.mind)
  assert.equal(left.state.edit,0)
  assert.equal(left.state.version,2)
  a.close();b.close()
  assert.deepEqual(b.update({type:'sync'}).mind,left.mind)
})

test('a 1.2 bookmark migrates in place, corrupt interests are never replaced by a blank save',async t=>{
  const home=await temp(t),file=join(home,'xiaoyu.sqlite')
  const old=new DatabaseSync(file)
  const state=applyEvent(emptyLife(),{type:'read',base:0,page:0,sky:'rain'},first).state
  old.exec('CREATE TABLE life (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL); PRAGMA user_version=1')
  old.prepare('INSERT INTO life VALUES(1,?)').run(JSON.stringify(state));old.close()
  const a=createArchive({home,clock:()=>first+10000})
  try{
    assert.deepEqual(a.update({type:'sync'}).state,state)
    assert.equal(a.update(act('paint','watch',1)).state.edit,1)
    a.close()
    const bad=new DatabaseSync(file)
    bad.exec("UPDATE interests SET data='{}'");bad.close()
    const original=await readFile(file)
    assert.throws(()=>a.update({type:'reset',base:1}))
    a.close()
    assert.deepEqual(await readFile(file),original)
  }finally{a.close()}
})
