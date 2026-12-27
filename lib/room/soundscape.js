const WEATHERS = new Set(['sun', 'cloud', 'mist', 'rain', 'storm', 'snow'])
const FADE_SECONDS = 0.6
const UPDATE_RAMP_SECONDS = 0.25
const SPEECH_FADE_SECONDS = 0.06
const RIPPLE_THROTTLE_MS = 75
const CHIME_THROTTLE_MS = 45
const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0]
const GUQIN_PENTATONIC_HZ = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25]

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const round4 = value => Math.round(value * 10000) / 10000

/**
 * Pure acoustic parameter solver for the Jiangnan waterside courtyard.
 * Distinguishes sheltered indoor eaves vs open-air pond courtyard across 6 weather states.
 */
export function computeAudioProfile(options = {}) {
  const {
    weather = 'sun',
    wet = 0,
    wind = 10,
    focus = 'home',
  } = options ?? {}

  const kind = WEATHERS.has(weather) ? weather : 'sun'
  const isIndoor = options?.indoor !== undefined ? Boolean(options.indoor) : focus !== 'garden'

  const windSpeed = Number.isFinite(wind) ? wind : 10
  const windNorm = clamp(windSpeed / 30, 0, 1.5)

  const defaultWet = kind === 'storm' ? 3 : kind === 'rain' ? 1.2 : kind === 'snow' ? 0.6 : 0
  const wetRaw = Number.isFinite(wet) && wet > 0 ? wet : defaultWet
  const wetFactor = clamp(wetRaw / 3, 0, 1.2)

  let rainGain = 0
  let lowpassHz = isIndoor ? 880 : 4400
  let dropletRate = 0
  let thunderRate = 0
  let windGain = 0
  let windHz = isIndoor ? 310 : 480
  let waterGain = isIndoor ? 0.008 : 0.042

  switch (kind) {
    case 'sun':
      lowpassHz = isIndoor ? 880 : 4400
      windGain = (isIndoor ? 0.012 : 0.026) + windNorm * (isIndoor ? 0.012 : 0.024)
      windHz = isIndoor ? 310 : 480
      waterGain = isIndoor ? 0.008 : 0.042
      break
    case 'cloud':
      lowpassHz = isIndoor ? 820 : 4200
      windGain = (isIndoor ? 0.018 : 0.036) + windNorm * (isIndoor ? 0.016 : 0.03)
      windHz = isIndoor ? 300 : 450
      waterGain = isIndoor ? 0.01 : 0.048
      break
    case 'mist':
      lowpassHz = isIndoor ? 760 : 3600
      windGain = (isIndoor ? 0.014 : 0.028) + windNorm * (isIndoor ? 0.01 : 0.02)
      windHz = isIndoor ? 250 : 370
      waterGain = isIndoor ? 0.009 : 0.044
      break
    case 'rain':
      rainGain = (isIndoor ? 0.16 : 0.24) + wetFactor * (isIndoor ? 0.1 : 0.14)
      lowpassHz = (isIndoor ? 920 : 4600) + wetFactor * (isIndoor ? 140 : 800)
      dropletRate = (isIndoor ? 0.7 : 2.6) + wetFactor * (isIndoor ? 0.9 : 2.4)
      windGain = (isIndoor ? 0.024 : 0.05) + windNorm * (isIndoor ? 0.02 : 0.04)
      windHz = isIndoor ? 280 : 420
      waterGain = (isIndoor ? 0.016 : 0.082) + wetFactor * (isIndoor ? 0.008 : 0.032)
      break
    case 'storm':
      rainGain = (isIndoor ? 0.26 : 0.36) + wetFactor * (isIndoor ? 0.12 : 0.16)
      lowpassHz = (isIndoor ? 1050 : 5200) + wetFactor * (isIndoor ? 150 : 800)
      dropletRate = (isIndoor ? 1.3 : 4.2) + wetFactor * (isIndoor ? 1.1 : 3.0)
      thunderRate = isIndoor ? 0.08 : 0.12
      windGain = (isIndoor ? 0.052 : 0.105) + windNorm * (isIndoor ? 0.035 : 0.07)
      windHz = isIndoor ? 260 : 390
      waterGain = (isIndoor ? 0.022 : 0.105) + wetFactor * (isIndoor ? 0.01 : 0.04)
      break
    case 'snow':
      lowpassHz = isIndoor ? 680 : 3200
      windGain = (isIndoor ? 0.036 : 0.068) + windNorm * (isIndoor ? 0.018 : 0.034)
      windHz = isIndoor ? 175 : 225
      waterGain = isIndoor ? 0.005 : 0.022
      break
  }

  return {
    weather: kind,
    indoor: isIndoor,
    focus,
    rainGain: round4(rainGain),
    lowpassHz: round4(lowpassHz),
    dropletRate: round4(dropletRate),
    thunderRate: round4(thunderRate),
    windGain: round4(windGain),
    windHz: round4(windHz),
    waterGain: round4(waterGain),
  }
}

function crossfadeLoop(data, fadeSamples) {
  const len = data.length
  const fade = Math.min(fadeSamples, Math.floor(len / 4))
  for (let i = 0; i < fade; i++) {
    const t = i / fade
    const tail = len - fade + i
    data[i] = data[i] * t + data[tail] * (1 - t)
  }
}

function createPinkNoiseBuffer(ctx, seconds = 4) {
  const sampleRate = ctx.sampleRate || 44100
  const length = Math.max(256, Math.floor(sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1
    b0 = 0.99886 * b0 + white * 0.0555179
    b1 = 0.99332 * b1 + white * 0.0750759
    b2 = 0.969 * b2 + white * 0.153852
    b3 = 0.8665 * b3 + white * 0.3104856
    b4 = 0.55 * b4 + white * 0.5329522
    b5 = -0.7616 * b5 - white * 0.016898
    data[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11, -1, 1)
    b6 = white * 0.115926
  }
  crossfadeLoop(data, Math.floor(sampleRate * 0.08))
  return buffer
}

function createBrownNoiseBuffer(ctx, seconds = 4) {
  const sampleRate = ctx.sampleRate || 44100
  const length = Math.max(256, Math.floor(sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    data[i] = clamp(last * 3.2, -1, 1)
  }
  crossfadeLoop(data, Math.floor(sampleRate * 0.08))
  return buffer
}

function createDropletBuffer(ctx, baseFreq = 960, decayRate = 38, duration = 0.12) {
  const sampleRate = ctx.sampleRate || 44100
  const length = Math.max(64, Math.floor(sampleRate * duration))
  const buffer = ctx.createBuffer(1, length, sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate
    const attack = Math.min(1, t / 0.002)
    // Damped sinusoidal micro-pulse: exp(-t) * sin(t)
    data[i] = attack * Math.exp(-t * decayRate) * Math.sin(2 * Math.PI * baseFreq * t)
  }
  return buffer
}

function rampParam(param, target, seconds, now) {
  if (!param) return
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now)
  }
  if (seconds > 0 && typeof param.linearRampToValueAtTime === 'function') {
    if (typeof param.setValueAtTime === 'function') {
      const current = Number.isFinite(param.value) ? param.value : target
      param.setValueAtTime(current, now)
    }
    param.linearRampToValueAtTime(target, now + seconds)
  } else {
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(target, now)
    }
    param.value = target
  }
}

function safeCall(fn) {
  try {
    const result = fn?.()
    if (result && typeof result.catch === 'function') result.catch(() => {})
  } catch {
    // Ignore Web Audio environment/disposal errors
  }
}

function decodeBase64ToArrayBuffer(base64) {
  if (typeof base64 !== 'string') return null
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '')
  if (!cleaned) return null
  try {
    if (typeof globalThis.atob === 'function') {
      const binary = globalThis.atob(cleaned)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i)
      }
      return bytes.buffer
    }
    if (typeof globalThis.Buffer === 'function') {
      const buf = globalThis.Buffer.from(cleaned, 'base64')
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    }
  } catch {
    return null
  }
  return null
}

function sameProfile(a, b) {
  if (!a || !b) return false
  return (
    a.weather === b.weather &&
    a.indoor === b.indoor &&
    a.rainGain === b.rainGain &&
    a.lowpassHz === b.lowpassHz &&
    a.dropletRate === b.dropletRate &&
    a.thunderRate === b.thunderRate &&
    a.windGain === b.windGain &&
    a.windHz === b.windHz &&
    a.waterGain === b.waterGain
  )
}

function decodeAudioBuffer(ctx, arrayBuffer) {
  if (!ctx || typeof ctx.decodeAudioData !== 'function' || !arrayBuffer) {
    return Promise.resolve(null)
  }
  return new Promise(resolve => {
    let settled = false
    const finish = value => {
      if (settled) return
      settled = true
      resolve(value || null)
    }
    try {
      const maybePromise = ctx.decodeAudioData(
        arrayBuffer,
        decoded => finish(decoded),
        () => finish(null),
      )
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(finish, () => finish(null))
      }
    } catch {
      finish(null)
    }
  })
}

/**
 * Generate a stereo exponentially decaying room impulse response AudioBuffer.
 */
export function createRoomIR(ctx, duration = 0.45, decay = 2.8) {
  if (!ctx || typeof ctx.createBuffer !== 'function') return null
  try {
    const sampleRate = ctx.sampleRate || 44100
    const dur = clamp(Number.isFinite(duration) ? duration : 0.45, 0.05, 4)
    const rate = clamp(Number.isFinite(decay) ? decay : 2.8, 0.5, 10)
    const length = Math.max(64, Math.floor(sampleRate * dur))
    const buffer = ctx.createBuffer(2, length, sampleRate)
    const attackSamples = Math.max(1, Math.floor(sampleRate * 0.002))
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch)
      for (let i = 0; i < length; i++) {
        const onset = i < attackSamples ? i / attackSamples : 1
        const env = onset * Math.exp((-rate * i) / length)
        data[i] = (Math.random() * 2 - 1) * env
      }
    }
    return buffer
  } catch {
    return null
  }
}

const FEMALE_ZH_RE = /xiaoxiao|xiaoyi|huihui|yaoyao|tingting|meijia|female|女/i
const ZH_CN_RE = /^zh[-_]?cn\b/i
const ZH_ANY_RE = /^zh\b/i

function pickChineseVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null
  let cnFemale = null
  let cnAny = null
  let zhAny = null
  for (const voice of voices) {
    const lang = String(voice?.lang || '')
    const name = String(voice?.name || '')
    if (ZH_CN_RE.test(lang)) {
      if (!cnFemale && FEMALE_ZH_RE.test(name)) cnFemale = voice
      if (!cnAny) cnAny = voice
    } else if (!zhAny && ZH_ANY_RE.test(lang)) {
      zhAny = voice
    }
  }
  return cnFemale || cnAny || zhAny || null
}

/**
 * Check whether native Web Speech synthesis is available in this runtime.
 */
export function canSpeakLocal() {
  return Boolean(
    globalThis.speechSynthesis &&
    typeof globalThis.speechSynthesis.speak === 'function' &&
    typeof globalThis.SpeechSynthesisUtterance === 'function',
  )
}

function dispatchLocalUtterance(text, options = {}, hooks = {}) {
  if (!canSpeakLocal() || typeof text !== 'string') return null
  const trimmed = text.trim()
  if (!trimmed) return null
  try {
    const synth = globalThis.speechSynthesis
    safeCall(() => synth.cancel?.())
    const utterance = new globalThis.SpeechSynthesisUtterance(trimmed)
    utterance.lang = typeof options.lang === 'string' && options.lang ? options.lang : 'zh-CN'
    utterance.rate = Number.isFinite(options.rate) ? options.rate : 0.94
    utterance.pitch = Number.isFinite(options.pitch) ? options.pitch : 1.05
    if (Number.isFinite(options.volume)) utterance.volume = clamp(options.volume, 0, 1)
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : []
    const preferred = pickChineseVoice(voices)
    if (preferred) utterance.voice = preferred
    if (typeof hooks.onEnd === 'function') utterance.onend = hooks.onEnd
    if (typeof hooks.onError === 'function') utterance.onerror = hooks.onError
    synth.speak(utterance)
    return utterance
  } catch {
    return null
  }
}

/**
 * Speak short Chinese text using the browser's native SpeechSynthesis API.
 * Returns false gracefully when unsupported.
 */
export function speakLocal(text, options = {}) {
  return Boolean(dispatchLocalUtterance(text, options))
}

/**
 * Create a lazily initialized procedural Web Audio soundscape controller.
 * Degrades to a safe no-op when AudioContext is absent or fails to construct.
 */
export function createSoundscape(AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext) {
  let ctx = null
  let nodes = null
  let enabled = false
  let guqin = false
  let disposed = false
  let hidden = Boolean(typeof globalThis.document !== 'undefined' && globalThis.document?.hidden)
  let params = { weather: 'sun', wet: 0, wind: 10, indoor: true, focus: 'home' }
  let profile = computeAudioProfile(params)
  let dropletTimer = null
  let thunderTimer = null
  let guqinTimer = null
  const pendingTimers = new Set()
  let lastRippleAt = -Infinity
  let lastChimeAt = -Infinity
  let speechToken = 0
  let activeSpeech = null
  let localSpeechActive = false
  let localSpeechStartMs = 0
  let localSpeechTimer = null
  let localUtterance = null
  let smoothedSpeechLevel = 0
  let speechFloatBuf = null
  let speechByteBuf = null

  function scheduleTrackedTimeout(fn, ms) {
    if (disposed) return null
    const id = setTimeout(() => {
      pendingTimers.delete(id)
      if (disposed) return
      fn()
    }, ms)
    id?.unref?.()
    pendingTimers.add(id)
    return id
  }

  function clearTrackedTimeout(id) {
    if (id === null || id === undefined) return
    clearTimeout(id)
    pendingTimers.delete(id)
  }

  function clearScheduledTimers() {
    if (dropletTimer !== null) {
      clearTrackedTimeout(dropletTimer)
      dropletTimer = null
    }
    if (thunderTimer !== null) {
      clearTrackedTimeout(thunderTimer)
      thunderTimer = null
    }
    if (guqinTimer !== null) {
      clearTrackedTimeout(guqinTimer)
      guqinTimer = null
    }
  }

  function clearAllTrackedTimers() {
    for (const id of pendingTimers) {
      clearTimeout(id)
    }
    pendingTimers.clear()
    dropletTimer = null
    thunderTimer = null
    guqinTimer = null
  }

  function autoDisconnectTransient(emitter, transientNodes, fallbackMs) {
    let cleaned = false
    let fallbackTimer = null
    const cleanup = () => {
      if (cleaned) return
      cleaned = true
      if (fallbackTimer !== null) {
        clearTrackedTimeout(fallbackTimer)
        fallbackTimer = null
      }
      if (emitter) emitter.onended = null
      for (const node of transientNodes) {
        safeCall(() => node?.disconnect?.())
      }
    }
    if (emitter) emitter.onended = cleanup
    if (Number.isFinite(fallbackMs) && fallbackMs > 0) {
      fallbackTimer = scheduleTrackedTimeout(cleanup, fallbackMs)
    }
    return cleanup
  }

  function connectWithPan(node, destination, pan = 0, transientList = null) {
    const clampedPan = clamp(Number.isFinite(pan) ? pan : 0, -0.75, 0.75)
    if (typeof ctx?.createStereoPanner === 'function') {
      try {
        const panner = ctx.createStereoPanner()
        if (panner.pan) {
          if (typeof panner.pan.setValueAtTime === 'function') {
            panner.pan.setValueAtTime(clampedPan, ctx.currentTime ?? 0)
          }
          panner.pan.value = clampedPan
        }
        node.connect(panner)
        panner.connect(destination)
        if (Array.isArray(transientList)) transientList.push(panner)
        return panner
      } catch {
        // Fallback to direct destination connection
      }
    }
    node.connect(destination)
    return null
  }

  function isActive() {
    return enabled && !hidden && !disposed && Boolean(ctx && nodes)
  }

  function triggerDroplet() {
    if (!isActive() || profile.dropletRate <= 0) return
    try {
      const now = ctx.currentTime ?? 0
      const src = ctx.createBufferSource()
      src.buffer = nodes.dropletBuffer
      if (src.playbackRate) {
        src.playbackRate.value = profile.indoor
          ? 0.62 + Math.random() * 0.42
          : 0.9 + Math.random() * 0.85
      }
      const gain = ctx.createGain()
      gain.gain.value = (profile.indoor ? 0.09 : 0.14) * (0.5 + Math.random() * 0.7)
      const pan = profile.indoor
        ? (Math.random() * 2 - 1) * 0.55
        : (Math.random() * 2 - 1) * 0.35
      const transient = [src, gain]
      src.connect(gain)
      connectWithPan(gain, nodes.sfxBus || nodes.sceneLowpass, pan, transient)
      autoDisconnectTransient(src, transient, 240)
      src.start?.(now)
      src.stop?.(now + 0.14)
    } catch {
      // Safe no-op on partial audio mocks
    }
  }

  function scheduleDroplets() {
    if (dropletTimer !== null) {
      clearTrackedTimeout(dropletTimer)
      dropletTimer = null
    }
    if (!isActive() || profile.dropletRate <= 0) return
    const meanMs = 1000 / Math.max(0.1, profile.dropletRate)
    const delayMs = clamp(meanMs * (0.45 + Math.random() * 1.1), 80, 6000)
    dropletTimer = scheduleTrackedTimeout(() => {
      dropletTimer = null
      if (!isActive() || profile.dropletRate <= 0) return
      triggerDroplet()
      scheduleDroplets()
    }, delayMs)
  }

  function triggerThunder() {
    if (!isActive() || profile.thunderRate <= 0) return
    try {
      const now = ctx.currentTime ?? 0
      const duration = 2.6 + Math.random() * 1.8
      const src = ctx.createBufferSource()
      src.buffer = nodes.brownBuffer
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = profile.indoor ? 85 : 115
      const gain = ctx.createGain()
      const peak = (profile.indoor ? 0.24 : 0.34) * (0.7 + Math.random() * 0.5)
      if (typeof gain.gain.setValueAtTime === 'function' && typeof gain.gain.linearRampToValueAtTime === 'function') {
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.linearRampToValueAtTime(peak, now + 0.45)
        gain.gain.linearRampToValueAtTime(peak * 0.55, now + duration * 0.45)
        gain.gain.linearRampToValueAtTime(0.0001, now + duration)
      } else {
        gain.gain.value = peak * 0.4
      }
      src.connect(filter)
      filter.connect(gain)
      gain.connect(nodes.masterGain)
      autoDisconnectTransient(src, [src, filter, gain], Math.ceil((duration + 0.2) * 1000))
      src.start?.(now)
      src.stop?.(now + duration + 0.05)
    } catch {
      // Safe no-op on partial audio mocks
    }
  }

  function scheduleThunder() {
    if (thunderTimer !== null) {
      clearTrackedTimeout(thunderTimer)
      thunderTimer = null
    }
    if (!isActive() || profile.thunderRate <= 0) return
    const meanMs = 1000 / Math.max(0.02, profile.thunderRate)
    const delayMs = clamp(meanMs * (0.55 + Math.random() * 0.9), 2000, 22000)
    thunderTimer = scheduleTrackedTimeout(() => {
      thunderTimer = null
      if (!isActive() || profile.thunderRate <= 0) return
      triggerThunder()
      scheduleThunder()
    }, delayMs)
  }

  function triggerGuqin() {
    if (!isActive() || !guqin || typeof ctx.createOscillator !== 'function') return
    try {
      const now = ctx.currentTime ?? 0
      const noteCount = Math.random() < 0.38 ? 2 : 1
      let lastIndex = -1
      let lastPan = 0
      for (let i = 0; i < noteCount; i++) {
        let idx = Math.floor(Math.random() * GUQIN_PENTATONIC_HZ.length)
        if (idx === lastIndex) idx = (idx + 1) % GUQIN_PENTATONIC_HZ.length
        lastIndex = idx
        const notePan = clamp(
          i === 0 ? (Math.random() * 2 - 1) * 0.4 : -lastPan * (0.6 + Math.random() * 0.4),
          -0.4,
          0.4,
        )
        lastPan = notePan
        const baseFreq = GUQIN_PENTATONIC_HZ[idx]
        const startAt = now + (i === 0 ? 0 : 0.32 + Math.random() * 0.25)
        const partials = [
          { freq: baseFreq, amp: 0.022, decay: 2.6 },
          { freq: baseFreq * 2, amp: 0.0085, decay: 1.55 },
          { freq: baseFreq * 3, amp: 0.0035, decay: 0.95 },
        ]
        for (const part of partials) {
          const osc = ctx.createOscillator()
          osc.type = 'sine'
          if (osc.frequency) {
            osc.frequency.setValueAtTime?.(part.freq, startAt)
          }
          const gain = ctx.createGain()
          if (typeof gain.gain.setValueAtTime === 'function') {
            gain.gain.setValueAtTime(0.0001, startAt)
            gain.gain.linearRampToValueAtTime?.(part.amp, startAt + 0.016)
            if (typeof gain.gain.exponentialRampToValueAtTime === 'function') {
              gain.gain.exponentialRampToValueAtTime(0.0001, startAt + part.decay)
            } else {
              gain.gain.linearRampToValueAtTime?.(0.0001, startAt + part.decay)
            }
          } else {
            gain.gain.value = part.amp * 0.4
          }
          const transient = [osc, gain]
          osc.connect(gain)
          connectWithPan(gain, nodes.sfxBus || nodes.sceneLowpass, notePan, transient)
          autoDisconnectTransient(
            osc,
            transient,
            Math.ceil(((startAt - now) + part.decay + 0.15) * 1000),
          )
          osc.start?.(startAt)
          osc.stop?.(startAt + part.decay + 0.05)
        }
      }
    } catch {
      // Safe no-op on partial audio mocks
    }
  }

  function scheduleGuqin() {
    if (guqinTimer !== null) {
      clearTrackedTimeout(guqinTimer)
      guqinTimer = null
    }
    if (!isActive() || !guqin) return
    const delayMs = 14000 + Math.random() * 14000
    guqinTimer = scheduleTrackedTimeout(() => {
      guqinTimer = null
      if (!isActive() || !guqin) return
      triggerGuqin()
      scheduleGuqin()
    }, delayMs)
  }

  function syncTimers() {
    if (isActive()) {
      if (profile.dropletRate > 0) {
        if (dropletTimer === null) scheduleDroplets()
      } else if (dropletTimer !== null) {
        clearTrackedTimeout(dropletTimer)
        dropletTimer = null
      }
      if (profile.thunderRate > 0) {
        if (thunderTimer === null) scheduleThunder()
      } else if (thunderTimer !== null) {
        clearTrackedTimeout(thunderTimer)
        thunderTimer = null
      }
      if (guqin) {
        if (guqinTimer === null) scheduleGuqin()
      } else if (guqinTimer !== null) {
        clearTrackedTimeout(guqinTimer)
        guqinTimer = null
      }
    } else {
      clearScheduledTimers()
    }
  }

  function ensureContext() {
    if (ctx && nodes) return true
    if (disposed || typeof AudioCtx !== 'function') return false
    try {
      ctx = new AudioCtx()
      const now = ctx.currentTime ?? 0

      const masterGain = ctx.createGain()
      masterGain.gain.value = 0
      masterGain.connect(ctx.destination)

      const sceneLowpass = ctx.createBiquadFilter()
      sceneLowpass.type = 'lowpass'
      sceneLowpass.frequency.value = profile.lowpassHz
      if (sceneLowpass.Q) sceneLowpass.Q.value = 0.7
      sceneLowpass.connect(masterGain)

      const pinkBuffer = createPinkNoiseBuffer(ctx, 4)
      const brownBuffer = createBrownNoiseBuffer(ctx, 4)
      const dropletBuffer = createDropletBuffer(ctx, 960, 38, 0.12)

      const rainSource = ctx.createBufferSource()
      rainSource.buffer = pinkBuffer
      rainSource.loop = true
      const rainGain = ctx.createGain()
      rainGain.gain.value = profile.rainGain
      rainSource.connect(rainGain)
      rainGain.connect(sceneLowpass)
      rainSource.start?.(now)

      const windSource = ctx.createBufferSource()
      windSource.buffer = pinkBuffer
      windSource.loop = true
      const windFilter = ctx.createBiquadFilter()
      windFilter.type = 'bandpass'
      windFilter.frequency.value = profile.windHz
      if (windFilter.Q) windFilter.Q.value = profile.weather === 'snow' ? 2.4 : 1.3
      const windGain = ctx.createGain()
      windGain.gain.value = profile.windGain
      windSource.connect(windFilter)
      windFilter.connect(windGain)
      windGain.connect(sceneLowpass)
      windSource.start?.(now)

      let windLfo = null
      if (typeof ctx.createOscillator === 'function') {
        windLfo = ctx.createOscillator()
        windLfo.type = 'sine'
        if (windLfo.frequency) windLfo.frequency.value = 0.13
        const lfoGain = ctx.createGain()
        lfoGain.gain.value = 45
        windLfo.connect(lfoGain)
        lfoGain.connect(windFilter.frequency)
        windLfo.start?.(now)
      }

      const waterSource = ctx.createBufferSource()
      waterSource.buffer = brownBuffer
      waterSource.loop = true
      const waterFilter = ctx.createBiquadFilter()
      waterFilter.type = 'bandpass'
      waterFilter.frequency.value = 310
      if (waterFilter.Q) waterFilter.Q.value = 0.9
      const waterGain = ctx.createGain()
      waterGain.gain.value = profile.waterGain
      waterSource.connect(waterFilter)
      waterFilter.connect(waterGain)
      waterGain.connect(sceneLowpass)
      waterSource.start?.(now)

      const sfxBus = ctx.createGain()
      sfxBus.gain.value = 1
      sfxBus.connect(sceneLowpass)

      let reverbConvolver = null
      let reverbWetGain = null
      let indoorIR = null
      let gardenIR = null
      if (typeof ctx.createConvolver === 'function') {
        try {
          indoorIR = createRoomIR(ctx, 0.45, 2.8)
          gardenIR = createRoomIR(ctx, 0.22, 3.2)
          reverbConvolver = ctx.createConvolver()
          reverbConvolver.buffer = profile.indoor ? indoorIR : gardenIR
          reverbWetGain = ctx.createGain()
          reverbWetGain.gain.value = profile.indoor ? 0.18 : 0.1
          sfxBus.connect(reverbConvolver)
          reverbConvolver.connect(reverbWetGain)
          reverbWetGain.connect(sceneLowpass)
        } catch {
          reverbConvolver = null
          reverbWetGain = null
        }
      }

      let speechAnalyser = null
      if (typeof ctx.createAnalyser === 'function') {
        speechAnalyser = ctx.createAnalyser()
        speechAnalyser.fftSize = 256
        speechAnalyser.connect(ctx.destination)
      }

      nodes = {
        masterGain,
        sceneLowpass,
        sfxBus,
        reverbConvolver,
        reverbWetGain,
        reverbIndoor: profile.indoor,
        indoorIR,
        gardenIR,
        rainSource,
        rainGain,
        windSource,
        windFilter,
        windGain,
        windLfo,
        waterSource,
        waterFilter,
        waterGain,
        speechAnalyser,
        pinkBuffer,
        brownBuffer,
        dropletBuffer,
      }
      return true
    } catch {
      ctx = null
      nodes = null
      return false
    }
  }

  function applyProfile(rampSeconds = UPDATE_RAMP_SECONDS) {
    if (!ctx || !nodes) return
    const now = ctx.currentTime ?? 0
    rampParam(nodes.sceneLowpass.frequency, profile.lowpassHz, rampSeconds, now)
    rampParam(nodes.rainGain.gain, profile.rainGain, rampSeconds, now)
    rampParam(nodes.windFilter.frequency, profile.windHz, rampSeconds, now)
    if (nodes.windFilter.Q) {
      nodes.windFilter.Q.value = profile.weather === 'snow' ? 2.4 : 1.3
    }
    rampParam(nodes.windGain.gain, profile.windGain, rampSeconds, now)
    rampParam(nodes.waterGain.gain, profile.waterGain, rampSeconds, now)
    if (nodes.reverbWetGain) {
      rampParam(nodes.reverbWetGain.gain, profile.indoor ? 0.18 : 0.1, rampSeconds, now)
    }
    if (nodes.reverbConvolver && nodes.reverbIndoor !== profile.indoor) {
      nodes.reverbIndoor = profile.indoor
      nodes.reverbConvolver.buffer = profile.indoor ? nodes.indoorIR : nodes.gardenIR
    }
  }

  function applyMasterFade() {
    if (!ctx || !nodes) return
    const now = ctx.currentTime ?? 0
    const target = enabled && !hidden ? 1 : 0
    rampParam(nodes.masterGain.gain, target, FADE_SECONDS, now)
    syncTimers()
  }

  function onVisibilityChange() {
    if (disposed || typeof globalThis.document === 'undefined') return
    const nextHidden = Boolean(globalThis.document.hidden)
    if (nextHidden === hidden) return
    hidden = nextHidden
    applyMasterFade()
  }

  if (typeof globalThis.document !== 'undefined' && typeof globalThis.document.addEventListener === 'function') {
    globalThis.document.addEventListener('visibilitychange', onVisibilityChange)
  }

  function setEnabled(next) {
    if (disposed) return false
    const want = Boolean(next)
    if (!want) {
      enabled = false
      applyMasterFade()
      return false
    }
    if (!ensureContext()) {
      enabled = false
      return false
    }
    safeCall(() => ctx.resume?.())
    enabled = true
    applyProfile(0)
    applyMasterFade()
    return true
  }

  function toggle() {
    return setEnabled(!enabled)
  }

  function setGuqin(next) {
    if (disposed) return false
    const want = Boolean(next)
    if (want === guqin) return guqin
    guqin = want
    syncTimers()
    return guqin
  }

  function toggleGuqin() {
    return setGuqin(!guqin)
  }

  function update(nextParams = {}) {
    if (disposed) return profile
    if (nextParams && typeof nextParams === 'object') {
      const { hidden: nextHidden, guqin: nextGuqin, ...audioParams } = nextParams
      const nextRawParams = { ...params, ...audioParams }
      const nextProfile = computeAudioProfile(nextRawParams)
      const profileChanged = !sameProfile(profile, nextProfile)
      const hiddenChanged = nextHidden !== undefined && Boolean(nextHidden) !== hidden
      const guqinChanged = nextGuqin !== undefined && Boolean(nextGuqin) !== guqin

      params = nextRawParams
      if (profileChanged) {
        profile = nextProfile
        applyProfile(UPDATE_RAMP_SECONDS)
      } else {
        profile = nextProfile
      }

      if (guqinChanged) {
        guqin = Boolean(nextGuqin)
      }

      if (hiddenChanged) {
        hidden = Boolean(nextHidden)
        applyMasterFade()
      } else if (profileChanged || guqinChanged) {
        syncTimers()
      }
    }
    return profile
  }

  function playRipple(intensity = 0.8, pan = 0) {
    if (!isActive() || typeof ctx.createOscillator !== 'function') return false
    const nowMs = Date.now()
    if (nowMs - lastRippleAt < RIPPLE_THROTTLE_MS) return false
    lastRippleAt = nowMs

    try {
      const level = clamp(Number.isFinite(intensity) ? intensity : 0.8, 0.1, 1.5)
      const now = ctx.currentTime ?? 0
      const baseHz = 480 + level * 160 + Math.random() * 90
      const peakHz = baseHz * (1.85 + Math.random() * 0.35)

      const osc = ctx.createOscillator()
      osc.type = 'sine'
      if (osc.frequency) {
        osc.frequency.setValueAtTime?.(baseHz, now)
        if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
          osc.frequency.exponentialRampToValueAtTime(peakHz, now + 0.085)
        } else {
          osc.frequency.linearRampToValueAtTime?.(peakHz, now + 0.085)
        }
      }

      const gain = ctx.createGain()
      const peakGain = 0.075 * level
      if (typeof gain.gain.setValueAtTime === 'function' && typeof gain.gain.linearRampToValueAtTime === 'function') {
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.linearRampToValueAtTime(peakGain, now + 0.008)
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.17)
      } else {
        gain.gain.value = peakGain * 0.5
      }

      const transient = [osc, gain]
      osc.connect(gain)
      connectWithPan(gain, nodes.sfxBus || nodes.sceneLowpass, pan, transient)
      autoDisconnectTransient(osc, transient, 280)
      osc.start?.(now)
      osc.stop?.(now + 0.19)
      return true
    } catch {
      return false
    }
  }

  function playChime(kind = 'ink', pan = 0) {
    if (!isActive() || typeof ctx.createOscillator !== 'function') return false
    const nowMs = Date.now()
    if (nowMs - lastChimeAt < CHIME_THROTTLE_MS) return false
    lastChimeAt = nowMs

    try {
      const now = ctx.currentTime ?? 0
      const isLantern = kind === 'lantern'
      const baseNote = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)]
      const partials = isLantern
        ? [
            { freq: baseNote, amp: 0.036, decay: 0.56 },
            { freq: baseNote * 1.5, amp: 0.016, decay: 0.42 },
          ]
        : [
            { freq: baseNote * 1.25, amp: 0.03, decay: 0.22 },
            { freq: baseNote * 2.5, amp: 0.011, decay: 0.13 },
          ]

      for (const part of partials) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        if (osc.frequency) {
          osc.frequency.setValueAtTime?.(part.freq, now)
        }
        const gain = ctx.createGain()
        if (typeof gain.gain.setValueAtTime === 'function' && typeof gain.gain.linearRampToValueAtTime === 'function') {
          gain.gain.setValueAtTime(0.0001, now)
          gain.gain.linearRampToValueAtTime(part.amp, now + 0.006)
          gain.gain.linearRampToValueAtTime(0.0001, now + part.decay)
        } else {
          gain.gain.value = part.amp * 0.5
        }
        const transient = [osc, gain]
        osc.connect(gain)
        connectWithPan(gain, nodes.sfxBus || nodes.sceneLowpass, pan, transient)
        autoDisconnectTransient(osc, transient, Math.ceil((part.decay + 0.12) * 1000))
        osc.start?.(now)
        osc.stop?.(now + part.decay + 0.03)
      }
      return true
    } catch {
      return false
    }
  }

  function playBell() {
    if (disposed || hidden) return false
    if (!ensureContext()) return false
    if (typeof ctx.createOscillator !== 'function') return false
    safeCall(() => ctx.resume?.())

    try {
      const now = ctx.currentTime ?? 0
      const baseNote = 659.25
      const partials = [
        { freq: baseNote, amp: 0.055, decay: 2.2 },
        { freq: baseNote * 2, amp: 0.018, decay: 1.4 },
        { freq: baseNote * 2.756, amp: 0.008, decay: 0.85 },
      ]

      for (const part of partials) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        if (osc.frequency) {
          osc.frequency.setValueAtTime?.(part.freq, now)
        }
        const gain = ctx.createGain()
        if (typeof gain.gain.setValueAtTime === 'function') {
          gain.gain.setValueAtTime(0.0001, now)
          gain.gain.linearRampToValueAtTime?.(part.amp, now + 0.012)
          if (typeof gain.gain.exponentialRampToValueAtTime === 'function') {
            gain.gain.exponentialRampToValueAtTime(0.0001, now + part.decay)
          } else {
            gain.gain.linearRampToValueAtTime?.(0.0001, now + part.decay)
          }
        } else {
          gain.gain.value = part.amp * 0.4
        }
        osc.connect(gain)
        gain.connect(ctx.destination)
        autoDisconnectTransient(osc, [osc, gain], Math.ceil((part.decay + 0.15) * 1000))
        osc.start?.(now)
        osc.stop?.(now + part.decay + 0.05)
      }
      return true
    } catch {
      return false
    }
  }

  function cleanupSpeechEntry(entry, immediate = false) {
    if (!entry) return
    if (entry.endTimer !== null) {
      clearTrackedTimeout(entry.endTimer)
      entry.endTimer = null
    }
    if (entry.source) {
      entry.source.onended = null
    }
    if (immediate || !ctx) {
      safeCall(() => entry.source?.stop?.())
      safeCall(() => entry.source?.disconnect?.())
      safeCall(() => entry.gain?.disconnect?.())
    } else {
      const now = ctx.currentTime ?? 0
      rampParam(entry.gain?.gain, 0, SPEECH_FADE_SECONDS, now)
      safeCall(() => entry.source?.stop?.(now + SPEECH_FADE_SECONDS + 0.01))
      scheduleTrackedTimeout(() => {
        safeCall(() => entry.source?.disconnect?.())
        safeCall(() => entry.gain?.disconnect?.())
      }, Math.ceil((SPEECH_FADE_SECONDS + 0.04) * 1000))
    }
    if (activeSpeech === entry) {
      activeSpeech = null
      smoothedSpeechLevel = 0
    }
  }

  function clearLocalSpeech(cancelSynth = false) {
    if (localSpeechTimer !== null) {
      clearTrackedTimeout(localSpeechTimer)
      localSpeechTimer = null
    }
    if (localUtterance) {
      localUtterance.onend = null
      localUtterance.onerror = null
      localUtterance = null
    }
    const wasActive = localSpeechActive
    localSpeechActive = false
    if (cancelSynth && (wasActive || globalThis.speechSynthesis?.speaking)) {
      safeCall(() => globalThis.speechSynthesis?.cancel?.())
    }
  }

  function stopSpeech(immediate = false) {
    speechToken += 1
    clearLocalSpeech(true)
    if (activeSpeech) {
      cleanupSpeechEntry(activeSpeech, immediate)
    }
    smoothedSpeechLevel = 0
  }

  function speakLocalInstance(text, options = {}) {
    if (disposed || !canSpeakLocal() || typeof text !== 'string') return false
    const trimmed = text.trim()
    if (!trimmed) return false

    speechToken += 1
    clearLocalSpeech(true)
    if (activeSpeech) {
      cleanupSpeechEntry(activeSpeech, false)
    }

    const token = speechToken
    const finishLocal = () => {
      if (token !== speechToken) return
      clearLocalSpeech(false)
      smoothedSpeechLevel = 0
    }

    const utterance = dispatchLocalUtterance(trimmed, options, {
      onEnd: finishLocal,
      onError: finishLocal,
    })
    if (!utterance) return false

    localUtterance = utterance
    localSpeechActive = true
    localSpeechStartMs = Date.now()
    localSpeechTimer = scheduleTrackedTimeout(finishLocal, Math.max(4000, trimmed.length * 450))
    return true
  }

  async function speakAudio(audioBase64) {
    if (disposed) return false
    const arrayBuffer = decodeBase64ToArrayBuffer(audioBase64)
    if (!arrayBuffer) return false
    if (!ensureContext()) return false

    const token = ++speechToken
    clearLocalSpeech(true)
    if (activeSpeech) {
      cleanupSpeechEntry(activeSpeech, false)
    }
    safeCall(() => ctx.resume?.())

    const decoded = await decodeAudioBuffer(ctx, arrayBuffer)
    if (disposed || token !== speechToken || !ctx || !nodes || !decoded) {
      if (token === speechToken) smoothedSpeechLevel = 0
      return false
    }

    try {
      const now = ctx.currentTime ?? 0
      const source = ctx.createBufferSource()
      source.buffer = decoded
      const gain = ctx.createGain()
      if (typeof gain.gain.setValueAtTime === 'function' && typeof gain.gain.linearRampToValueAtTime === 'function') {
        gain.gain.setValueAtTime(0.0001, now)
        gain.gain.linearRampToValueAtTime(1, now + 0.025)
      } else {
        gain.gain.value = 1
      }

      source.connect(gain)
      if (nodes.speechAnalyser) {
        gain.connect(nodes.speechAnalyser)
      } else {
        gain.connect(ctx.destination)
      }

      const entry = { source, gain, endTimer: null }
      activeSpeech = entry

      const onFinish = () => {
        if (entry.endTimer !== null) {
          clearTrackedTimeout(entry.endTimer)
          entry.endTimer = null
        }
        if (activeSpeech === entry) {
          activeSpeech = null
          smoothedSpeechLevel = 0
        }
        safeCall(() => source.disconnect?.())
        safeCall(() => gain.disconnect?.())
      }

      source.onended = onFinish
      if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
        entry.endTimer = scheduleTrackedTimeout(onFinish, Math.ceil((decoded.duration + 0.15) * 1000))
      }

      source.start?.(now)
      return true
    } catch {
      smoothedSpeechLevel = 0
      return false
    }
  }

  function getSpeechLevel() {
    if (disposed) {
      smoothedSpeechLevel = 0
      return 0
    }
    if (localSpeechActive) {
      const elapsed = Math.max(0, (Date.now() - localSpeechStartMs) / 1000)
      const envelope = 0.35 + 0.16 * Math.sin(elapsed * 11.5) + 0.04 * Math.sin(elapsed * 19.3)
      return round4(clamp(envelope, 0.15, 0.55))
    }
    if (!activeSpeech || !nodes?.speechAnalyser) {
      smoothedSpeechLevel = 0
      return 0
    }
    const analyser = nodes.speechAnalyser
    const size = Math.max(32, analyser.fftSize || 256)
    let sumSq = 0
    if (typeof analyser.getFloatTimeDomainData === 'function') {
      if (!speechFloatBuf || speechFloatBuf.length !== size) {
        speechFloatBuf = new Float32Array(size)
      }
      analyser.getFloatTimeDomainData(speechFloatBuf)
      for (let i = 0; i < speechFloatBuf.length; i++) {
        const s = speechFloatBuf[i]
        sumSq += s * s
      }
    } else if (typeof analyser.getByteTimeDomainData === 'function') {
      if (!speechByteBuf || speechByteBuf.length !== size) {
        speechByteBuf = new Uint8Array(size)
      }
      analyser.getByteTimeDomainData(speechByteBuf)
      for (let i = 0; i < speechByteBuf.length; i++) {
        const s = (speechByteBuf[i] - 128) / 128
        sumSq += s * s
      }
    } else {
      return 0
    }

    const rms = Math.sqrt(sumSq / size)
    const normalized = clamp((rms - 0.004) * 3.2, 0, 1)
    smoothedSpeechLevel = clamp(smoothedSpeechLevel * 0.55 + normalized * 0.45, 0, 1)
    return round4(smoothedSpeechLevel)
  }

  function dispose() {
    if (disposed) return
    stopSpeech(true)
    disposed = true
    enabled = false
    guqin = false
    clearAllTrackedTimers()
    if (typeof globalThis.document !== 'undefined' && typeof globalThis.document.removeEventListener === 'function') {
      globalThis.document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    if (nodes) {
      safeCall(() => nodes.rainSource?.stop?.())
      safeCall(() => nodes.windSource?.stop?.())
      safeCall(() => nodes.waterSource?.stop?.())
      safeCall(() => nodes.windLfo?.stop?.())
      safeCall(() => nodes.reverbConvolver?.disconnect?.())
      safeCall(() => nodes.reverbWetGain?.disconnect?.())
      safeCall(() => nodes.sfxBus?.disconnect?.())
      safeCall(() => nodes.speechAnalyser?.disconnect?.())
      safeCall(() => nodes.masterGain?.disconnect?.())
      nodes = null
    }
    if (ctx) {
      const currentCtx = ctx
      ctx = null
      safeCall(() => currentCtx.close?.())
    }
  }

  return {
    get enabled() {
      return enabled
    },
    get guqin() {
      return guqin
    },
    toggle,
    setEnabled,
    setGuqin,
    toggleGuqin,
    update,
    playRipple,
    playChime,
    playBell,
    speakAudio,
    speakLocal: speakLocalInstance,
    getSpeechLevel,
    stopSpeech,
    dispose,
  }
}
