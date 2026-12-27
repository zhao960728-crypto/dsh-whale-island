import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createDirector} from '../lib/room/behavior.js'
import {emptyLife,applyEvent,dayAt,habits,recall,pages,validEvent,validLife} from '../lib/room/life.js'
import {connectLife} from '../lib/room/link.js'

const start=Date.parse('2026-12-16T10:00:00+08:00')
const day=86400000
const own={type:'own',kind:'tea',needs:[45,15,38,56],sky:'rain'}
function life(){
  let s=emptyLife(),now=start
  const doOne=event=>{
    const result=applyEvent(s,{base:event.type==='own'?s.version:s.edit,sky:'rain',...event},now)
    assert.equal(result.conflict,false)
    assert.ok(validLife(result.state))
    s=result.state
  }
  return {get state(){return s},get time(){return now},
    jump:n=>now+=n,
    read:()=>doOne({type:'read',page:s.book?.page??0}),
    next:()=>doOne({type:'next',page:s.book.page}),
    pause:kind=>doOne({type:'share',kind,from:s.book.page}),
    solo:()=>doOne(own),
    together:kind=>doOne({type:'share',kind,from:null}),
    tendency:()=>habits(s,now)}
}

test('an exact bookmark and the following break survive, automatic reading cannot turn the shared page',()=>{
  const x=life()
  assert.match(recall(x.state),/没一起读过/)
  x.read()
  x.next()
  x.pause('tea')
  assert.ok(recall(x.state).includes(pages[1]))
  assert.match(recall(x.state),/想歇一歇，喝杯茶/)
  x.jump(day)
  x.solo()
  x.read()
  assert.equal(x.state.book.page,1)
  assert.equal(x.state.book.stop,'tea')
  x.next()
  assert.equal(x.state.book.stop,null)
  while(x.state.book.page<pages.length-1)x.next()
  assert.equal(applyEvent(x.state,{base:x.state.edit,type:'next',page:pages.length-1,sky:'rain'}).conflict,true)
  assert.equal(applyEvent(x.state,{base:x.state.edit,type:'read',page:0,sky:'rain'}).conflict,true)
  const reread={base:x.state.edit,type:'reread',page:pages.length-1,sky:'rain'}
  const second=applyEvent(x.state,reread,x.time).state
  assert.equal(second.book.page,0)
  assert.equal(second.book.stop,null)
  assert.equal(applyEvent(second,reread,x.time).conflict,true)
  assert.equal(applyEvent(second,{...reread,base:second.edit,page:0},x.time).conflict,true)
})

test('a clock correction preserves known dates without double counting or using future evidence',()=>{
  const x=life()
  for(let i=0;i<3;i++){x.jump(day);x.read();x.pause('tea')}
  x.jump(-2*day)
  x.read()
  x.pause('window')
  assert.equal(x.state.days.length,3)
  assert.deepEqual(x.state.days.map(d=>d.after),['window','tea','tea'])
  assert.deepEqual(x.tendency().favorite,{})
  x.jump(2*day)
  assert.equal(x.tendency().preferred,null)
})

test('a long pause on an unchanged page still remembers the reader’s actual choice',()=>{
  const x=life()
  x.read()
  x.jump(65*60000)
  x.pause('window')
  assert.equal(x.state.book.stop,'window')
  assert.match(recall(x.state),/想去窗边/)
})

test('repeating clicks, automatic activity and scene clock changes cannot manufacture days',()=>{
  const x=life()
  for(let i=0;i<100;i++){x.read();x.pause('tea');x.solo()}
  assert.equal(x.state.days.length,1)
  assert.equal(x.tendency().preferred,null)
  x.pause('window')
  assert.equal(x.state.days[0].after,'window')
  for(let i=0;i<10;i++){x.jump(day);x.solo()}
  assert.equal(x.state.days.length,1)
  assert.equal(x.tendency().preferred,null)
  assert.equal(dayAt(Date.parse('2026-12-25T15:59:59Z'))+1,dayAt(Date.parse('2026-12-25T16:00:00Z')))
  assert.equal(validEvent({type:'read',page:0,base:0,sky:'rain',at:start+day}),false)
})

test('three distinct days are enough to show a preference; both change and fading are possible',()=>{
  const x=life()
  for(let i=0;i<3;i++){
    x.jump(day)
    x.read()
    x.pause('tea')
    assert.equal(x.tendency().preferred,i<2?null:'tea')
  }
  assert.equal(x.tendency().rain,'tea')
  for(let i=0;i<3;i++){x.jump(day);x.read();x.pause('window')}
  assert.equal(x.tendency().preferred,'window')
  for(let i=0;i<55;i++){x.jump(day);x.together('watch')}
  assert.equal(x.state.days.length,42)
  assert.equal(x.tendency().preferred,null)
  assert.equal(x.tendency().favorite.watch,7)
  x.jump(42*day)
  assert.deepEqual(x.tendency().favorite,{})
})

test('identical draws produce different voluntary plans after reading, without removing choice or overriding bedtime',t=>{
  function count(choice){
    const x=life()
    for(let i=0;i<3;i++){x.jump(day);x.read();x.pause(choice)}
    const tally={tea:0,window:0,other:0}
    const profile=x.tendency()
    let dice=.5
    const d=createDirector(()=>dice,()=>profile)
    for(let i=0;i<1000;i++){
      dice=(i+.5)/1000
      const action=d.choose({weather:'rain',hour:14},'read')
      assert.notEqual(action.id,'watch')
      tally[['tea','window'].includes(action.id)?action.id:'other']++
    }
    assert.equal(d.priority({weather:'rain',hour:23},'read').id,'sleep')
    return tally
  }
  const a=count('tea'),b=count('window')
  t.diagnostic(JSON.stringify({tea:a,window:b}))
  assert.ok(a.tea>2*b.tea&&b.window>2*a.window)
  assert.ok(a.other>100&&b.other>100)
})

test('her own needs recover with time away; no fabricated activity or votes',()=>{
  const d=createDirector()
  const saved={kind:'tea',at:start,needs:[8,85,16,29]}
  d.restore(saved,start)
  assert.deepEqual(d.needs(),saved.needs)
  d.restore(saved,start+2*day)
  assert.deepEqual(d.needs(),[77,26,42,54])
  const x=life()
  x.solo()
  x.jump(8000)
  x.solo()
  assert.equal(x.state.version,1)
  assert.equal(x.state.edit,0)
  assert.deepEqual(x.state.days,[])
  assert.equal(x.state.book,null)
})

test('discarding a habit leaves the book. Reset invalidates old writers even when the page is unchanged',()=>{
  const x=life()
  for(let i=0;i<3;i++){x.jump(day);x.read();x.pause('tea')}
  const s=x.state
  const forgotten=applyEvent(s,{type:'forget',base:s.edit}).state
  assert.equal(forgotten.book.page,0)
  assert.equal(forgotten.book.stop,null)
  assert.deepEqual(forgotten.days,[])
  const clear=applyEvent(forgotten,{type:'reset',base:forgotten.edit}).state
  assert.equal(clear.book,null)
  assert.equal(clear.own,null)
  assert.equal(applyEvent(clear,{type:'next',base:s.edit,page:0,sky:'sun'}).conflict,true)
  assert.equal(applyEvent(clear,{...own,base:s.version}).conflict,true)
  assert.equal(s.book.stop,'tea')
})

test('the room ignores a delayed snapshot and never blindly retries an uncertain write',async()=>{
  let s=emptyLife(),release,calls=0,fail=false
  const pending=new Promise(ok=>release=ok)
  const send=async e=>{
    const result=applyEvent(s,e,start)
    s=result.state
    if(++calls===2)await pending
    if(fail)throw Error('response lost')
    return result
  }
  const port=connectLife(send,()=>{},()=>start)
  await port.sync()
  const late=port.sync()
  await port.request({type:'read',page:0,sky:'rain'})
  release()
  await late
  assert.equal(port.state.book.page,0)
  fail=true
  assert.equal(await port.request({type:'next',page:0,sky:'rain'}),false)
  assert.equal(port.status,'offline')
  fail=false
  await port.sync()
  assert.equal(port.state.book.page,1)
  assert.equal(port.status,'ready')
  assert.equal(calls,5)
})

test('only named, finite signals are accepted; no generic files, dates or message text',()=>{
  for(const invalid of [null,[],{},{type:'sync',text:'x'},{type:'write',path:'C:'},
    {...own,base:0,needs:[1,2,-3,4]},{...own,base:0,sky:'other'},{...own,base:0,kind:'other'},
    {type:'read',base:0,page:500,sky:'rain'},{type:'reset',base:-1},
    {type:'share',base:0,kind:'water',from:0,sky:'sun'}])assert.equal(validEvent(invalid),false)
  assert.equal(validLife({...emptyLife(),schema:2}),false)
  assert.equal(validLife({...emptyLife(),own:{...own,at:start}}),false)
})
