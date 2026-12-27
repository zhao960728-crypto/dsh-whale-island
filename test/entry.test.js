import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import { apply, inject, name } from '../lib/index.js'

const path = '/dsh-whale-island/room/index.html'
const read = file => readFile(new URL('../' + file, import.meta.url))

test('DSH exposes only the room, owner life and owner bridge routes, releases all on unload', async () => {
  assert.equal(name, 'dsh-whale-island')
  assert.deepEqual(inject, ['webServer'])
  const registrations = new Set()
  const disposers=[]
  apply({
    effect(run) { disposers.push(run()) },
    webServer: {
      register(route) {
        registrations.add(route)
        return () => registrations.delete(route)
      },
    },
  })
  assert.equal(registrations.size, 3)
  const [route,life,bridge] = registrations
  for (const [ownerRoute, routePath] of [
    [life, '/dsh-whale-island/room/life'],
    [bridge, '/dsh-whale-island/room/bridge'],
  ]) {
    assert.equal(ownerRoute.kind,'exact')
    assert.equal(ownerRoute.path,routePath)
    assert.equal(ownerRoute.auth,'required')
    for(const principal of [undefined,{kind:'visitor'},{kind:'owner'}]){
      const result={writeHead(code){this.code=code},end(){}}
      await ownerRoute.handler({method:'GET'},result,{principal,signal:new AbortController().signal})
      assert.equal(result.code,principal?.kind==='owner'?405:403)
    }
  }
  const {handler, ...options} = route
  assert.deepEqual(options, {kind:'exact', path, auth:'required'})
  async function request(method, peer) {
    const result = {
      writeHead(status, headers) { Object.assign(this, {status, headers}) },
      end(body) { this.body = body },
    }
    await handler({method}, result, peer)
    return result
  }
  const peer = new AbortController()
  assert.equal((await request('GET')).status, 403)
  const get = await request('GET', peer)
  const html = await read('鲸屿-江南水院-3D.html')
  assert.equal(get.status, 200)
  assert.ok(get.body.equals(html))
  assert.equal(get.headers['Content-Length'], html.length)
  assert.equal(get.headers['Content-Type'], 'text/html; charset=utf-8')
  assert.match(get.headers['Content-Security-Policy'], /default-src 'none'/)
  const head = await request('HEAD', peer)
  assert.equal(head.status, 200)
  assert.deepEqual(head.headers, get.headers)
  assert.equal(head.body, undefined)
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const response = await request(method, peer)
    assert.equal(response.status, 405)
    assert.equal(response.headers.Allow, 'GET, HEAD')
    assert.equal(response.body, undefined)
  }
  peer.abort()
  assert.equal((await request('GET',peer)).status, 403)
  for(const dispose of disposers.reverse())dispose()
  assert.equal(registrations.size, 0)
})

test('the only client contribution is a sandboxed settings section with life and bridge forwarding', async t => {
  const source = await read('lib/client.js')
  const requests = []
  let client
  const window = {__ModuleLoader__: {load(module) { client = module }}}
  runInNewContext(String(source), {
    window,
    MessageChannel,
    AbortSignal,
    async fetch(endpoint, init) {
      requests.push({endpoint, init})
      return {
        ok: true,
        status: 200,
        async json() { return {endpoint, body: JSON.parse(init.body)} },
      }
    },
  })
  assert.equal(client.id, name)
  const plugin = client.factory(id => {
    assert.equal(id, 'react')
    return {createElement: (tag, props) => ({tag, props}),useMemo:run=>run()}
  })
  assert.deepEqual([...plugin.inject], ['slots'])
  const entries = []
  plugin.apply({slots:{
    inject(slot, run) { assert.equal(slot, 'settings.section'); return run() },
    register(meta, component) { entries.push({meta, component}) },
  }})
  assert.equal(entries.length, 1)
  const [{meta, component}] = entries
  assert.equal(meta.id, name)
  assert.equal(meta.name, 'settings.section')
  assert.equal(meta.label(), '鲸屿')
  const frame = component()
  assert.equal(frame.tag, 'iframe')
  assert.equal(frame.props.src, path)
  assert.equal(frame.props.sandbox, 'allow-scripts')
  assert.equal(frame.props.referrerPolicy, 'no-referrer')
  assert.equal(frame.props.allowFullScreen, true)
  assert.equal(typeof frame.props.onLoad,'function')

  let handshake
  let remotePort
  frame.props.onLoad({
    currentTarget: {
      contentWindow: {
        postMessage(msg, targetOrigin, ports) {
          handshake = {msg, targetOrigin}
          remotePort = ports[0]
        },
      },
    },
  })
  t.after(() => {
    remotePort?.close()
    frame.props.ref?.(null)
  })
  assert.deepEqual(handshake, {msg: 'whale-life-v1', targetOrigin: '*'})
  const replies = []
  await new Promise(resolve => {
    remotePort.onmessage = ({data}) => {
      replies.push(data)
      if (replies.length === 2) resolve()
    }
    remotePort.postMessage({id: 1, event: {type: 'sync'}})
    remotePort.postMessage({id: 2, channel: 'bridge', event: {action: 'status'}})
    remotePort.postMessage({id: 3, channel: 'unknown', event: {}})
  })
  assert.equal(requests.length, 2)
  assert.equal(requests[0].endpoint, '/dsh-whale-island/room/life')
  assert.equal(requests[0].init.credentials, 'same-origin')
  assert.equal(requests[0].init.headers['X-Whale-Island'], '1')
  assert.equal(requests[1].endpoint, '/dsh-whale-island/room/bridge')
  assert.equal(requests[1].init.credentials, 'same-origin')
  assert.equal(requests[1].init.headers['X-Whale-Island'], '1')
  assert.deepEqual(replies, [
    {id: 1, result: {endpoint: '/dsh-whale-island/room/life', body: {type: 'sync'}}},
    {id: 2, result: {endpoint: '/dsh-whale-island/room/bridge', body: {action: 'status'}}},
  ])
})
