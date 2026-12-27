import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  computeAudioProfile,
  createSoundscape,
  createRoomIR,
  canSpeakLocal,
  speakLocal,
} from '../lib/room/soundscape.js'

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
      exponentialRampToValueAtTime(v, t) {
        this.value = v
        events.push({ type: 'exponentialRamp', v, t })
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
      this.panners = []
      this.convolvers = []
      this.analysers = []
      this.buffers = []
      this.decodeCalls = []
      this.decodeShouldReject = false
      this.analyserAmplitude = 0.22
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
        disconnected: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        disconnect() {
          this.disconnected += 1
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
        disconnected: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        disconnect() {
          this.disconnected += 1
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
        disconnected: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        disconnect() {
          this.disconnected += 1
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

    createStereoPanner() {
      const node = {
        kind: 'panner',
        pan: makeParam(0),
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
      this.panners.push(node)
      return node
    }

    createAnalyser() {
      const ctx = this
      const node = {
        kind: 'analyser',
        fftSize: 256,
        connections: [],
        disconnected: 0,
        connect(dest) {
          this.connections.push(dest)
          return dest
        },
        disconnect() {
          this.disconnected += 1
        },
        getFloatTimeDomainData(arr) {
          for (let i = 0; i < arr.length; i++) {
            arr[i] = ctx.analyserAmplitude * Math.sin(i * 0.25)
          }
        },
        getByteTimeDomainData(arr) {
          for (let i = 0; i < arr.length; i++) {
            arr[i] = Math.round(128 + 127 * ctx.analyserAmplitude * Math.sin(i * 0.25))
          }
        },
      }
      this.analysers.push(node)
      return node
    }

    createConvolver() {
      const node = {
        kind: 'convolver',
        buffer: null,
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
      this.convolvers.push(node)
      return node
    }

    decodeAudioData(arrayBuffer) {
      this.decodeCalls.push(arrayBuffer)
      if (this.decodeShouldReject) {
        return Promise.reject(new Error('decode failed'))
      }
      return Promise.resolve({ duration: 0.5, length: 22050, sampleRate: 44100 })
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

test('playRipple and playChime respect enabled/hidden state, throttle bursts, and synthesize expected tones', async () => {
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)

  // Disabled: no-op, does not create AudioContext
  assert.equal(soundscape.playRipple(0.8), false)
  assert.equal(soundscape.playChime('ink'), false)
  assert.equal(instances.length, 0)

  soundscape.setEnabled(true)
  const ctx = instances[0]
  const baseOscCount = ctx.oscillators.length

  // Hidden: gated cleanly
  soundscape.update({ hidden: true })
  assert.equal(soundscape.playRipple(0.9), false)
  assert.equal(soundscape.playChime('lantern'), false)
  assert.equal(ctx.oscillators.length, baseOscCount)

  // Visible + enabled: playRipple creates upward-chirping oscillator and throttles immediate repeat
  soundscape.update({ hidden: false })
  assert.equal(soundscape.playRipple(0.8), true)
  assert.equal(ctx.oscillators.length, baseOscCount + 1)
  const rippleOsc = ctx.oscillators.at(-1)
  const freqEvents = rippleOsc.frequency.events
  assert.ok(freqEvents.length >= 2)
  assert.ok(freqEvents[1].v > freqEvents[0].v, 'ripple frequency rises upward')
  assert.equal(soundscape.playRipple(0.8), false, 'immediate repeat is throttled')

  // playChime supports both 'ink' and 'lantern'
  assert.equal(soundscape.playChime('ink'), true)
  const afterInkCount = ctx.oscillators.length
  assert.ok(afterInkCount > baseOscCount + 1)

  await new Promise(resolve => setTimeout(resolve, 60))
  assert.equal(soundscape.playChime('lantern'), true)
  assert.ok(ctx.oscillators.length > afterInkCount)

  soundscape.dispose()
})

test('speakAudio, getSpeechLevel, and stopSpeech handle lazy init, RMS level, interruption, and errors', async () => {
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)

  // Idle speech level is 0
  assert.equal(soundscape.getSpeechLevel(), 0)

  const sampleBase64 = Buffer.from('fake-mp3-audio-bytes').toString('base64')

  // speakAudio lazily creates AudioContext even while ambient soundscape is disabled
  const played = await soundscape.speakAudio(sampleBase64)
  assert.equal(played, true)
  assert.equal(soundscape.enabled, false)
  assert.equal(instances.length, 1)

  const ctx = instances[0]
  assert.equal(ctx.resumed, 1)
  assert.equal(ctx.decodeCalls.length, 1)
  assert.ok(ctx.decodeCalls[0] instanceof ArrayBuffer)
  assert.equal(ctx.analysers.length, 1)
  assert.equal(ctx.gains[0].gain.value, 0, 'ambient master gain stays muted')

  const speechSource1 = ctx.sources.at(-1)
  assert.equal(speechSource1.started, 1)

  // RMS speech level rises into (0, 1] while active
  const level1 = soundscape.getSpeechLevel()
  const level2 = soundscape.getSpeechLevel()
  assert.ok(level1 > 0 && level1 <= 1)
  assert.ok(level2 >= level1 && level2 <= 1)

  // New speakAudio interrupts previous speech cleanly
  const played2 = await soundscape.speakAudio(`data:audio/mpeg;base64,${sampleBase64}`)
  assert.equal(played2, true)
  assert.equal(speechSource1.stopped, 1)
  const speechSource2 = ctx.sources.at(-1)
  assert.notEqual(speechSource2, speechSource1)
  assert.ok(soundscape.getSpeechLevel() > 0)

  // Natural onended resets level to 0
  speechSource2.onended()
  assert.equal(soundscape.getSpeechLevel(), 0)

  // stopSpeech immediately stops active playback and resets level to 0
  await soundscape.speakAudio(sampleBase64)
  const speechSource3 = ctx.sources.at(-1)
  assert.ok(soundscape.getSpeechLevel() > 0)
  soundscape.stopSpeech()
  assert.equal(speechSource3.stopped, 1)
  assert.equal(soundscape.getSpeechLevel(), 0)

  // Invalid base64 or decodeAudioData rejection degrades gracefully without throwing
  assert.equal(await soundscape.speakAudio('!!!not-base64!!!'), false)
  assert.equal(soundscape.getSpeechLevel(), 0)

  ctx.decodeShouldReject = true
  assert.equal(await soundscape.speakAudio(sampleBase64), false)
  assert.equal(soundscape.getSpeechLevel(), 0)

  soundscape.dispose()
})

test('update short-circuits identical profiles, transient SFX auto-disconnect, and dispose clears all timers', async () => {
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)
  soundscape.setEnabled(true)
  const ctx = instances[0]

  const sceneLowpass = ctx.filters[0]
  const rainGain = ctx.gains[1]
  const windFilter = ctx.filters[1]
  const windGain = ctx.gains[2]
  const waterGain = ctx.gains[4]

  // First update changes profile -> schedules AudioParam ramps
  soundscape.update({ weather: 'rain', wet: 1.4, wind: 14, indoor: true, focus: 'home' })
  const countsAfterFirst = {
    lowpass: sceneLowpass.frequency.events.length,
    rain: rainGain.gain.events.length,
    windHz: windFilter.frequency.events.length,
    wind: windGain.gain.events.length,
    water: waterGain.gain.events.length,
  }

  // Repeated update with identical acoustic parameters -> zero extra AudioParam ramp events
  soundscape.update({ weather: 'rain', wet: 1.4, wind: 14, indoor: true, focus: 'desk' })
  assert.equal(sceneLowpass.frequency.events.length, countsAfterFirst.lowpass)
  assert.equal(rainGain.gain.events.length, countsAfterFirst.rain)
  assert.equal(windFilter.frequency.events.length, countsAfterFirst.windHz)
  assert.equal(windGain.gain.events.length, countsAfterFirst.wind)
  assert.equal(waterGain.gain.events.length, countsAfterFirst.water)

  // Transient ripple & chime disconnect their temporary oscillator and gain nodes onended
  assert.equal(soundscape.playRipple(0.8), true)
  const rippleOsc = ctx.oscillators.at(-1)
  const rippleGain = ctx.gains.at(-1)
  assert.equal(typeof rippleOsc.onended, 'function')
  assert.equal(rippleOsc.disconnected, 0)
  assert.equal(rippleGain.disconnected, 0)
  rippleOsc.onended()
  assert.equal(rippleOsc.disconnected, 1)
  assert.equal(rippleGain.disconnected, 1)

  assert.equal(soundscape.playChime('ink'), true)
  const chimeOsc = ctx.oscillators.at(-1)
  const chimeGain = ctx.gains.at(-1)
  assert.equal(typeof chimeOsc.onended, 'function')
  chimeOsc.onended()
  assert.equal(chimeOsc.disconnected, 1)
  assert.equal(chimeGain.disconnected, 1)

  // Pending speech fadeout timer + storm timers are all cleared on dispose() with no post-dispose callbacks
  const sampleBase64 = Buffer.from('fake-mp3-audio-bytes').toString('base64')
  await soundscape.speakAudio(sampleBase64)
  const speechGain = ctx.gains.at(-1)
  soundscape.stopSpeech(false)
  soundscape.update({ weather: 'storm', wet: 3, wind: 20, indoor: false, focus: 'garden' })
  const sourcesBeforeDispose = ctx.sources.length
  const gainsBeforeDispose = ctx.gains.length

  soundscape.dispose()
  await new Promise(resolve => setTimeout(resolve, 160))
  assert.equal(speechGain.disconnected, 0, 'delayed speech cleanup timer was cancelled on dispose')
  assert.equal(ctx.sources.length, sourcesBeforeDispose, 'no droplet/thunder timers fired after dispose')
  assert.equal(ctx.gains.length, gainsBeforeDispose)
})

test('setGuqin, toggleGuqin, and update({ guqin }) schedule sparse pentatonic plucks and clean up on dispose', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)

  assert.equal(soundscape.guqin, false)
  assert.equal(soundscape.setGuqin(true), true)
  assert.equal(soundscape.guqin, true)
  assert.equal(instances.length, 0, 'setGuqin alone does not create AudioContext')

  soundscape.setEnabled(true)
  const ctx = instances[0]
  const lowpassEventsBefore = ctx.filters[0].frequency.events.length
  const oscsBefore = ctx.oscillators.length

  // update({ guqin }) updates guqin without re-ramping filters; repeated identical update is idempotent
  soundscape.update({ guqin: false })
  assert.equal(soundscape.guqin, false)
  assert.equal(ctx.filters[0].frequency.events.length, lowpassEventsBefore)

  assert.equal(soundscape.toggleGuqin(), true)
  assert.equal(soundscape.guqin, true)
  soundscape.update({ guqin: true })
  assert.equal(ctx.filters[0].frequency.events.length, lowpassEventsBefore)

  // Advancing timers past 28s triggers sparse 1-2 note (3-6 oscillator) guqin plucks
  t.mock.timers.tick(28500)
  const createdOscs = ctx.oscillators.slice(oscsBefore)
  assert.ok(createdOscs.length === 3 || createdOscs.length === 6, `expected 3 or 6 guqin partials, got ${createdOscs.length}`)
  const lastGuqinGain = ctx.gains.at(-1)
  assert.ok(lastGuqinGain.gain.events.some(e => e.type === 'exponentialRamp' || e.type === 'linearRamp'))
  for (const osc of createdOscs) {
    assert.equal(typeof osc.onended, 'function')
    osc.onended()
    assert.equal(osc.disconnected, 1)
  }
  assert.equal(lastGuqinGain.disconnected, 1)

  // Disabling guqin stops further scheduled plucks
  assert.equal(soundscape.setGuqin(false), false)
  const countAfterDisable = ctx.oscillators.length
  t.mock.timers.tick(30000)
  assert.equal(ctx.oscillators.length, countAfterDisable)

  // Re-enable guqin then dispose(): all timers cancelled
  assert.equal(soundscape.toggleGuqin(), true)
  soundscape.dispose()
  assert.equal(soundscape.guqin, false)
  t.mock.timers.tick(30000)
  assert.equal(ctx.oscillators.length, countAfterDisable)
})

test('playBell lazily creates AudioContext even when soundscape is disabled, gates on hidden, and disconnects', () => {
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)

  assert.equal(soundscape.enabled, false)
  assert.equal(soundscape.playBell(), true)
  assert.equal(soundscape.enabled, false, 'playBell leaves ambient soundscape disabled')
  assert.equal(instances.length, 1)

  const ctx = instances[0]
  assert.equal(ctx.resumed, 1)
  assert.equal(ctx.gains[0].gain.value, 0, 'ambient master gain stays muted')
  const bellOscs = ctx.oscillators.slice(-3)
  assert.equal(bellOscs.length, 3)
  const bellGain = ctx.gains.at(-1)
  assert.ok(bellGain.connections.includes(ctx.destination))
  for (const osc of bellOscs) {
    osc.onended()
    assert.equal(osc.disconnected, 1)
  }
  assert.equal(bellGain.disconnected, 1)

  // Hidden silences playBell
  soundscape.update({ hidden: true })
  const countBeforeHidden = ctx.oscillators.length
  assert.equal(soundscape.playBell(), false)
  assert.equal(ctx.oscillators.length, countBeforeHidden)

  soundscape.dispose()
  assert.equal(soundscape.playBell(), false)
})

test('StereoPannerNode clamps pan to [-0.75, 0.75], auto-disconnects, and degrades cleanly when absent', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)
  soundscape.setEnabled(true)
  const ctx = instances[0]

  // playRipple clamps pan to [-0.75, 0.75] and disconnects panner onended
  assert.equal(soundscape.playRipple(0.8, 1.4), true)
  const rippleOsc = ctx.oscillators.at(-1)
  const ripplePanner = ctx.panners.at(-1)
  assert.equal(ripplePanner.pan.value, 0.75)
  assert.equal(ripplePanner.disconnected, 0)
  rippleOsc.onended()
  assert.equal(ripplePanner.disconnected, 1)

  t.mock.timers.tick(100)
  assert.equal(soundscape.playRipple(0.8, -1.8), true)
  assert.equal(ctx.panners.at(-1).pan.value, -0.75)
  ctx.oscillators.at(-1).onended()

  // playChime supports pan and clamps to [-0.75, 0.75]
  assert.equal(soundscape.playChime('lantern', -0.95), true)
  const chimePanners = ctx.panners.slice(-2)
  assert.ok(chimePanners.every(p => p.pan.value === -0.75))
  for (const osc of ctx.oscillators.slice(-2)) osc.onended()
  assert.ok(chimePanners.every(p => p.disconnected === 1))

  // triggerDroplet & triggerGuqin apply bounded stereo panning and disconnect cleanly
  const pannersBefore = ctx.panners.length
  const sourcesBefore = ctx.sources.length
  soundscape.update({ weather: 'rain', wet: 1.4, indoor: true, guqin: true })
  t.mock.timers.tick(28500)
  const newPanners = ctx.panners.slice(pannersBefore)
  assert.ok(newPanners.length > 0)
  for (const p of newPanners) {
    assert.ok(p.pan.value >= -0.75 && p.pan.value <= 0.75)
  }
  for (const src of ctx.sources.slice(sourcesBefore)) src.onended?.()
  for (const osc of ctx.oscillators) osc.onended?.()
  assert.ok(newPanners.every(p => p.disconnected >= 1))

  soundscape.dispose()

  // Graceful degradation when AudioContext lacks createStereoPanner
  class NoPannerAudioContext extends MockAudioContext {}
  NoPannerAudioContext.prototype.createStereoPanner = undefined
  const fallbackSound = createSoundscape(NoPannerAudioContext)
  fallbackSound.setEnabled(true)
  const fallbackCtx = instances.at(-1)
  assert.equal(fallbackSound.playRipple(0.7, 0.5), true)
  assert.equal(fallbackSound.playChime('ink', -0.3), true)
  assert.equal(fallbackCtx.panners.length, 0)
  const lastGain = fallbackCtx.gains.at(-1)
  assert.ok(lastGain.connections.some(dest => dest.connections?.includes(fallbackCtx.filters[0])))
  fallbackSound.dispose()
})

test('createRoomIR and ConvolverNode reverb configure indoor/garden IR and degrade gracefully', () => {
  assert.equal(createRoomIR(null), null)

  const { MockAudioContext, instances } = createMockAudioContextClass()
  const soundscape = createSoundscape(MockAudioContext)
  soundscape.setEnabled(true)
  const ctx = instances[0]

  // Stereo IR generated by createRoomIR
  const customIR = createRoomIR(ctx, 0.3, 2.5)
  assert.equal(customIR.numberOfChannels, 2)
  assert.equal(customIR.length, Math.floor(44100 * 0.3))
  assert.ok(Math.abs(customIR.getChannelData(0)[0]) < 1e-6)
  assert.ok(Math.abs(customIR.getChannelData(1)[100]) > Math.abs(customIR.getChannelData(1)[customIR.length - 1]))

  // Indoor starts with 0.45s IR and 0.18 wet gain
  assert.equal(ctx.convolvers.length, 1)
  const convolver = ctx.convolvers[0]
  assert.equal(convolver.buffer.length, Math.floor(44100 * 0.45))
  const reverbWetGain = convolver.connections[0]
  assert.equal(reverbWetGain.gain.value, 0.18)

  // Switching to garden updates wet gain to 0.1 and swaps to 0.22s IR
  soundscape.update({ weather: 'rain', indoor: false, focus: 'garden' })
  assert.equal(reverbWetGain.gain.value, 0.1)
  assert.equal(convolver.buffer.length, Math.floor(44100 * 0.22))

  soundscape.dispose()
  assert.equal(convolver.disconnected, 1)
  assert.equal(reverbWetGain.disconnected, 1)

  // Graceful degradation when AudioContext lacks createConvolver
  class NoConvolverAudioContext extends MockAudioContext {}
  NoConvolverAudioContext.prototype.createConvolver = undefined
  const drySound = createSoundscape(NoConvolverAudioContext)
  drySound.setEnabled(true)
  const dryCtx = instances.at(-1)
  assert.equal(dryCtx.convolvers.length, 0)
  assert.equal(drySound.playRipple(0.8, 0.2), true)
  drySound.dispose()
})

test('canSpeakLocal and speakLocal select Chinese voice, modulate speech envelope, and cancel cleanly', (t) => {
  // Node runtime without speechSynthesis degrades safely
  assert.equal(canSpeakLocal(), false)
  assert.equal(speakLocal('雨落檐前'), false)

  const prevSynth = globalThis.speechSynthesis
  const prevUtterance = globalThis.SpeechSynthesisUtterance
  t.after(() => {
    globalThis.speechSynthesis = prevSynth
    globalThis.SpeechSynthesisUtterance = prevUtterance
  })

  const spoken = []
  let cancelCount = 0
  const voices = [
    { lang: 'en-US', name: 'Samantha' },
    { lang: 'zh-CN', name: 'Kangkang Male' },
    { lang: 'zh-CN', name: 'Microsoft Xiaoxiao Online (Natural)' },
  ]

  globalThis.SpeechSynthesisUtterance = class MockUtterance {
    constructor(text) {
      this.text = text
      this.lang = ''
      this.rate = 1
      this.pitch = 1
      this.voice = null
      this.onend = null
      this.onerror = null
    }
  }
  globalThis.speechSynthesis = {
    speaking: false,
    getVoices() {
      return voices
    },
    speak(utterance) {
      this.speaking = true
      spoken.push(utterance)
    },
    cancel() {
      cancelCount += 1
      this.speaking = false
    },
  }

  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  assert.equal(canSpeakLocal(), true)
  assert.equal(speakLocal('雨落青瓦'), true)
  assert.equal(spoken.length, 1)
  assert.equal(spoken[0].voice.name, 'Microsoft Xiaoxiao Online (Natural)')
  assert.equal(spoken[0].rate, 0.94)
  assert.equal(spoken[0].pitch, 1.05)

  const soundscape = createSoundscape(undefined)
  assert.equal(soundscape.speakLocal('   '), false)
  assert.equal(soundscape.speakLocal('水院听雨'), true)
  const u = spoken.at(-1)
  assert.equal(u.lang, 'zh-CN')

  // Envelope fluctuates smoothly within [0.15, 0.55] while speaking
  const samples = []
  for (let i = 0; i < 6; i++) {
    t.mock.timers.tick(60)
    const lvl = soundscape.getSpeechLevel()
    assert.ok(lvl >= 0.15 && lvl <= 0.55, `speech level ${lvl} out of [0.15, 0.55]`)
    samples.push(lvl)
  }
  assert.ok(new Set(samples).size > 1, 'envelope fluctuates over time')

  // Natural onend resets speech level to 0
  u.onend()
  assert.equal(soundscape.getSpeechLevel(), 0)

  // stopSpeech cancels speechSynthesis and resets speech level
  assert.equal(soundscape.speakLocal('煮茶静听'), true)
  const cancelsBeforeStop = cancelCount
  assert.ok(soundscape.getSpeechLevel() >= 0.15)
  soundscape.stopSpeech()
  assert.equal(cancelCount, cancelsBeforeStop + 1)
  assert.equal(soundscape.getSpeechLevel(), 0)

  // dispose also cancels active local speech
  assert.equal(soundscape.speakLocal('夜泊水院'), true)
  const cancelsBeforeDispose = cancelCount
  soundscape.dispose()
  assert.equal(cancelCount, cancelsBeforeDispose + 1)
  assert.equal(soundscape.getSpeechLevel(), 0)
  assert.equal(soundscape.speakLocal('已销毁'), false)
})

test('createSoundscape degrades safely without AudioContext or when AudioContext throws', async () => {
  const noCtx = createSoundscape(undefined)
  assert.equal(noCtx.enabled, false)
  assert.equal(noCtx.toggle(), false)
  assert.equal(noCtx.setEnabled(true), false)
  assert.equal(noCtx.enabled, false)
  assert.equal(noCtx.playRipple(0.8), false)
  assert.equal(noCtx.playChime('ink'), false)
  assert.equal(noCtx.playBell(), false)
  assert.equal(noCtx.setGuqin(true), true)
  assert.equal(noCtx.toggleGuqin(), false)
  assert.equal(noCtx.getSpeechLevel(), 0)
  assert.equal(await noCtx.speakAudio('AAAA'), false)
  noCtx.stopSpeech()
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
  assert.equal(broken.playRipple(0.8), false)
  assert.equal(broken.playChime('lantern'), false)
  assert.equal(broken.playBell(), false)
  assert.equal(broken.getSpeechLevel(), 0)
  assert.equal(await broken.speakAudio('AAAA'), false)
  broken.stopSpeech()
  broken.update({ weather: 'rain' })
  broken.dispose()
})

test('lib/room/soundscape.js complies with static offline/sandbox checks', async () => {
  const source = await readFile(join(root, 'lib', 'room', 'soundscape.js'), 'utf8')
  assert.ok(!/\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon)\b|document\.cookie/.test(source))
  assert.ok(!/\b(?:fetch|EventSource|postMessage)\b/.test(source))
  assert.ok(!/\bfrom\s+['"]/.test(source))
})
