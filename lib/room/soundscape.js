const WEATHERS = new Set(['sun', 'cloud', 'mist', 'rain', 'storm', 'snow'])
const FADE_SECONDS = 0.6
const UPDATE_RAMP_SECONDS = 0.25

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

/**
 * Create a lazily initialized procedural Web Audio soundscape controller.
 * Degrades to a safe no-op when AudioContext is absent or fails to construct.
 */
export function createSoundscape(AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext) {
  let ctx = null
  let nodes = null
  let enabled = false
  let disposed = false
  let hidden = Boolean(typeof globalThis.document !== 'undefined' && globalThis.document?.hidden)
  let params = { weather: 'sun', wet: 0, wind: 10, indoor: true, focus: 'home' }
  let profile = computeAudioProfile(params)
  let dropletTimer = null
  let thunderTimer = null

  function clearScheduledTimers() {
    if (dropletTimer !== null) {
      clearTimeout(dropletTimer)
      dropletTimer = null
    }
    if (thunderTimer !== null) {
      clearTimeout(thunderTimer)
      thunderTimer = null
    }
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
      src.connect(gain)
      gain.connect(nodes.sceneLowpass)
      src.start?.(now)
      src.stop?.(now + 0.14)
    } catch {
      // Safe no-op on partial audio mocks
    }
  }

  function scheduleDroplets() {
    if (dropletTimer !== null) {
      clearTimeout(dropletTimer)
      dropletTimer = null
    }
    if (!isActive() || profile.dropletRate <= 0) return
    const meanMs = 1000 / Math.max(0.1, profile.dropletRate)
    const delayMs = clamp(meanMs * (0.45 + Math.random() * 1.1), 80, 6000)
    dropletTimer = setTimeout(() => {
      dropletTimer = null
      if (!isActive() || profile.dropletRate <= 0) return
      triggerDroplet()
      scheduleDroplets()
    }, delayMs)
    dropletTimer?.unref?.()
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
      src.start?.(now)
      src.stop?.(now + duration + 0.05)
    } catch {
      // Safe no-op on partial audio mocks
    }
  }

  function scheduleThunder() {
    if (thunderTimer !== null) {
      clearTimeout(thunderTimer)
      thunderTimer = null
    }
    if (!isActive() || profile.thunderRate <= 0) return
    const meanMs = 1000 / Math.max(0.02, profile.thunderRate)
    const delayMs = clamp(meanMs * (0.55 + Math.random() * 0.9), 2000, 22000)
    thunderTimer = setTimeout(() => {
      thunderTimer = null
      if (!isActive() || profile.thunderRate <= 0) return
      triggerThunder()
      scheduleThunder()
    }, delayMs)
    thunderTimer?.unref?.()
  }

  function syncTimers() {
    if (isActive()) {
      if (profile.dropletRate > 0) {
        if (dropletTimer === null) scheduleDroplets()
      } else if (dropletTimer !== null) {
        clearTimeout(dropletTimer)
        dropletTimer = null
      }
      if (profile.thunderRate > 0) {
        if (thunderTimer === null) scheduleThunder()
      } else if (thunderTimer !== null) {
        clearTimeout(thunderTimer)
        thunderTimer = null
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

      nodes = {
        masterGain,
        sceneLowpass,
        rainSource,
        rainGain,
        windSource,
        windFilter,
        windGain,
        windLfo,
        waterSource,
        waterFilter,
        waterGain,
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

  function update(nextParams = {}) {
    if (disposed) return profile
    if (nextParams && typeof nextParams === 'object') {
      const { hidden: nextHidden, ...audioParams } = nextParams
      params = { ...params, ...audioParams }
      profile = computeAudioProfile(params)
      applyProfile(UPDATE_RAMP_SECONDS)
      if (nextHidden !== undefined) {
        const flag = Boolean(nextHidden)
        if (flag !== hidden) {
          hidden = flag
          applyMasterFade()
        }
      } else {
        syncTimers()
      }
    }
    return profile
  }

  function dispose() {
    if (disposed) return
    disposed = true
    enabled = false
    clearScheduledTimers()
    if (typeof globalThis.document !== 'undefined' && typeof globalThis.document.removeEventListener === 'function') {
      globalThis.document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    if (nodes) {
      safeCall(() => nodes.rainSource?.stop?.())
      safeCall(() => nodes.windSource?.stop?.())
      safeCall(() => nodes.waterSource?.stop?.())
      safeCall(() => nodes.windLfo?.stop?.())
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
    toggle,
    setEnabled,
    update,
    dispose,
  }
}
