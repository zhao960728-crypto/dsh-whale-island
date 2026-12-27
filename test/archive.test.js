import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createArchive} from '../lib/archive.js'
import {openIsland} from '../lib/standalone.js'

const read={type:'read',base:0,page:0,sky:'sun'}
const next={type:'next',base:1,page:0,sky:'sun'}
const sync={type:'sync'}
const request=(url,body,headers={})=>fetch(new URL('./life',url),{method:'POST',
  headers:{'Content-Type':'application/json','X-Whale-Island':'1',...headers},body:JSON.stringify(body)})
async function folder(t){
  const home=await mkdtemp(join(tmpdir(),'whale-test-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  return home
}

test('two connections share one durable save, protect manual progress, and reopen without replaying actions',async t=>{
  const home=await folder(t)
  const a=createArchive({home}),b=createArchive({home})
  try{
    assert.equal(a.update(sync).state.version,0)
    assert.equal(b.update(read).state.edit,1)
    assert.equal(a.update({type:'own',base:1,sky:'rain',needs:[80,54,33,38],kind:'water'}).state.version,2)
    assert.equal(b.update(next).state.book.page,1)
    assert.equal(a.update(next).conflict,true)
    assert.equal(a.update(sync).state.book.page,1)
    const snapshot=a.update(sync).state
    assert.equal(snapshot.days.length,1)
    assert.deepEqual(snapshot.days[0].shared,['read'])
    a.close()
    b.close()
    assert.deepEqual(a.update(sync).state,snapshot)
    assert.deepEqual(b.update(sync).state,snapshot)
  }finally{a.close();b.close()}
})

test('no overwrite on unreadable data or an unknown future format',async t=>{
  const home=await folder(t)
  const archive=createArchive({home})
  const file=join(home,'xiaoyu.sqlite')
  try{
    const original=Buffer.from('Not a valid database. Keep me intact for recovery.')
    await writeFile(file,original)
    assert.throws(()=>archive.update(read))
    assert.deepEqual(await readFile(file),original)
    await rm(file)
    archive.update(read)
    archive.close()
    const changed=new DatabaseSync(file)
    changed.exec('PRAGMA user_version=9')
    changed.close()
    const future=await readFile(file)
    assert.throws(()=>archive.update({type:'reset',base:1}))
    assert.deepEqual(await readFile(file),future)
    const bad=new DatabaseSync(file)
    bad.exec("PRAGMA user_version=1;UPDATE life SET data='{}'")
    bad.close()
    assert.throws(()=>archive.update(read))
    const current=new DatabaseSync(file,{readOnly:true})
    assert.equal(current.prepare('SELECT data FROM life').get().data,'{}')
    current.close()
  }finally{archive.close()}
})

test('local service is loopback only, routes are private, conflicting actions are observable',async t=>{
  const home=await folder(t)
  const server=await openIsland({home})
  const {url}=server
  try{
    assert.equal(new URL(url).hostname,'127.0.0.1')
    assert.equal((await fetch(new URL('/',url))).status,404)
    assert.equal((await fetch(new URL('./archive.js',url))).status,404)
    assert.equal((await fetch(new URL('./life',url))).status,405)
    assert.equal((await fetch(url,{method:'POST'})).status,405)
    const room=await fetch(url,{method:'HEAD'})
    assert.equal(room.status,200)
    assert.match(room.headers.get('content-security-policy'),/connect-src 'self'/)
    assert.equal((await request(url,sync,{origin:'https://example.invalid'})).status,403)
    assert.equal((await request(url,read,{'x-whale-island':'2'})).status,403)
    assert.equal((await request(url,read,{'content-type':'text/plain'})).status,415)
    assert.equal((await request(url,{type:'read',path:'x'})).status,400)
    assert.equal((await request(url,{type:'sync',note:'x'.repeat(1025)})).status,413)
    const first=await request(url,read)
    assert.equal(first.status,200)
    assert.equal(first.headers.get('cache-control'),'no-store')
    const two=await Promise.all([request(url,next),request(url,next)])
    assert.deepEqual(two.map(r=>r.status).sort(),[200,409])
    const data=await Promise.all(two.map(r=>r.json()))
    assert.equal(data[0].state.book.page,1)
    assert.equal(data[1].state.book.page,1)
    assert.equal((await (await request(url,sync)).json()).state.edit,2)
  }finally{await server.close()}
})

test('the last closed browser window stops its local listener',async t=>{
  const home=await folder(t)
  const server=await openIsland({home,idle:65,initial:2000})
  const visit=()=>fetch(new URL('./present',server.url),{headers:{Accept:'text/event-stream'}})
  try{
    const a=await visit(), b=await visit()
    assert.equal(a.status,200)
    await a.body.cancel()
    await new Promise(r=>setTimeout(r,180))
    assert.equal((await request(server.url,sync)).status,200)
    await b.body.cancel()
    await new Promise(r=>setTimeout(r,300))
    await assert.rejects(request(server.url,sync))
  }finally{await server.close()}
})
