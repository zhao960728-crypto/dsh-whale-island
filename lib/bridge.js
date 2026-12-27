import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultHome } from './archive.js'
import { createLetterMemory } from './memory.js'
import { exportSyncBundle, mergeSyncBundle, syncWithDirectory, validateSyncDir } from './sync.js'

const MAX_PAYLOAD_BYTES = 4096
const REQUEST_TIMEOUT_MS = 4500
const TTS_TIMEOUT_MS = 8000
const MAX_JSON_RESPONSE_BYTES = 64 * 1024
const MAX_TTS_AUDIO_BYTES = 512 * 1024
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000

const CITIES = {
  hangzhou: { latitude: 30.2741, longitude: 120.1551 },
  suzhou: { latitude: 31.2989, longitude: 120.5853 },
  shanghai: { latitude: 31.2304, longitude: 121.4737 },
  nanjing: { latitude: 32.0603, longitude: 118.7969 },
}

const ACTION_FIELDS = {
  status: ['action'],
  configure: [
    'action',
    'enabled',
    'baseUrl',
    'apiKey',
    'model',
    'weatherLive',
    'ttsEnabled',
    'ttsModel',
    'ttsVoice',
    'syncDir',
  ],
  weather: ['action', 'city'],
  polish: ['action', 'line', 'context'],
  reply: ['action', 'message', 'context'],
  record_letter: ['action', 'userText', 'replyText', 'weather', 'term', 'source'],
  memory: ['action', 'limit'],
  memory_clear: ['action'],
  reflect: ['action'],
  speak: ['action', 'text'],
  export_journal: ['action', 'snapshot'],
  export_backup: ['action'],
  import_backup: ['action', 'backup'],
  sync_export: ['action'],
  sync_import: ['action', 'bundle'],
  sync_dir: ['action', 'dir'],
}

const SNAPSHOT_FIELDS = [
  'term',
  'pentad',
  'weather',
  'bookTitle',
  'bookPage',
  'gardenStage',
  'latestMotif',
  'personalNote',
  'keepsakes',
]

const POLISH_SYSTEM_PROMPT =
  '你是住在江南水院的小屿，安静克制、不浮夸、不用表情符号，将给定时令与水院心境润色为不超过 48 字的简短汉语散文句，保持原意。'

const REPLY_SYSTEM_PROMPT =
  '你是住在江南水院的小屿，安静克制、不浮夸、不用表情符号。结合给定时令、水院心境与过往记忆，以不超过 90 字的简短汉语短笺温柔回应来信。'

const REFLECT_SYSTEM_PROMPT =
  '你是住在江南水院的小屿，请从近期往来短笺中提炼一条不超过 40 字的长期印象，安静克制、不用表情符号、不作总结套话。'

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyKeys(obj, allowed) {
  return Object.keys(obj).every(key => allowed.includes(key))
}

function maskKey(key) {
  if (!key) return ''
  if (key.length < 10) return '****'
  return `${key.slice(0, 3)}****${key.slice(-4)}`
}

/**
 * Validate baseUrl against SSRF: only https:// or http://127.0.0.1 / http://localhost are allowed.
 */
function normalizeBaseUrl(raw) {
  if (raw === '') return ''
  if (typeof raw !== 'string' || raw.length > 512) return null
  let url
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  if (url.username || url.password || url.search || url.hash) return null
  if (url.protocol === 'https:') {
    if (url.hostname === '169.254.169.254' || url.hostname === '0.0.0.0') return null
    return url.toString().replace(/\/+$/, '')
  }
  if (url.protocol === 'http:') {
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return null
    return url.toString().replace(/\/+$/, '')
  }
  return null
}

function mapWmoCode(code) {
  if (code === 0 || code === 1) return 'sun'
  if (code === 2 || code === 3) return 'cloud'
  if (code === 45 || code === 48) return 'mist'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow'
  if (code === 95 || code === 96 || code === 99) return 'storm'
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain'
  if (code >= 95) return 'storm'
  if (code >= 50) return 'rain'
  if (code >= 40) return 'mist'
  if (code >= 2) return 'cloud'
  return 'sun'
}

function sanitizeOutput(raw, maxChars) {
  if (typeof raw !== 'string') return ''
  let text = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[「『"'\u201c\u2018`]+|[」』"'\u201d\u2019`]+$/g, '')
    .trim()
  const chars = [...text]
  if (chars.length > maxChars) {
    text = chars.slice(0, maxChars).join('').trim()
  }
  return text
}

function formatContext(context) {
  if (context === undefined || context === null) return ''
  if (typeof context === 'string') return context.trim().slice(0, 400)
  if (isPlainObject(context)) {
    const parts = []
    for (const [key, val] of Object.entries(context)) {
      if (val === undefined || val === null) continue
      if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
        parts.push(`${key}: ${String(val).slice(0, 80)}`)
      }
      if (parts.length >= 12) break
    }
    return parts.join('；').slice(0, 400)
  }
  return ''
}

function formatRecalledContext(recalled) {
  if (!recalled) return ''
  const parts = []
  if (recalled.reflections?.length) {
    parts.push('长期印象：' + recalled.reflections.slice(0, 3).map(r => r.summary).join('；'))
  }
  if (recalled.matches?.length) {
    parts.push(
      '过往短笺：' +
        recalled.matches
          .slice(0, 3)
          .map(m => `[${m.term || m.weather || '往日'}] 问「${m.userText.slice(0, 30)}」答「${m.replyText.slice(0, 36)}」`)
          .join('；')
    )
  }
  return parts.join('\n')
}

function fail(reason, extra = {}) {
  return { ok: false, fallback: true, reason, ...extra }
}

export const BRIDGE_CLIENT_ERRORS = new Set([
  'invalid-payload',
  'payload-too-large',
  'unknown-action',
  'unexpected-fields',
  'invalid-city',
  'invalid-line',
  'invalid-message',
  'invalid-letter',
  'invalid-limit',
  'invalid-text',
  'invalid-enabled',
  'invalid-weather-live',
  'invalid-tts-enabled',
  'invalid-tts-model',
  'invalid-tts-voice',
  'invalid-base-url',
  'invalid-model',
  'invalid-api-key',
  'invalid-snapshot',
  'invalid-backup',
  'invalid-sync',
  'invalid-sync-dir',
])

const badRequest = fail

function formatCstDate(ms) {
  const cst = new Date(ms + 8 * 3600000)
  const y = cst.getUTCFullYear()
  const m = String(cst.getUTCMonth() + 1).padStart(2, '0')
  const d = String(cst.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function cleanSnapshotStr(value, maxChars) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  const chars = [...text]
  return chars.length > maxChars ? chars.slice(0, maxChars).join('').trim() : text
}

function normalizeSnapshot(snapshot) {
  if (snapshot === undefined) return {}
  if (!isPlainObject(snapshot) || !hasOnlyKeys(snapshot, SNAPSHOT_FIELDS)) return null
  const out = {}
  const limits = {
    term: 24,
    pentad: 32,
    weather: 24,
    bookTitle: 40,
    gardenStage: 32,
    latestMotif: 32,
    personalNote: 160,
  }
  for (const [key, max] of Object.entries(limits)) {
    if (snapshot[key] === undefined) continue
    const cleaned = cleanSnapshotStr(snapshot[key], max)
    if (cleaned === null) return null
    if (cleaned) out[key] = cleaned
  }
  if (snapshot.bookPage !== undefined && snapshot.bookPage !== null) {
    if (typeof snapshot.bookPage === 'number') {
      if (!Number.isSafeInteger(snapshot.bookPage) || snapshot.bookPage < 0 || snapshot.bookPage > 999) return null
      out.bookPage = String(snapshot.bookPage)
    } else if (typeof snapshot.bookPage === 'string') {
      const cleaned = cleanSnapshotStr(snapshot.bookPage, 24)
      if (!cleaned) out.bookPage = ''
      else out.bookPage = cleaned
    } else {
      return null
    }
  }
  if (snapshot.keepsakes !== undefined) {
    if (!Array.isArray(snapshot.keepsakes) || snapshot.keepsakes.length > 12) return null
    const items = []
    for (const item of snapshot.keepsakes) {
      if (typeof item === 'string') {
        const s = cleanSnapshotStr(item, 80)
        if (s) items.push(s)
      } else if (isPlainObject(item)) {
        const name = cleanSnapshotStr(item.name, 24)
        const spot = cleanSnapshotStr(item.spot, 24)
        const summary = cleanSnapshotStr(item.summary, 80)
        if (name === null || spot === null || summary === null) return null
        const label = [name, spot ? `（${spot}）` : '', summary ? `：${summary}` : ''].join('').trim()
        if (label) items.push(label)
      } else {
        return null
      }
    }
    out.keepsakes = items
  }
  return out
}

async function readBoundedBytes(response, maxBytes, tooLargeReason, streamFailReason) {
  const contentLength = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    try { await response.body?.cancel?.() } catch {}
    return { error: tooLargeReason }
  }
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader()
    const chunks = []
    let total = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const buf = Buffer.from(value)
        total += buf.length
        if (total > maxBytes) {
          try { await reader.cancel() } catch {}
          return { error: tooLargeReason }
        }
        chunks.push(buf)
      }
      return { buffer: Buffer.concat(chunks) }
    } catch {
      return { error: streamFailReason }
    }
  }
  const ab = await response.arrayBuffer()
  if (ab.byteLength > maxBytes) return { error: tooLargeReason }
  return { buffer: Buffer.from(ab) }
}

/**
 * Create a local Node bridge for weather, memory, reflection, TTS, and optional LLM polish/reply.
 * @param {object} [options]
 * @param {string} [options.home]
 * @param {typeof globalThis.fetch} [options.fetchImpl]
 * @param {() => number} [options.clock]
 */
export function createBridge({ home, fetchImpl = globalThis.fetch, clock = Date.now, archive = null, memory: externalMemory = null } = {}) {
  const weatherCache = new Map()
  const weatherInflight = new Map()
  const ownsMemory = !externalMemory
  const memory = externalMemory ?? createLetterMemory({ home, clock })
  let cachedConfig = null

  function resolveDir() {
    return home ?? defaultHome()
  }

  function configPath() {
    return join(resolveDir(), 'api.json')
  }

  function readStoredConfig() {
    const defaults = {
      enabled: false,
      baseUrl: '',
      apiKey: '',
      model: '',
      weatherLive: true,
      ttsEnabled: false,
      ttsModel: 'tts-1',
      ttsVoice: 'nova',
      syncDir: '',
    }
    try {
      const file = configPath()
      const st = statSync(file)
      if (cachedConfig && cachedConfig.mtimeMs === st.mtimeMs && cachedConfig.size === st.size) {
        return cachedConfig.data
      }
      const raw = readFileSync(file, 'utf8')
      if (raw.length > 8192) return defaults
      const parsed = JSON.parse(raw)
      if (!isPlainObject(parsed)) return defaults
      const normalizedUrl = typeof parsed.baseUrl === 'string' ? normalizeBaseUrl(parsed.baseUrl) : ''
      const normalizedSyncDir = typeof parsed.syncDir === 'string' ? validateSyncDir(parsed.syncDir) : ''
      const data = {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
        baseUrl: normalizedUrl ?? '',
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        model: typeof parsed.model === 'string' ? parsed.model : '',
        weatherLive: typeof parsed.weatherLive === 'boolean' ? parsed.weatherLive : true,
        ttsEnabled: typeof parsed.ttsEnabled === 'boolean' ? parsed.ttsEnabled : false,
        ttsModel: typeof parsed.ttsModel === 'string' && parsed.ttsModel.trim() ? parsed.ttsModel.trim() : 'tts-1',
        ttsVoice: typeof parsed.ttsVoice === 'string' && parsed.ttsVoice.trim() ? parsed.ttsVoice.trim() : 'nova',
        syncDir: normalizedSyncDir ?? '',
      }
      cachedConfig = { mtimeMs: st.mtimeMs, size: st.size, data }
      return data
    } catch {
      cachedConfig = null
      return defaults
    }
  }

  function writeStoredConfig(config) {
    const dir = resolveDir()
    mkdirSync(dir, { mode: 0o700, recursive: true })
    const file = configPath()
    const tmp = join(dir, `api.json.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
    try {
      writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600, encoding: 'utf8' })
      try { chmodSync(tmp, 0o600) } catch {}
      renameSync(tmp, file)
      try { chmodSync(file, 0o600) } catch {}
      const st = statSync(file)
      cachedConfig = { mtimeMs: st.mtimeMs, size: st.size, data: { ...config } }
    } catch (err) {
      try { unlinkSync(tmp) } catch {}
      throw err
    }
  }

  function effectiveConfig() {
    const stored = readStoredConfig()
    const envBase = process.env.WHALE_API_BASE ? normalizeBaseUrl(process.env.WHALE_API_BASE) : ''
    const envSyncDir = process.env.WHALE_SYNC_DIR ? validateSyncDir(process.env.WHALE_SYNC_DIR) : ''
    const baseUrl = stored.baseUrl || envBase || ''
    const apiKey = stored.apiKey || process.env.WHALE_API_KEY || ''
    const model = stored.model || process.env.WHALE_API_MODEL || ''
    const syncDir = stored.syncDir || envSyncDir || ''
    return {
      enabled: stored.enabled,
      baseUrl,
      apiKey,
      model,
      weatherLive: stored.weatherLive,
      ttsEnabled: stored.ttsEnabled,
      ttsModel: stored.ttsModel,
      ttsVoice: stored.ttsVoice,
      syncDir,
    }
  }

  function status() {
    const cfg = effectiveConfig()
    return {
      enabled: cfg.enabled,
      configured: Boolean(cfg.apiKey),
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      weatherLive: cfg.weatherLive,
      ttsEnabled: cfg.ttsEnabled,
      ttsModel: cfg.ttsModel,
      ttsVoice: cfg.ttsVoice,
      syncDir: cfg.syncDir,
      maskedKey: maskKey(cfg.apiKey),
    }
  }

  async function requestWeather(city) {
    if (typeof city !== 'string' || !Object.hasOwn(CITIES, city)) {
      return badRequest('invalid-city')
    }
    const cfg = effectiveConfig()
    if (!cfg.weatherLive) {
      return fail('weather-disabled', { city })
    }
    const now = clock()
    const cached = weatherCache.get(city)
    if (cached && now - cached.cachedAt < WEATHER_CACHE_TTL_MS && now >= cached.cachedAt) {
      return { ...cached.data, from: 'cache' }
    }
    const inflight = weatherInflight.get(city)
    if (inflight) {
      return { ...(await inflight) }
    }
    if (typeof fetchImpl !== 'function') {
      return fail('fetch-unavailable', { city })
    }
    const { latitude, longitude } = CITIES[city]
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      '&current=weather_code,temperature_2m,wind_speed_10m,wind_direction_10m&timezone=Asia%2FShanghai'
    const task = (async () => {
      try {
        const response = await fetchImpl(url, {
          method: 'GET',
          redirect: 'error',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
        if (!response?.ok) {
          return fail(`http-${response?.status ?? 'error'}`, { city })
        }
        const readRes = await readBoundedBytes(
          response,
          MAX_JSON_RESPONSE_BYTES,
          'response-too-large',
          'response-stream-failed'
        )
        if (readRes.error) return fail(readRes.error, { city })
        const data = JSON.parse(readRes.buffer.toString('utf8'))
        const current = data?.current
        if (
          !isPlainObject(current) ||
          typeof current.weather_code !== 'number' ||
          !Number.isFinite(current.temperature_2m)
        ) {
          return fail('invalid-weather-payload', { city })
        }
        const observedNow = clock()
        const result = {
          ok: true,
          city,
          weather: mapWmoCode(current.weather_code),
          temp: current.temperature_2m,
          wind: Number.isFinite(current.wind_speed_10m) ? current.wind_speed_10m : 0,
          from: 'open-meteo',
          observedAt: typeof current.time === 'string' ? current.time : new Date(observedNow).toISOString(),
        }
        for (const [key, entry] of weatherCache) {
          if (observedNow - entry.cachedAt >= WEATHER_CACHE_TTL_MS || observedNow < entry.cachedAt) {
            weatherCache.delete(key)
          }
        }
        weatherCache.set(city, { cachedAt: observedNow, data: result })
        return result
      } catch {
        return fail('weather-fetch-failed', { city })
      } finally {
        weatherInflight.delete(city)
      }
    })()
    weatherInflight.set(city, task)
    return { ...(await task) }
  }

  async function requestChat(systemPrompt, userPrompt, maxChars) {
    const cfg = effectiveConfig()
    if (!cfg.enabled || !cfg.apiKey) {
      return fail('not-configured')
    }
    const safeUrl = normalizeBaseUrl(cfg.baseUrl)
    if (!safeUrl) {
      return fail('invalid-base-url')
    }
    if (typeof fetchImpl !== 'function') {
      return fail('fetch-unavailable')
    }
    try {
      const response = await fetchImpl(`${safeUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model || 'deepseek-chat',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.6,
          max_tokens: maxChars * 3,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      if (!response?.ok) {
        return fail(`http-${response?.status ?? 'error'}`)
      }
      const readRes = await readBoundedBytes(
        response,
        MAX_JSON_RESPONSE_BYTES,
        'response-too-large',
        'response-stream-failed'
      )
      if (readRes.error) return fail(readRes.error)
      const data = JSON.parse(readRes.buffer.toString('utf8'))
      const content = data?.choices?.[0]?.message?.content
      const cleaned = sanitizeOutput(content, maxChars)
      if (!cleaned) {
        return fail('empty-response')
      }
      return { ok: true, text: cleaned }
    } catch {
      return fail('chat-fetch-failed')
    }
  }

  async function requestSpeech(text) {
    if (typeof text !== 'string') return badRequest('invalid-text')
    const trimmed = text.trim()
    const len = [...trimmed].length
    if (len < 1 || len > 120) return badRequest('invalid-text')

    const cfg = effectiveConfig()
    if (!cfg.enabled || !cfg.ttsEnabled || !cfg.apiKey) {
      return fail(!cfg.ttsEnabled ? 'tts-disabled' : 'not-configured')
    }
    const safeUrl = normalizeBaseUrl(cfg.baseUrl)
    if (!safeUrl) return fail('invalid-base-url')
    if (typeof fetchImpl !== 'function') return fail('fetch-unavailable')

    try {
      const response = await fetchImpl(`${safeUrl}/audio/speech`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.ttsModel || 'tts-1',
          voice: cfg.ttsVoice || 'nova',
          input: trimmed,
          response_format: 'mp3',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
      })
      if (!response?.ok) {
        return fail(`http-${response?.status ?? 'error'}`)
      }
      const readRes = await readBoundedBytes(
        response,
        MAX_TTS_AUDIO_BYTES,
        'audio-too-large',
        'tts-stream-failed'
      )
      if (readRes.error) return fail(readRes.error)
      if (!readRes.buffer.length) return fail('empty-audio')
      return {
        ok: true,
        mime: 'audio/mpeg',
        audioBase64: readRes.buffer.toString('base64'),
      }
    } catch {
      return fail('tts-fetch-failed')
    }
  }

  async function handleConfigure(payload) {
    const stored = readStoredConfig()
    let nextEnabled = stored.enabled
    if (payload.enabled !== undefined) {
      if (typeof payload.enabled !== 'boolean') return badRequest('invalid-enabled')
      nextEnabled = payload.enabled
    }
    let nextWeatherLive = stored.weatherLive
    if (payload.weatherLive !== undefined) {
      if (typeof payload.weatherLive !== 'boolean') return badRequest('invalid-weather-live')
      nextWeatherLive = payload.weatherLive
    }
    let nextBaseUrl = stored.baseUrl
    if (payload.baseUrl !== undefined) {
      const normalized = normalizeBaseUrl(payload.baseUrl)
      if (normalized === null) return badRequest('invalid-base-url')
      nextBaseUrl = normalized
    }
    let nextModel = stored.model
    if (payload.model !== undefined) {
      if (typeof payload.model !== 'string' || payload.model.length > 128 || /[\r\n]/.test(payload.model)) {
        return badRequest('invalid-model')
      }
      nextModel = payload.model.trim()
    }
    let nextApiKey = stored.apiKey
    if (payload.apiKey === null) {
      nextApiKey = ''
    } else if (payload.apiKey !== undefined) {
      if (typeof payload.apiKey !== 'string' || payload.apiKey.length > 512 || /[\r\n]/.test(payload.apiKey)) {
        return badRequest('invalid-api-key')
      }
      if (payload.apiKey !== '') {
        nextApiKey = payload.apiKey.trim()
      }
    }
    let nextTtsEnabled = stored.ttsEnabled
    if (payload.ttsEnabled !== undefined) {
      if (typeof payload.ttsEnabled !== 'boolean') return badRequest('invalid-tts-enabled')
      nextTtsEnabled = payload.ttsEnabled
    }
    let nextTtsModel = stored.ttsModel
    if (payload.ttsModel !== undefined) {
      if (typeof payload.ttsModel !== 'string' || payload.ttsModel.length > 64 || /[\r\n]/.test(payload.ttsModel)) {
        return badRequest('invalid-tts-model')
      }
      nextTtsModel = payload.ttsModel.trim() || 'tts-1'
    }
    let nextTtsVoice = stored.ttsVoice
    if (payload.ttsVoice !== undefined) {
      if (typeof payload.ttsVoice !== 'string' || payload.ttsVoice.length > 64 || /[\r\n]/.test(payload.ttsVoice)) {
        return badRequest('invalid-tts-voice')
      }
      nextTtsVoice = payload.ttsVoice.trim() || 'nova'
    }
    let nextSyncDir = stored.syncDir
    if (payload.syncDir !== undefined) {
      if (payload.syncDir === '' || payload.syncDir === null) {
        nextSyncDir = ''
      } else {
        const validated = validateSyncDir(payload.syncDir)
        if (!validated) return badRequest('invalid-sync-dir')
        nextSyncDir = validated
      }
    }
    try {
      writeStoredConfig({
        enabled: nextEnabled,
        baseUrl: nextBaseUrl,
        apiKey: nextApiKey,
        model: nextModel,
        weatherLive: nextWeatherLive,
        ttsEnabled: nextTtsEnabled,
        ttsModel: nextTtsModel,
        ttsVoice: nextTtsVoice,
        syncDir: nextSyncDir,
      })
    } catch {
      return fail('config-write-failed')
    }
    return { ok: true, ...status() }
  }

  async function handleReflect() {
    const cfg = effectiveConfig()
    if (!cfg.enabled || !cfg.apiKey || !normalizeBaseUrl(cfg.baseUrl)) {
      return fail('not-configured')
    }
    if (!memory.shouldReflect()) {
      return fail('nothing-to-reflect')
    }
    const pending = memory.unreflectedEntries().slice(-12)
    if (pending.length < 2) return fail('nothing-to-reflect')
    const lines = pending
      .map(e => `[${e.term || e.weather || '日常'}] 来信：${e.userText} / 回信：${e.replyText}`)
      .join('\n')
    const res = await requestChat(REFLECT_SYSTEM_PROMPT, lines, 40)
    if (!res.ok) return res
    const saved = memory.saveReflection(res.text, pending.map(e => e.id))
    if (!saved) return fail('empty-response')
    return { ok: true, reflection: saved }
  }

  async function handle(payload) {
    try {
      if (!isPlainObject(payload)) return badRequest('invalid-payload')
      if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_PAYLOAD_BYTES) {
        return badRequest('payload-too-large')
      }
      const action = payload.action
      if (typeof action !== 'string' || !Object.hasOwn(ACTION_FIELDS, action)) {
        return badRequest('unknown-action')
      }
      if (!hasOnlyKeys(payload, ACTION_FIELDS[action])) {
        return badRequest('unexpected-fields')
      }
      if (action === 'status') {
        return { ok: true, ...status() }
      }
      if (action === 'configure') {
        return await handleConfigure(payload)
      }
      if (action === 'weather') {
        return await requestWeather(payload.city)
      }
      if (action === 'polish') {
        if (typeof payload.line !== 'string' || !payload.line.trim() || [...payload.line].length > 200) {
          return badRequest('invalid-line')
        }
        const ctxText = formatContext(payload.context)
        const prompt = ctxText ? `时令与水院心境：${ctxText}\n原句：${payload.line.trim()}` : payload.line.trim()
        const res = await requestChat(POLISH_SYSTEM_PROMPT, prompt, 48)
        if (!res.ok) return { ...res, text: payload.line }
        return res
      }
      if (action === 'reply') {
        if (typeof payload.message !== 'string') return badRequest('invalid-message')
        const trimmed = payload.message.trim()
        const len = [...trimmed].length
        if (len < 1 || len > 160) return badRequest('invalid-message')

        const recalled = memory.recall(trimmed, { limit: 3 })
        const ctxText = formatContext(payload.context)
        const memText = formatRecalledContext(recalled)
        const sections = []
        if (ctxText) sections.push(`时令与水院心境：${ctxText}`)
        if (memText) sections.push(memText)
        sections.push(`来信：${trimmed}`)
        const prompt = sections.join('\n')

        const res = await requestChat(REPLY_SYSTEM_PROMPT, prompt, 90)
        if (!res.ok) {
          return { ...res, recalled }
        }
        const weather = isPlainObject(payload.context)
          ? String(payload.context.weather || payload.context.sky || '')
          : ''
        const term = isPlainObject(payload.context) ? String(payload.context.term || '') : ''
        const source = isPlainObject(payload.context) && payload.context.ink ? 'ink' : 'bridge'
        memory.record({ userText: trimmed, replyText: res.text, weather, term, source })
        return { ...res, recalled }
      }
      if (action === 'record_letter') {
        if (typeof payload.userText !== 'string' || typeof payload.replyText !== 'string') {
          return badRequest('invalid-letter')
        }
        if (payload.weather !== undefined && typeof payload.weather !== 'string') return badRequest('invalid-letter')
        if (payload.term !== undefined && typeof payload.term !== 'string') return badRequest('invalid-letter')
        if (payload.source !== undefined && typeof payload.source !== 'string') return badRequest('invalid-letter')
        const entry = memory.record({
          userText: payload.userText,
          replyText: payload.replyText,
          weather: payload.weather ?? '',
          term: payload.term ?? '',
          source: payload.source ?? 'local',
        })
        if (!entry) return badRequest('invalid-letter')
        return { ok: true, entry }
      }
      if (action === 'memory') {
        const limit = payload.limit === undefined ? 6 : payload.limit
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 120) {
          return badRequest('invalid-limit')
        }
        const { entries, reflections } = memory.recent(limit)
        return { ok: true, entries, reflections }
      }
      if (action === 'memory_clear') {
        memory.clear()
        return { ok: true }
      }
      if (action === 'reflect') {
        return await handleReflect()
      }
      if (action === 'speak') {
        return await requestSpeech(payload.text)
      }
      if (action === 'export_journal') {
        const snap = normalizeSnapshot(payload.snapshot)
        if (!snap) return badRequest('invalid-snapshot')
        const now = clock()
        const dateStr = formatCstDate(now)
        const { entries, reflections } = memory.recent(40)
        const lines = [`# 鲸屿纪念册 · ${dateStr}`, '']

        lines.push('## 时令物候与水院近况')
        lines.push(`- 日期：${dateStr}`)
        if (snap.term || snap.pentad) {
          lines.push(`- 时令物候：${[snap.term, snap.pentad].filter(Boolean).join(' · ')}`)
        }
        if (snap.weather) lines.push(`- 天色：${snap.weather}`)
        if (snap.bookTitle || snap.bookPage !== undefined) {
          const pageText = snap.bookPage ? `（第 ${snap.bookPage} 页）` : ''
          lines.push(`- 书卷：${snap.bookTitle || '檐下'}${pageText}`)
        }
        if (snap.gardenStage) lines.push(`- 庭院景致：${snap.gardenStage}`)
        if (snap.latestMotif) lines.push(`- 近作写生：${snap.latestMotif}`)
        if (snap.personalNote) lines.push(`- 心境留记：${snap.personalNote}`)
        lines.push('')

        lines.push('## 留痕小物')
        if (snap.keepsakes?.length) {
          for (const k of snap.keepsakes) lines.push(`- ${k}`)
        } else {
          lines.push('- 暂无留痕小物记录。')
        }
        lines.push('')

        lines.push('## 长期印象')
        if (reflections.length) {
          for (const r of reflections) {
            lines.push(`- [${formatCstDate(r.createdAt)}] ${r.summary}`)
          }
        } else {
          lines.push('- 暂无长期印象记录。')
        }
        lines.push('')

        lines.push('## 往来短笺')
        if (entries.length) {
          for (const e of entries) {
            const tag = [e.term, e.weather].filter(Boolean).join(' · ')
            const prefix = tag ? `[${formatCstDate(e.createdAt)} ${tag}]` : `[${formatCstDate(e.createdAt)}]`
            lines.push(`- ${prefix} 来信：${e.userText}`)
            lines.push(`  小屿回语：${e.replyText}`)
          }
        } else {
          lines.push('- 暂无往来短笺记录。')
        }

        return {
          ok: true,
          filename: `鲸屿纪念册-${dateStr}.md`,
          markdown: lines.join('\n'),
        }
      }
      if (action === 'export_backup') {
        const backup = memory.exportBackup()
        const dateStr = formatCstDate(clock())
        return {
          ok: true,
          filename: `鲸屿长信备份-${dateStr}.json`,
          backup,
        }
      }
      if (action === 'import_backup') {
        try {
          const stats = memory.importBackup(payload.backup)
          return { ok: true, ...stats }
        } catch (err) {
          if (err?.code === 'INVALID_BACKUP') return badRequest('invalid-backup')
          throw err
        }
      }
      if (action === 'sync_export') {
        if (!archive) return fail('archive-unavailable')
        const bundle = exportSyncBundle({ archive, memory, clock })
        const dateStr = formatCstDate(clock())
        return {
          ok: true,
          filename: `鲸屿同步包-${dateStr}.json`,
          bundle,
        }
      }
      if (action === 'sync_import') {
        if (!archive) return fail('archive-unavailable')
        try {
          return mergeSyncBundle({ archive, memory, bundle: payload.bundle })
        } catch (err) {
          if (err?.code === 'INVALID_SYNC') return badRequest('invalid-sync')
          throw err
        }
      }
      if (action === 'sync_dir') {
        if (!archive) return fail('archive-unavailable')
        const target = payload.dir !== undefined ? payload.dir : effectiveConfig().syncDir
        if (!validateSyncDir(target)) return badRequest('invalid-sync-dir')
        try {
          return syncWithDirectory(target, { archive, memory, clock })
        } catch (err) {
          if (err?.code === 'INVALID_SYNC_DIR') return badRequest('invalid-sync-dir')
          if (err?.code === 'INVALID_SYNC') return badRequest('invalid-sync')
          return fail('sync-dir-failed')
        }
      }
      return badRequest('unknown-action')
    } catch {
      return fail('internal-error')
    }
  }

  return { status, handle, close: () => { if (ownsMemory) memory.close() } }
}
