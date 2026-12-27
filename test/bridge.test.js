import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { MessageChannel } from 'node:worker_threads'
import { createBridge } from '../lib/bridge.js'
import { createArchive } from '../lib/archive.js'
import { openIsland } from '../lib/standalone.js'
import { apply } from '../lib/index.js'

async function tempHome(t) {
  const home = await mkdtemp(join(tmpdir(), 'whale-bridge-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return home
}

test('bridge stores api.json in isolated home, masks keys, preserves/clears key, and supports env fallback', async t => {
  const home = await tempHome(t)
  const bridge = createBridge({ home })

  const initial = bridge.status()
  assert.deepEqual(initial, {
    enabled: false,
    configured: false,
    baseUrl: '',
    model: '',
    weatherLive: true,
    ttsEnabled: false,
    ttsModel: 'tts-1',
    ttsVoice: 'nova',
    syncDir: '',
    maskedKey: '',
  })
  assert.equal(Object.hasOwn(initial, 'apiKey'), false)
  bridge.close()

  const configured = await bridge.handle({
    action: 'configure',
    enabled: true,
    baseUrl: 'https://api.deepseek.com/v1/',
    apiKey: 'sk-1234567890abcdef',
    model: 'deepseek-chat',
    weatherLive: true,
  })
  assert.equal(configured.ok, true)
  assert.equal(configured.enabled, true)
  assert.equal(configured.configured, true)
  assert.equal(configured.baseUrl, 'https://api.deepseek.com/v1')
  assert.equal(configured.model, 'deepseek-chat')
  assert.equal(configured.maskedKey, 'sk-****cdef')
  assert.equal(Object.hasOwn(configured, 'apiKey'), false)

  const rawFile = await readFile(join(home, 'api.json'), 'utf8')
  assert.equal(JSON.parse(rawFile).apiKey, 'sk-1234567890abcdef')
  if (process.platform !== 'win32') {
    const info = await stat(join(home, 'api.json'))
    assert.equal(info.mode & 0o777, 0o600)
  }

  // Empty string keeps existing key
  const kept = await bridge.handle({
    action: 'configure',
    apiKey: '',
    model: 'deepseek-reasoner',
  })
  assert.equal(kept.configured, true)
  assert.equal(kept.maskedKey, 'sk-****cdef')
  assert.equal(kept.model, 'deepseek-reasoner')

  // Null clears key
  const cleared = await bridge.handle({ action: 'configure', apiKey: null })
  assert.equal(cleared.configured, false)
  assert.equal(cleared.maskedKey, '')

  // Env fallback when stored fields are empty
  const prevEnv = {
    base: process.env.WHALE_API_BASE,
    key: process.env.WHALE_API_KEY,
    model: process.env.WHALE_API_MODEL,
  }
  t.after(() => {
    for (const [k, v] of [
      ['WHALE_API_BASE', prevEnv.base],
      ['WHALE_API_KEY', prevEnv.key],
      ['WHALE_API_MODEL', prevEnv.model],
    ]) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })
  const envHome = await tempHome(t)
  process.env.WHALE_API_BASE = 'https://api.openai.com/v1'
  process.env.WHALE_API_KEY = 'sk-envfallback9876'
  process.env.WHALE_API_MODEL = 'gpt-4o-mini'
  const envBridge = createBridge({ home: envHome })
  const envStatus = envBridge.status()
  assert.equal(envStatus.configured, true)
  assert.equal(envStatus.baseUrl, 'https://api.openai.com/v1')
  assert.equal(envStatus.model, 'gpt-4o-mini')
  assert.equal(envStatus.maskedKey, 'sk-****9876')
})

test('bridge blocks SSRF baseUrls and allows https or local loopback http only', async t => {
  const home = await tempHome(t)
  let called = 0
  const bridge = createBridge({
    home,
    fetchImpl: async () => {
      called++
      return new Response('{}', { status: 200 })
    },
  })

  for (const badUrl of [
    'http://example.com/v1',
    'http://169.254.169.254/latest',
    'http://10.0.0.1:8080/v1',
    'file:///etc/passwd',
    'https://user:pass@api.openai.com/v1',
    'https://169.254.169.254/v1',
  ]) {
    const res = await bridge.handle({ action: 'configure', baseUrl: badUrl })
    assert.equal(res.ok, false)
    assert.equal(res.fallback, true)
    assert.equal(res.reason, 'invalid-base-url')
  }
  assert.equal(bridge.status().baseUrl, '')

  for (const okUrl of ['http://127.0.0.1:11434/v1', 'http://localhost:8080/v1', 'https://api.openai.com/v1']) {
    const res = await bridge.handle({ action: 'configure', baseUrl: okUrl })
    assert.equal(res.ok, true)
    assert.equal(res.baseUrl, okUrl)
  }
  assert.equal(called, 0)
})

test('bridge maps WMO weather codes, caches for 15 minutes, and falls back gracefully on errors', async t => {
  const home = await tempHome(t)
  let now = 1_700_000_000_000
  let fetchCount = 0
  let nextMode = 'ok'
  let nextCode = 61

  const bridge = createBridge({
    home,
    clock: () => now,
    fetchImpl: async url => {
      fetchCount++
      assert.match(String(url), /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/)
      if (nextMode === 'throw') throw new Error('network down')
      if (nextMode === 'http500') return new Response('err', { status: 500 })
      return new Response(
        JSON.stringify({
          current: {
            weather_code: nextCode,
            temperature_2m: 18.5,
            wind_speed_10m: 9.2,
            wind_direction_10m: 120,
            time: '2025-04-12T10:00',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    },
  })

  const invalidCity = await bridge.handle({ action: 'weather', city: 'beijing' })
  assert.deepEqual(invalidCity, { ok: false, fallback: true, reason: 'invalid-city' })

  const first = await bridge.handle({ action: 'weather', city: 'hangzhou' })
  assert.deepEqual(first, {
    ok: true,
    city: 'hangzhou',
    weather: 'rain',
    temp: 18.5,
    wind: 9.2,
    from: 'open-meteo',
    observedAt: '2025-04-12T10:00',
  })
  assert.equal(fetchCount, 1)

  // Within 15 minutes -> memory cache hit
  now += 10 * 60 * 1000
  const cached = await bridge.handle({ action: 'weather', city: 'hangzhou' })
  assert.equal(cached.ok, true)
  assert.equal(cached.from, 'cache')
  assert.equal(fetchCount, 1)

  // Past 15 minutes -> refreshes and maps all WMO categories
  const expectedMap = [
    [0, 'sun', 'suzhou'],
    [2, 'cloud', 'shanghai'],
    [45, 'mist', 'nanjing'],
    [73, 'snow', 'suzhou'],
    [95, 'storm', 'shanghai'],
  ]
  for (const [code, expectedWeather, city] of expectedMap) {
    now += 16 * 60 * 1000
    nextCode = code
    const res = await bridge.handle({ action: 'weather', city })
    assert.equal(res.ok, true)
    assert.equal(res.weather, expectedWeather)
    assert.equal(res.from, 'open-meteo')
  }

  // Network error & HTTP 500 degrade gracefully without throwing
  now += 16 * 60 * 1000
  nextMode = 'throw'
  const errRes = await bridge.handle({ action: 'weather', city: 'hangzhou' })
  assert.equal(errRes.ok, false)
  assert.equal(errRes.fallback, true)

  nextMode = 'http500'
  const httpErr = await bridge.handle({ action: 'weather', city: 'hangzhou' })
  assert.equal(httpErr.ok, false)
  assert.equal(httpErr.fallback, true)
})

test('bridge handles polish and reply with sanitization, truncation, validation, and offline fallback', async t => {
  const home = await tempHome(t)
  let failNext = false
  let lastRequest = null

  const bridge = createBridge({
    home,
    fetchImpl: async (url, init) => {
      lastRequest = { url: String(url), body: JSON.parse(init.body), headers: init.headers }
      if (failNext) throw new Error('offline')
      const longText =
        '<think>思考</think><b>「' +
        '细雨湿了青砖院墙，檐角水珠一滴滴落进静水里，锦鲤缓缓摆尾游过荷影之间。' +
        '远处风声轻柔，屋里茶烟刚起，恰好适合静坐听雨看水波慢慢荡开一圈又一圈。'.repeat(2) +
        '🌸」</b>'
      return new Response(
        JSON.stringify({ choices: [{ message: { content: longText } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    },
  })

  try {
    // Unconfigured fallback preserves original line for polish and fails safely for reply
    const unconfPolish = await bridge.handle({ action: 'polish', line: '雨落檐前。', context: { season: 'spring' } })
    assert.deepEqual(unconfPolish, { ok: false, fallback: true, reason: 'not-configured', text: '雨落檐前。' })

    const unconfReply = await bridge.handle({ action: 'reply', message: '小屿，今天下雨了吗？', context: {} })
    assert.equal(unconfReply.ok, false)
    assert.equal(unconfReply.fallback, true)

    await bridge.handle({
      action: 'configure',
      enabled: true,
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test1234567890',
      model: 'deepseek-chat',
    })

    const polished = await bridge.handle({
      action: 'polish',
      line: '今天下雨了，院子很静。',
      context: { term: '谷雨', sky: 'rain' },
    })
    assert.equal(polished.ok, true)
    assert.equal(lastRequest.url, 'https://api.deepseek.com/v1/chat/completions')
    assert.equal(lastRequest.headers.Authorization, 'Bearer sk-test1234567890')
    assert.ok([...polished.text].length <= 48)
    assert.doesNotMatch(polished.text, /<think>|<b>|🌸/)

    const replied = await bridge.handle({
      action: 'reply',
      message: '院子里现在安静吗？',
      context: { term: '冬至', sky: 'snow' },
    })
    assert.equal(replied.ok, true)
    assert.ok([...replied.text].length <= 90)
    assert.doesNotMatch(replied.text, /<think>|<b>|🌸/)

    const inkReplied = await bridge.handle({
      action: 'reply',
      message: '【宣纸落墨】墨色沉稳，共 3 笔',
      context: { term: '谷雨', weather: 'rain', ink: 'dark' },
    })
    assert.equal(inkReplied.ok, true)
    const memRecent = await bridge.handle({ action: 'memory', limit: 10 })
    assert.equal(memRecent.ok, true)
    const byMsg = new Map(memRecent.entries.map(e => [e.userText, e]))
    assert.equal(byMsg.get('院子里现在安静吗？')?.source, 'bridge')
    assert.equal(byMsg.get('【宣纸落墨】墨色沉稳，共 3 笔')?.source, 'ink')

    // Reply length boundary 1..160
    const emptyReply = await bridge.handle({ action: 'reply', message: '   ', context: {} })
    assert.equal(emptyReply.ok, false)
    assert.equal(emptyReply.reason, 'invalid-message')
    const tooLongReply = await bridge.handle({ action: 'reply', message: '字'.repeat(161), context: {} })
    assert.equal(tooLongReply.ok, false)
    assert.equal(tooLongReply.reason, 'invalid-message')

    // Unexpected fields & >4KB payload rejection
    const extraField = await bridge.handle({ action: 'status', extra: 1 })
    assert.equal(extraField.ok, false)
    assert.equal(extraField.reason, 'unexpected-fields')
    const oversized = await bridge.handle({ action: 'polish', line: 'x'.repeat(4200) })
    assert.equal(oversized.ok, false)
    assert.equal(oversized.reason, 'payload-too-large')

    // Network failure fallback
    failNext = true
    const fallbackPolish = await bridge.handle({ action: 'polish', line: '原句不变', context: {} })
    assert.equal(fallbackPolish.ok, false)
    assert.equal(fallbackPolish.fallback, true)
    assert.equal(fallbackPolish.text, '原句不变')

    const fallbackReply = await bridge.handle({ action: 'reply', message: '晚安', context: {} })
    assert.equal(fallbackReply.ok, false)
    assert.equal(fallbackReply.fallback, true)
  } finally {
    bridge.close()
  }
})

test('HTTP bridge route enforces 403/405/413/415/400 boundaries and keeps room CSP strict', async t => {
  const home = await tempHome(t)
  const server = await openIsland({ home })
  const { url } = server
  t.after(() => server.close())

  const postBridge = (body, headers = {}) =>
    fetch(new URL('./bridge', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Whale-Island': '1', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })

  const room = await fetch(url, { method: 'HEAD' })
  assert.match(room.headers.get('content-security-policy'), /connect-src 'self'/)

  assert.equal((await fetch(new URL('./bridge', url), { method: 'GET' })).status, 405)
  assert.equal((await postBridge({ action: 'status' }, { origin: 'https://evil.invalid' })).status, 403)
  assert.equal((await postBridge({ action: 'status' }, { 'x-whale-island': '0' })).status, 403)
  assert.equal((await postBridge({ action: 'status' }, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await postBridge({ action: 'polish', line: 'a'.repeat(4097) })).status, 413)
  assert.equal((await postBridge('{bad json')).status, 400)
  assert.equal((await postBridge({ action: 'unknown' })).status, 400)
  assert.equal((await postBridge({ action: 'weather', city: 'tokyo' })).status, 400)

  const ok = await postBridge({ action: 'status' })
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('cache-control'), 'no-store')
  const json = await ok.json()
  assert.equal(json.ok, true)
  assert.equal(json.configured, false)
  assert.equal(Object.hasOwn(json, 'apiKey'), false)

  const mixedCt = await postBridge({ action: 'status' }, { 'Content-Type': 'Application/JSON; charset=utf-8' })
  assert.equal(mixedCt.status, 200)
})

test('DSH plugin exposes owner-only bridge route and cleans up on dispose', async () => {
  const registrations = []
  const disposers = []
  apply({
    effect(run) { disposers.push(run()) },
    webServer: {
      register(route) {
        registrations.push(route)
        return () => {
          const i = registrations.indexOf(route)
          if (i >= 0) registrations.splice(i, 1)
        }
      },
    },
  })
  const bridgeRoute = registrations.find(r => r.path === '/dsh-whale-island/room/bridge')
  assert.ok(bridgeRoute)
  assert.equal(bridgeRoute.kind, 'exact')
  assert.equal(bridgeRoute.auth, 'required')

  for (const principal of [undefined, { kind: 'visitor' }, { kind: 'owner' }]) {
    const res = { writeHead(code) { this.code = code }, end() {} }
    await bridgeRoute.handler({ method: 'GET' }, res, { principal, signal: new AbortController().signal })
    assert.equal(res.code, principal?.kind === 'owner' ? 405 : 403)
  }

  for (const dispose of disposers.reverse()) dispose()
  assert.equal(registrations.length, 0)
})

test('client.js forwards channel=bridge to /dsh-whale-island/room/bridge and keeps life default', async () => {
  const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  let client
  const requests = []
  const window = { __ModuleLoader__: { load(mod) { client = mod } } }
  runInNewContext(source, {
    window,
    MessageChannel,
    AbortSignal,
    fetch: async (url, init) => {
      requests.push({ url, body: JSON.parse(init.body) })
      return new Response(JSON.stringify({ ok: true, endpoint: url }), { status: 200 })
    },
  })
  const plugin = client.factory(() => ({
    createElement: (tag, props) => ({ tag, props }),
    useMemo: run => run(),
  }))
  let Comp
  plugin.apply({ slots: { inject: (_s, fn) => fn(), register: (_m, c) => { Comp = c } } })
  const frame = Comp()
  let transferredPort
  frame.props.onLoad({
    currentTarget: {
      contentWindow: {
        postMessage(_msg, _target, ports) { transferredPort = ports[0] },
      },
    },
  })
  const received = []
  transferredPort.onmessage = ({ data }) => received.push(data)
  transferredPort.postMessage({ id: 1, event: { type: 'sync' } })
  transferredPort.postMessage({ id: 2, channel: 'bridge', event: { action: 'status' } })
  await new Promise(r => setTimeout(r, 30))
  transferredPort.close()
  frame.props.ref(null)

  assert.equal(requests.length, 2)
  assert.equal(requests[0].url, '/dsh-whale-island/room/life')
  assert.equal(requests[1].url, '/dsh-whale-island/room/bridge')
  assert.deepEqual(received.map(r => r.result.endpoint), [
    '/dsh-whale-island/room/life',
    '/dsh-whale-island/room/bridge',
  ])
})

test('room/link.js bridgeTransport returns null on file:, fetches ./bridge locally, and shares MessagePort in iframe', async t => {
  const linkUrl = new URL('../lib/room/link.js', import.meta.url).href
  const prev = {
    location: globalThis.location,
    window: globalThis.window,
    parent: globalThis.parent,
    fetch: globalThis.fetch,
    EventSource: globalThis.EventSource,
  }
  t.after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete globalThis[k]
      else globalThis[k] = v
    }
  })

  // Fresh module load in iframe mode
  const listeners = new Map()
  const mockWin = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
  }
  mockWin.parent = { isParent: true }
  globalThis.window = mockWin
  globalThis.parent = mockWin.parent
  globalThis.location = { protocol: 'https:', origin: 'https://dsh.local', hostname: 'dsh.local', pathname: '/dsh-whale-island/room/index.html' }

  const { roomTransport, bridgeTransport } = await import(linkUrl + '?iframe=' + Date.now())
  const sendLife = roomTransport()
  const sendBridge = bridgeTransport()
  // Only one whale-life-v1 listener should be registered
  assert.equal(listeners.get('message')?.size, 1)

  const ch = new MessageChannel()
  const seen = []
  ch.port1.onmessage = ({ data }) => {
    seen.push(data)
    ch.port1.postMessage({ id: data.id, result: { echo: data.channel || 'life' } })
  }
  for (const fn of listeners.get('message')) {
    fn({ source: mockWin.parent, origin: 'https://dsh.local', data: 'whale-life-v1', ports: [ch.port2] })
  }

  const [r1, r2] = await Promise.all([
    sendLife({ type: 'sync' }),
    sendBridge({ action: 'status' }),
  ])
  ch.port1.close()
  ch.port2.close()
  assert.deepEqual(r1, { echo: 'life' })
  assert.deepEqual(r2, { echo: 'bridge' })
  assert.equal(seen.length, 2)
  assert.equal(seen[1].channel, 'bridge')

  // file: returns null
  globalThis.location = { protocol: 'file:', origin: 'null', hostname: '', pathname: '/room.html' }
  const fileMod = await import(linkUrl + '?file=' + Date.now())
  assert.equal(fileMod.bridgeTransport(), null)
  assert.equal(fileMod.roomTransport(), null)

  // Standalone loopback uses ./bridge
  const fetched = []
  globalThis.window = { ...mockWin, parent: mockWin }
  globalThis.window.parent = globalThis.window
  globalThis.location = {
    protocol: 'http:',
    origin: 'http://127.0.0.1:12345',
    hostname: '127.0.0.1',
    pathname: '/11111111-2222-3333-4444-555555555555/index.html',
  }
  globalThis.fetch = async (url, init) => {
    fetched.push({ url, body: JSON.parse(init.body) })
    return new Response(JSON.stringify({ ok: true, enabled: false }), { status: 200 })
  }
  const localMod = await import(linkUrl + '?local=' + Date.now())
  const localBridge = localMod.bridgeTransport()
  const localRes = await localBridge({ action: 'status' })
  assert.equal(localRes.ok, true)
  assert.equal(fetched[0].url, './bridge')
})

test('bridge integrates letter memory, recall, reflection, and backward-compatible TTS speak', async t => {
  const home = await tempHome(t)
  // Backward-compatible legacy api.json without tts fields
  await writeFile(
    join(home, 'api.json'),
    JSON.stringify({
      enabled: true,
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-legacy1234567890',
      model: 'deepseek-chat',
      weatherLive: true,
    }),
    'utf8'
  )

  let now = Date.UTC(2025, 11, 21, 10, 0, 0) // 2025-12-21 18:00 CST
  let chatReply = '屋檐下正落着细雨，我为你温着一壶茶。'
  let audioPayload = new Uint8Array([0x49, 0x44, 0x33, 0x01, 0x02])
  let audioContentLength = null
  let lastChatBody = null

  const bridge = createBridge({
    home,
    clock: () => now,
    fetchImpl: async (url, init) => {
      const sUrl = String(url)
      if (sUrl.endsWith('/chat/completions')) {
        lastChatBody = JSON.parse(init.body)
        return new Response(
          JSON.stringify({ choices: [{ message: { content: chatReply } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      }
      if (sUrl.endsWith('/audio/speech')) {
        const headers = new Headers({ 'Content-Type': 'audio/mpeg' })
        if (audioContentLength !== null) headers.set('Content-Length', String(audioContentLength))
        return new Response(audioPayload, { status: 200, headers })
      }
      return new Response('{}', { status: 404 })
    },
  })
  try {
    // Legacy api.json gets default TTS fields
    const legacyStatus = bridge.status()
    assert.equal(legacyStatus.ttsEnabled, false)
    assert.equal(legacyStatus.ttsModel, 'tts-1')
    assert.equal(legacyStatus.ttsVoice, 'nova')

    // Disabled TTS degrades gracefully
    const ttsOff = await bridge.handle({ action: 'speak', text: '雨声很轻。' })
    assert.equal(ttsOff.ok, false)
    assert.equal(ttsOff.fallback, true)
    assert.equal(ttsOff.reason, 'tts-disabled')

    // Record local fallback letter (e.g. from offline or inkpad)
    const rec = await bridge.handle({
      action: 'record_letter',
      userText: '窗前那株蜡梅开了几朵？',
      replyText: '东墙角才绽了两三点鹅黄。',
      weather: 'cloud',
      term: '冬至',
      source: 'inkpad',
    })
    assert.equal(rec.ok, true)

    // Reply recalls matching past correspondence and records the new reply
    const rep = await bridge.handle({
      action: 'reply',
      message: '蜡梅香气浓吗？',
      context: { term: '冬至', weather: 'rain' },
    })
    assert.equal(rep.ok, true)
    assert.equal(rep.text, chatReply)
    assert.equal(rep.recalled.matches.length, 1)
    assert.match(lastChatBody.messages[1].content, /蜡梅/)

    // Memory inspection
    const memView = await bridge.handle({ action: 'memory', limit: 6 })
    assert.equal(memView.ok, true)
    assert.equal(memView.entries.length, 2)

    // Reflection succeeds when >=2 unreflected letters exist and no prior reflection
    chatReply = '偏爱在冬至阴雨时看东墙蜡梅、听檐下煮茶。'
    const reflected = await bridge.handle({ action: 'reflect' })
    assert.equal(reflected.ok, true)
    assert.ok([...reflected.reflection.summary].length <= 40)

    // Same CST day reflect returns fallback
    const reflectAgain = await bridge.handle({ action: 'reflect' })
    assert.equal(reflectAgain.ok, false)
    assert.equal(reflectAgain.fallback, true)

    // Enable TTS and verify speak + 512KB guard
    const ttsCfg = await bridge.handle({
      action: 'configure',
      ttsEnabled: true,
      ttsModel: 'tts-1-hd',
      ttsVoice: 'alloy',
    })
    assert.equal(ttsCfg.ttsEnabled, true)
    assert.equal(ttsCfg.ttsModel, 'tts-1-hd')
    assert.equal(ttsCfg.ttsVoice, 'alloy')

    const spoken = await bridge.handle({ action: 'speak', text: '细雨渐歇，水波微动。' })
    assert.equal(spoken.ok, true)
    assert.equal(spoken.mime, 'audio/mpeg')
    assert.deepEqual(Buffer.from(spoken.audioBase64, 'base64'), Buffer.from(audioPayload))

    // Oversized audio (> 512KB) degrades gracefully
    audioContentLength = 600 * 1024
    const tooBigHeader = await bridge.handle({ action: 'speak', text: '再念一句。' })
    assert.equal(tooBigHeader.ok, false)
    assert.equal(tooBigHeader.fallback, true)
    assert.equal(tooBigHeader.reason, 'audio-too-large')

    audioContentLength = null
    audioPayload = new Uint8Array(520 * 1024)
    const tooBigBody = await bridge.handle({ action: 'speak', text: '再念一句。' })
    assert.equal(tooBigBody.ok, false)
    assert.equal(tooBigBody.fallback, true)
    assert.equal(tooBigBody.reason, 'audio-too-large')

    // Clear memory
    assert.deepEqual(await bridge.handle({ action: 'memory_clear' }), { ok: true })
    const afterClear = await bridge.handle({ action: 'memory' })
    assert.equal(afterClear.entries.length, 0)
    assert.equal(afterClear.reflections.length, 0)
  } finally {
    bridge.close()
  }
})

test('bridge caches api.json atomically, coalesces concurrent weather fetches, and bounds JSON responses to 64KB', async t => {
  const home = await tempHome(t)
  let weatherFetchCount = 0
  let releaseWeather
  let weatherMode = 'normal'
  let chatMode = 'normal'

  const bridge = createBridge({
    home,
    fetchImpl: async url => {
      const sUrl = String(url)
      if (sUrl.startsWith('https://api.open-meteo.com/')) {
        weatherFetchCount++
        if (weatherMode === 'inflight') {
          await new Promise(resolve => { releaseWeather = resolve })
          return new Response(
            JSON.stringify({
              current: { weather_code: 2, temperature_2m: 20.1, wind_speed_10m: 5.5, time: '2025-05-01T12:00' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        }
        if (weatherMode === 'oversize-header') {
          return new Response('{"current":{}}', {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Content-Length': String(80 * 1024) },
          })
        }
        if (weatherMode === 'oversize-body') {
          return new Response(JSON.stringify({ pad: 'x'.repeat(70 * 1024) }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
      }
      if (sUrl.endsWith('/chat/completions')) {
        if (chatMode === 'oversize-body') {
          return new Response(JSON.stringify({ choices: [{ message: { content: 'y'.repeat(70 * 1024) } }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
      }
      return new Response('{}', { status: 404 })
    },
  })

  try {
    // 1. Atomic write leaves no .tmp file and updates cache; external edit invalidates cache immediately
    await bridge.handle({
      action: 'configure',
      enabled: true,
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-atomic1234567890',
      model: 'deepseek-chat',
    })
    const files = await readdir(home)
    assert.equal(files.some(f => f.endsWith('.tmp')), false)
    assert.equal(bridge.status().model, 'deepseek-chat')
    assert.equal(bridge.status().model, 'deepseek-chat')

    // External modification with different size/mtime invalidates hot cache
    const external = JSON.parse(await readFile(join(home, 'api.json'), 'utf8'))
    external.model = 'deepseek-reasoner-v2'
    await new Promise(r => setTimeout(r, 25))
    await writeFile(join(home, 'api.json'), JSON.stringify(external, null, 2), 'utf8')
    assert.equal(bridge.status().model, 'deepseek-reasoner-v2')

    // 2. Concurrent weather requests for the same city coalesce into 1 fetchImpl call
    weatherMode = 'inflight'
    const p1 = bridge.handle({ action: 'weather', city: 'hangzhou' })
    const p2 = bridge.handle({ action: 'weather', city: 'hangzhou' })
    await new Promise(r => setTimeout(r, 15))
    assert.equal(weatherFetchCount, 1)
    releaseWeather()
    const [w1, w2] = await Promise.all([p1, p2])
    assert.equal(w1.ok, true)
    assert.equal(w2.ok, true)
    assert.equal(w1.weather, 'cloud')
    assert.equal(w2.weather, 'cloud')
    assert.equal(weatherFetchCount, 1)

    // 3. Oversized JSON responses (> 64KB) are rejected safely for both weather and chat
    weatherMode = 'oversize-header'
    const bigWeatherHeader = await bridge.handle({ action: 'weather', city: 'suzhou' })
    assert.equal(bigWeatherHeader.ok, false)
    assert.equal(bigWeatherHeader.fallback, true)
    assert.equal(bigWeatherHeader.reason, 'response-too-large')

    weatherMode = 'oversize-body'
    const bigWeatherBody = await bridge.handle({ action: 'weather', city: 'nanjing' })
    assert.equal(bigWeatherBody.ok, false)
    assert.equal(bigWeatherBody.fallback, true)
    assert.equal(bigWeatherBody.reason, 'response-too-large')

    chatMode = 'oversize-body'
    const bigChat = await bridge.handle({ action: 'polish', line: '风起檐下。', context: {} })
    assert.equal(bigChat.ok, false)
    assert.equal(bigChat.fallback, true)
    assert.equal(bigChat.reason, 'response-too-large')
    assert.equal(bigChat.text, '风起檐下。')
  } finally {
    bridge.close()
  }
})

test('bridge export_journal generates sanitized Chinese Markdown without leaking keys, URLs, paths, or usernames', async t => {
  const home = await tempHome(t)
  const now = Date.UTC(2025, 11, 21, 16, 30, 0) // 2025-12-22 00:30 CST
  const bridge = createBridge({ home, clock: () => now })
  try {
    await bridge.handle({
      action: 'configure',
      enabled: true,
      baseUrl: 'https://secret-llm.example.com/v1',
      apiKey: 'sk-supersecretkey9876543210',
      model: 'deepseek-chat',
    })
    await bridge.handle({
      action: 'record_letter',
      userText: '雪天水院安静吗？',
      replyText: '竹梢落了一点薄雪，檐下刚好安静。',
      weather: 'snow',
      term: '冬至',
      source: 'local',
    })

    // Invalid snapshot checks
    const badSnap = await bridge.handle({ action: 'export_journal', snapshot: 'bad' })
    assert.equal(badSnap.ok, false)
    assert.equal(badSnap.reason, 'invalid-snapshot')

    const extraSnap = await bridge.handle({ action: 'export_journal', snapshot: { extra: 1 } })
    assert.equal(extraSnap.ok, false)
    assert.equal(extraSnap.reason, 'invalid-snapshot')

    const exported = await bridge.handle({
      action: 'export_journal',
      snapshot: {
        term: '冬至',
        pentad: '蚯蚓结',
        weather: 'snow',
        bookTitle: '檐下',
        bookPage: 3,
        gardenStage: '冬梅初绽',
        latestMotif: '池畔',
        personalNote: '围炉煮茶。',
        keepsakes: [
          { name: '山茶干瓣', spot: '茶案一角', summary: '冬日初见' },
          '宣纸镇纸（书案左角）',
        ],
      },
    })
    assert.equal(exported.ok, true)
    assert.equal(exported.filename, '鲸屿纪念册-2025-12-22.md')
    assert.match(exported.markdown, /# 鲸屿纪念册 · 2025-12-22/)
    assert.match(exported.markdown, /冬至 · 蚯蚓结/)
    assert.match(exported.markdown, /山茶干瓣（茶案一角）：冬日初见/)
    assert.match(exported.markdown, /雪天水院安静吗？/)
    assert.match(exported.markdown, /竹梢落了一点薄雪/)

    // Security check: no API key, baseUrl, local path, or OS username leaked
    assert.equal(exported.markdown.includes('sk-supersecretkey9876543210'), false)
    assert.equal(exported.markdown.includes('secret-llm.example.com'), false)
    assert.equal(exported.markdown.includes(home), false)
    const osUser = userInfo().username
    if (osUser && osUser.length >= 3 && !exported.markdown.includes('鲸屿')) {
      assert.equal(exported.markdown.includes(osUser), false)
    }
    if (osUser && !'鲸屿纪念册'.includes(osUser) && !home.includes(osUser)) {
      assert.equal(exported.markdown.includes(osUser), false)
    }
  } finally {
    bridge.close()
  }
})

test('bridge export_backup and import_backup round-trip over handle and HTTP 4000B boundary', async t => {
  const homeA = await tempHome(t)
  const homeB = await tempHome(t)
  const now = Date.UTC(2026, 0, 15, 6, 0, 0) // 2026-01-15 14:00 CST
  const bridgeA = createBridge({ home: homeA, clock: () => now })
  const serverB = await openIsland({ home: homeB, clock: () => now })

  try {
    await bridgeA.handle({
      action: 'configure',
      enabled: true,
      baseUrl: 'https://secret.example.com/v1',
      apiKey: 'sk-backupsecret123456',
      model: 'deepseek-chat',
    })
    await bridgeA.handle({
      action: 'record_letter',
      userText: '小寒池水冷吗？',
      replyText: '锦鲤沉在水底慢慢游着。',
      weather: 'cloud',
      term: '小寒',
    })

    const exp = await bridgeA.handle({ action: 'export_backup' })
    assert.equal(exp.ok, true)
    assert.equal(exp.filename, '鲸屿长信备份-2026-01-15.json')
    const serialized = JSON.stringify(exp.backup)
    assert.equal(serialized.includes('sk-backupsecret123456'), false)
    assert.equal(serialized.includes('secret.example.com'), false)
    assert.equal(serialized.includes(homeA), false)

    const postB = body =>
      fetch(new URL('./bridge', serverB.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Whale-Island': '1' },
        body: JSON.stringify(body),
      })

    // Invalid backup returns 400 invalid-backup
    const badRes = await postB({ action: 'import_backup', backup: { schema: 99 } })
    assert.equal(badRes.status, 400)
    const badJson = await badRes.json()
    assert.equal(badJson.reason, 'invalid-backup')

    // Valid import over HTTP
    const okRes = await postB({ action: 'import_backup', backup: exp.backup })
    assert.equal(okRes.status, 200)
    assert.deepEqual(await okRes.json(), {
      ok: true,
      importedEntries: 1,
      importedReflections: 0,
      skipped: 0,
    })

    // Re-import is idempotent
    const dupRes = await postB({ action: 'import_backup', backup: exp.backup })
    assert.equal(dupRes.status, 200)
    assert.deepEqual(await dupRes.json(), {
      ok: true,
      importedEntries: 0,
      importedReflections: 0,
      skipped: 1,
    })
  } finally {
    bridgeA.close()
    await serverB.close()
  }
})

test('bridge supports syncDir, sync_export, sync_import, and sync_dir over handle and HTTP', async t => {
  const homeA = await tempHome(t)
  const homeB = await tempHome(t)
  const syncDir = await mkdtemp(join(tmpdir(), 'whale-bridge-sync-'))
  t.after(() => rm(syncDir, { recursive: true, force: true }))
  const now = Date.UTC(2026, 2, 10, 4, 0, 0)
  const archA = createArchive({ home: homeA, clock: () => now })
  const bridgeA = createBridge({ home: homeA, clock: () => now, archive: archA })
  const serverB = await openIsland({ home: homeB, clock: () => now })

  try {
    archA.update({ type: 'read', base: 0, page: 0, sky: 'sun' })
    await bridgeA.handle({
      action: 'record_letter',
      userText: '惊蛰桃树开芽了吗？',
      replyText: '墙角已经有两三点红苞。',
      weather: 'sun',
      term: '惊蛰',
    })

    // Relative / traversal syncDir rejected
    const badCfg = await bridgeA.handle({ action: 'configure', syncDir: '../outside' })
    assert.equal(badCfg.ok, false)
    assert.equal(badCfg.reason, 'invalid-sync-dir')

    const okCfg = await bridgeA.handle({ action: 'configure', syncDir })
    assert.equal(okCfg.ok, true)
    assert.equal(okCfg.syncDir, syncDir)

    const exp = await bridgeA.handle({ action: 'sync_export' })
    assert.equal(exp.ok, true)
    assert.equal(exp.filename, '鲸屿同步包-2026-03-10.json')

    const postB = body =>
      fetch(new URL('./bridge', serverB.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Whale-Island': '1' },
        body: JSON.stringify(body),
      })

    const badImport = await postB({ action: 'sync_import', bundle: { schema: 1, kind: 'wrong' } })
    assert.equal(badImport.status, 400)
    assert.equal((await badImport.json()).reason, 'invalid-sync')

    const okImport = await postB({ action: 'sync_import', bundle: exp.bundle })
    assert.equal(okImport.status, 200)
    const impJson = await okImport.json()
    assert.equal(impJson.ok, true)
    assert.equal(impJson.roomChanged, true)
    assert.equal(impJson.importedEntries, 1)

    const dirRes = await bridgeA.handle({ action: 'sync_dir' })
    assert.equal(dirRes.ok, true)
    assert.equal(dirRes.syncDir, syncDir)
  } finally {
    bridgeA.close()
    archA.close()
    await serverB.close()
  }
})
