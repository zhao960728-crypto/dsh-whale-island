import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultHome } from './archive.js'

const MAX_PAYLOAD_BYTES = 4096
const REQUEST_TIMEOUT_MS = 4500
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000

const CITIES = {
  hangzhou: { latitude: 30.2741, longitude: 120.1551 },
  suzhou: { latitude: 31.2989, longitude: 120.5853 },
  shanghai: { latitude: 31.2304, longitude: 121.4737 },
  nanjing: { latitude: 32.0603, longitude: 118.7969 },
}

const ACTION_FIELDS = {
  status: ['action'],
  configure: ['action', 'enabled', 'baseUrl', 'apiKey', 'model', 'weatherLive'],
  weather: ['action', 'city'],
  polish: ['action', 'line', 'context'],
  reply: ['action', 'message', 'context'],
}

const POLISH_SYSTEM_PROMPT =
  '你是住在江南水院的小屿，安静克制、不浮夸、不用表情符号，将给定时令与水院心境润色为不超过 48 字的简短汉语散文句，保持原意。'

const REPLY_SYSTEM_PROMPT =
  '你是住在江南水院的小屿，安静克制、不浮夸、不用表情符号。结合给定时令与水院心境，以不超过 90 字的简短汉语短笺温柔回应来信。'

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
  'invalid-enabled',
  'invalid-weather-live',
  'invalid-base-url',
  'invalid-model',
  'invalid-api-key',
])

const badRequest = fail

/**
 * Create a local Node bridge for weather and optional LLM polish/reply without leaking credentials.
 * @param {object} [options]
 * @param {string} [options.home]
 * @param {typeof globalThis.fetch} [options.fetchImpl]
 * @param {() => number} [options.clock]
 */
export function createBridge({ home, fetchImpl = globalThis.fetch, clock = Date.now } = {}) {
  const weatherCache = new Map()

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
    }
    try {
      const file = configPath()
      if (!existsSync(file)) return defaults
      const raw = readFileSync(file, 'utf8')
      if (raw.length > 8192) return defaults
      const parsed = JSON.parse(raw)
      if (!isPlainObject(parsed)) return defaults
      const normalizedUrl = typeof parsed.baseUrl === 'string' ? normalizeBaseUrl(parsed.baseUrl) : ''
      return {
        enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : false,
        baseUrl: normalizedUrl ?? '',
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        model: typeof parsed.model === 'string' ? parsed.model : '',
        weatherLive: typeof parsed.weatherLive === 'boolean' ? parsed.weatherLive : true,
      }
    } catch {
      return defaults
    }
  }

  function writeStoredConfig(config) {
    const dir = resolveDir()
    mkdirSync(dir, { mode: 0o700, recursive: true })
    const file = configPath()
    writeFileSync(file, JSON.stringify(config, null, 2), { mode: 0o600, encoding: 'utf8' })
    try {
      chmodSync(file, 0o600)
    } catch {}
  }

  function effectiveConfig() {
    const stored = readStoredConfig()
    const envBase = process.env.WHALE_API_BASE ? normalizeBaseUrl(process.env.WHALE_API_BASE) : ''
    const baseUrl = stored.baseUrl || envBase || ''
    const apiKey = stored.apiKey || process.env.WHALE_API_KEY || ''
    const model = stored.model || process.env.WHALE_API_MODEL || ''
    return {
      enabled: stored.enabled,
      baseUrl,
      apiKey,
      model,
      weatherLive: stored.weatherLive,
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
    if (typeof fetchImpl !== 'function') {
      return fail('fetch-unavailable', { city })
    }
    const { latitude, longitude } = CITIES[city]
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      '&current=weather_code,temperature_2m,wind_speed_10m,wind_direction_10m&timezone=Asia%2FShanghai'
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      if (!response?.ok) {
        return fail(`http-${response?.status ?? 'error'}`, { city })
      }
      const data = await response.json()
      const current = data?.current
      if (
        !isPlainObject(current) ||
        typeof current.weather_code !== 'number' ||
        !Number.isFinite(current.temperature_2m)
      ) {
        return fail('invalid-weather-payload', { city })
      }
      const result = {
        ok: true,
        city,
        weather: mapWmoCode(current.weather_code),
        temp: current.temperature_2m,
        wind: Number.isFinite(current.wind_speed_10m) ? current.wind_speed_10m : 0,
        from: 'open-meteo',
        observedAt: typeof current.time === 'string' ? current.time : new Date(now).toISOString(),
      }
      weatherCache.set(city, { cachedAt: now, data: result })
      return result
    } catch {
      return fail('weather-fetch-failed', { city })
    }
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
      const data = await response.json()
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
    try {
      writeStoredConfig({
        enabled: nextEnabled,
        baseUrl: nextBaseUrl,
        apiKey: nextApiKey,
        model: nextModel,
        weatherLive: nextWeatherLive,
      })
    } catch {
      return fail('config-write-failed')
    }
    return { ok: true, ...status() }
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
        const ctxText = formatContext(payload.context)
        const prompt = ctxText ? `时令与水院心境：${ctxText}\n来信：${trimmed}` : trimmed
        return await requestChat(REPLY_SYSTEM_PROMPT, prompt, 90)
      }
      return badRequest('unknown-action')
    } catch {
      return fail('internal-error')
    }
  }

  return { status, handle }
}
