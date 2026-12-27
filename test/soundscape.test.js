import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { computeAudioProfile, createSoundscape } from '../lib/room/soundscape.js'

const root = fileURLToPath(new URL('../', import.meta.url))

function createMockAudioContextClass() {
  const instances = []

  function makeParam(initial = 0) {
    const events = []
    return {
      value: initial,
      events,
      cancelScheduledValues(t) {
        events.push({ type: 'cancel', t })
      },
      setValueAtTime(v, t) {
        this.value = v
        events.push({ type: 'set', v, t })
      },
      linearRampToValueAtTime(v, t) {
        this.value = v
        events.push({ type: 'linearRamp', v, t })
      },
    }
  }

  class MockAudioContext {
    constructor() {
      this.currentTime = 10
      this.sampleRate = 44100
      this.state = 'suspended'
      this.destination = { kind: 'destination' }
      this.resumed = 0
      this.closed = 0
      this.gains = []
      this.filters = []
      this.sources = []
      this.oscillators = []
      this.buffers = []
      instances.push(this)
    }

    resume() {
      this.resumed += 1
      this.state = 'running'
      return Promise.resolve()
    }

    close() {
      this.closed += 1
      this.state = 'closed'
      return Promise.resolve()
    }

    createGain() {
      const node = {
        kind: 'gain',
        gain: makeParam(1),
        connections: [],
        disconnected: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        disconnect() {
          this.disconnected += 1
        },
      }
      this.gains.push(node)
      return node
    }

    createBiquadFilter() {
      const node = {
        kind: 'biquad',
        type: 'lowpass',
        frequency: makeParam(350),
        Q: makeParam(1),
        connections: [],
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
      }
      this.filters.push(node)
      return node
    }

    createBuffer(channels, length, sampleRate) {
      const data = Array.from({ length: channels }, () => new Float32Array(length))
      const buffer = {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(ch) {
          return data[ch]
        },
      }
      this.buffers.push(buffer)
      return buffer
    }

    createBufferSource() {
      const node = {
        kind: 'source',
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        connections: [],
        started: 0,
        stopped: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        start() {
          this.started += 1
        },
        stop() {
          this.stopped += 1
        },
      }
      this.sources.push(node)
      return node
    }

    createOscillator() {
      const node = {
        kind: 'oscillator',
        type: 'sine',
        frequency: makeParam(440),
        connections: [],
        started: 0,
        stopped: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        start() {
          this.started += 1
        },
        stop() {
          this.stopped += 1
        },
      }
      this.oscillators.push(node)
      return node
    }
  }

  return { MockAudioContext, instances }
}

test('computeAudioProfile differentiates indoor vs garden and all six weathers', () => {
  const weathers = ['sun', 'cloud', 'mist', 'rain', 'storm', 'snow']
  const keys = ['rainGain', 'lowpassHz', 'dropletRate', 'thunderRate', 'windGain', 'windHz', 'waterGain']

  for (const weather of weathers) {
    const indoor = computeAudioProfile({ weather, indoor: true, focus: 'home' })
    const garden = computeAudioProfile({ weather, indoor: false, focus: 'garden' })
    const inferredGarden = computeAudioProfile({ weather, focus: 'garden' })

    assert.deepEqual(garden, inferredGarden)
    for (const k of keys) {
      assert.equal(typeof indoor[k], 'number', `${weather} indoor.${k}`)
      assert.ok(Number.isFinite(indoor[k]) && indoor[k] >= 0, `${weather} indoor.${k} finite`)
      assert.ok(Number.isFinite(garden[k]) && garden[k] >= 0, `${weather} garden.${k} finite`)
    }

    // Water courtyard is always brighter and has stronger pond ambience than indoor study
    assert.ok(garden.lowpassHz > indoor.lowpassHz, `${weather} garden lowpassHz > indoor`)
    assert.ok(garden.waterGain > indoor.waterGain, `${weather} garden waterGain > indoor`)
    assert.ok(garden.windGain > indoor.windGain, `${weather} garden windGain > indoor`)
  }

  // Clear / cloudy / mist: gentle breeze & water only, no rain or thunder
  for (const calmWeather of ['sun', 'cloud', 'mist']) {
    const p = computeAudioProfile({ weather: calmWeather, indoor: true })
    assert.equal(p.rainGain, 0)
    assert.equal(p.dropletRate, 0)
    assert.equal(p.thunderRate, 0)
    assert.ok(p.windGain > 0 && p.windGain < 0.05)
    assert.ok(p.waterGain > 0)
  }

  // Rain: pink noise rain + droplets, no thunder
  const rainIn = computeAudioProfile({ weather: 'rain', wet: 1.2, indoor: true })
  const rainOut = computeAudioProfile({ weather: 'rain', wet: 1.2, indoor: false })
  assert.ok(rainIn.rainGain > 0 && rainOut.rainGain > rainIn.rainGain)
  assert.ok(rainIn.dropletRate > 0 && rainOut.dropletRate > rainIn.dropletRate)
  assert.equal(rainIn.thunderRate, 0)
  assert.equal(rainOut.thunderRate, 0)

  // Storm: stronger rain, droplets, wind, and distant thunder
  const stormIn = computeAudioProfile({ weather: 'storm', wet: 3, wind: 20, indoor: true })
  const stormOut = computeAudioProfile({ weather: 'storm', wet: 3, wind: 20, indoor: false })
  assert.ok(stormIn.rainGain > rainIn.rainGain)
  assert.ok(stormOut.rainGain > rainOut.rainGain)
  assert.ok(stormIn.thunderRate > 0 && stormOut.thunderRate > 0)
  assert.ok(stormOut.windGain > rainOut.windGain)

  // Snow: no rain/droplets/thunder, soft low-frequency cold wind moan
  const snowIn = computeAudioProfile({ weather: 'snow', wet: 0.6, wind: 12, indoor: true })
  const sunIn = computeAudioProfile({ weather: 'sun', wind: 12, indoor: true })
  assert.equal(snowIn.rainGain, 0)
  assert.equal(snowIn.dropletRate, 0)
  assert.equal(snowIn.thunderRate, 0)
  assert.ok(snowIn.windHz < sunIn.windHz)
  assert.ok(snowIn.windGain > sunIn.windGain)
})

test('createSoundscape initializes lazily, fades over 0.6s, responds to hidden and update, and disposes cleanly', () => {
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)

  assert.equal(soundscape.enabled, false)
  assert.equal(instances.length, 0)

  // Updating before enabling does not construct AudioContext
  soundscape.update({ weather: 'rain', wet: 1.5, wind: 14, indoor: true })
  assert.equal(instances.length, 0)
  assert.equal(soundscape.enabled, false)

  // Enabling constructs AudioContext lazily, calls resume(), and fades in over 0.6s
  assert.equal(soundscape.toggle(), true)
  assert.equal(soundscape.enabled, true)
  assert.equal(instances.length, 1)

  const ctx = instances[0]
  assert.equal(ctx.resumed, 1)
  assert.equal(ctx.state, 'running')
  assert.ok(ctx.buffers.length >= 3)
  assert.ok(ctx.sources.every(s => s.started === 1))

  const masterGain = ctx.gains[0]
  const lastFadeIn = masterGain.gain.events.at(-1)
  assert.equal(lastFadeIn.type, 'linearRamp')
  assert.equal(lastFadeIn.v, 1)
  assert.equal(lastFadeIn.t, ctx.currentTime + 0.6)

  // Hidden smoothly mutes over 0.6s without flipping enabled to false
  soundscape.update({ hidden: true })
  assert.equal(soundscape.enabled, true)
  const hiddenMute = masterGain.gain.events.at(-1)
  assert.equal(hiddenMute.type, 'linearRamp')
  assert.equal(hiddenMute.v, 0)
  assert.equal(hiddenMute.t, ctx.currentTime + 0.6)

  // Visible again smoothly fades back in over 0.6s
  soundscape.update({ hidden: false })
  const visibleRestore = masterGain.gain.events.at(-1)
  assert.equal(visibleRestore.type, 'linearRamp')
  assert.equal(visibleRestore.v, 1)
  assert.equal(visibleRestore.t, ctx.currentTime + 0.6)

  // Updating weather & location updates filter cutoff and layer gains
  const sceneLowpass = ctx.filters[0]
  const rainGain = ctx.gains[1]
  const windFilter = ctx.filters[1]
  const windGain = ctx.gains[2]
  const waterGain = ctx.gains[4]

  const stormGarden = soundscape.update({ weather: 'storm', wet: 3, wind: 22, indoor: false, focus: 'garden' })
  assert.equal(sceneLowpass.frequency.events.at(-1).v, stormGarden.lowpassHz)
  assert.equal(rainGain.gain.events.at(-1).v, stormGarden.rainGain)
  assert.equal(windFilter.frequency.events.at(-1).v, stormGarden.windHz)
  assert.equal(windGain.gain.events.at(-1).v, stormGarden.windGain)
  assert.equal(waterGain.gain.events.at(-1).v, stormGarden.waterGain)

  // Disabling ramps masterGain to 0 over 0.6s and re-enabling reuses the existing context
  assert.equal(soundscape.setEnabled(false), false)
  assert.equal(soundscape.enabled, false)
  const fadeOut = masterGain.gain.events.at(-1)
  assert.equal(fadeOut.type, 'linearRamp')
  assert.equal(fadeOut.v, 0)
  assert.equal(fadeOut.t, ctx.currentTime + 0.6)

  assert.equal(soundscape.setEnabled(true), true)
  assert.equal(instances.length, 1)
  assert.equal(ctx.resumed, 2)

  // Dispose stops sources, disconnects master, closes context, and becomes a safe no-op
  soundscape.dispose()
  assert.equal(soundscape.enabled, false)
  assert.equal(ctx.closed, 1)
  assert.equal(masterGain.disconnected, 1)
  assert.ok(ctx.sources.every(s => s.stopped === 1))
  assert.equal(soundscape.toggle(), false)
  assert.equal(soundscape.setEnabled(true), false)
  soundscape.dispose()
  assert.equal(ctx.closed, 1)
})

test('createSoundscape degrades safely without AudioContext or when AudioContext throws', () => {
  const noCtx = createSoundscape(undefined)
  assert.equal(noCtx.enabled, false)
  assert.equal(noCtx.toggle(), false)
  assert.equal(noCtx.setEnabled(true), false)
  assert.equal(noCtx.enabled, false)
  const p = noCtx.update({ weather: 'storm', indoor: false, hidden: true })
  assert.equal(p.weather, 'storm')
  noCtx.dispose()

  function ThrowingAudioContext() {
    throw new Error('audio hardware unavailable')
  }
  const broken = createSoundscape(ThrowingAudioContext)
  assert.equal(broken.enabled, false)
  assert.equal(broken.setEnabled(true), false)
  assert.equal(broken.toggle(), false)
  broken.update({ weather: 'rain' })
  broken.dispose()
})

test('lib/room/soundscape.js complies with static offline/sandbox checks', async () => {
  const source = await readFile(join(root, 'lib', 'room', 'soundscape.js'), 'utf8')
  assert.ok(!/\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon)\b|document\.cookie/.test(source))
  assert.ok(!/\b(?:fetch|EventSource|postMessage)\b/.test(source))
  assert.ok(!/\bfrom\s+['"]/.test(source))
})
