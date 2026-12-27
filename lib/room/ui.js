import { cities, conditions, times, roomSky, midnight, chinaTime } from './climate.js'
import { activities } from './motion.js'
import { objectNames } from './props.js'
import { solarTerm, formatTermBadge } from './almanac.js'
import { FOCUS_PRESETS } from './focus.js'

const $ = id => document.getElementById(id)
const locations = {wave:'茶案',watch:'水院',sleep:'卧室',read:'书墙',think:'茶案',work:'书案',tea:'茶案',
  letter:'信箱',rest:'坐榻',welcome:'茶案',walk:'窗边',window:'窗边',water:'盆栽',inspect:'山茶',prune:'山茶',stretch:'窗前',bow:'茶案'}
const phase = {reach:'取',grasp:'握住',lift:'拿起',return:'放回'}
const using = {work:'看平板',tea:'饮茶',letter:'展开信纸',water:'浇花',read:'翻页'}

function actionLabel({ pose, mode, goal, contact, wish, review, practice, gaze }) {
  if (mode === 'pause') return '已暂停'
  if (pose === 'walk') return '走向' + (locations[goal] || '屋里')
  if(practice&&pose===goal&&(!contact||contact.phase==='use'))return practice.kind==='dance'?'试舞':'念句子'
  if(gaze&&wish&&pose==='watch')return '看鱼'
  if(wish&&pose===goal&&(!contact||contact.phase==='use'))return wish.label
  if(review&&pose==='work'&&contact?.phase==='use')return '看画'
  if (contact) {
    if (phase[contact.phase]) return phase[contact.phase] + objectNames[pose]
    if (contact.phase === 'turn') return '转身'
    if (pose === 'work' || contact.beat > .15 && (pose !== 'read' || contact.beat < .92)) return using[pose]
  }
  return activities[pose] || '随心'
}

function addChoice(group, key, value, label) {
  const button = document.createElement('button')
  button.textContent = label
  button.dataset[key] = value
  $(group).append(button)
}
function mark(group, key, value) {
  for (const button of $(group).querySelectorAll('[data-' + key + ']')) {
    button.setAttribute('aria-pressed', String(button.dataset[key] === value))
  }
}

function skyControls(onChange, { onLiveWeather, onNotice } = {}) {
  const settings = {city:'hangzhou', weather:'sun', time:'now'}
  for (const [key, [label]] of Object.entries(cities)) $('city').add(new Option(label, key))
  for (const [key, label] of Object.entries(times)) addChoice('times', 'time', key, label)
  for (const [key, label] of Object.entries(conditions)) addChoice('weather', 'weather', key, label)
  let lastMinute, live = false, liveBusy = false, liveMeta = null, liveTicket = 0
  const liveButton = $('liveWeather')
  function syncLive() {
    if (!liveButton) return
    liveButton.setAttribute('aria-pressed', String(live))
    liveButton.disabled = liveBusy
  }
  function update() {
    const sky = roomSky(settings)
    if (live && liveMeta && Number.isFinite(liveMeta.wind)) {
      sky.data = { ...sky.data, wind: liveMeta.wind }
    }
    const almanacInfo = solarTerm(sky.time)
    lastMinute = Math.floor(sky.time / 60000)
    const clock = chinaTime(sky.time)
    $('skyLabel').textContent = [cities[settings.city][0], clock, conditions[settings.weather], formatTermBadge(almanacInfo)].join(' · ')
    $('clock').textContent = clock
    $('time').value = Math.floor((sky.time - midnight(sky.time)) / 60000)
    $('solar').textContent = '北京时间　日出 ' + chinaTime(sky.pos.sunrise) + '　日落 ' + chinaTime(sky.pos.sunset)
    if ($('almanac')) $('almanac').textContent = almanacInfo.note + ' · ' + almanacInfo.bloomHint
    mark('times', 'time', settings.time)
    mark('weather', 'weather', settings.weather)
    syncLive()
    onChange(sky, almanacInfo)
  }
  async function fetchLiveWeather() {
    if (typeof onLiveWeather !== 'function') {
      liveTicket++
      live = false
      liveBusy = false
      liveMeta = null
      syncLive()
      onNotice?.('离线，已用本地天色')
      return
    }
    const ticket = ++liveTicket
    const reqCity = settings.city
    liveBusy = true
    syncLive()
    try {
      const res = await onLiveWeather(reqCity)
      if (ticket !== liveTicket || settings.city !== reqCity) return
      if (res?.ok && Object.hasOwn(conditions, res.weather)) {
        live = true
        liveMeta = { wind: res.wind, temp: res.temp }
        settings.weather = res.weather
        update()
        const temp = Number.isFinite(res.temp) ? ' ' + Math.round(res.temp) + '°C' : ''
        onNotice?.('实况：' + cities[reqCity][0] + ' ' + conditions[res.weather] + temp, 3600)
      } else {
        live = false
        liveMeta = null
        syncLive()
        onNotice?.('离线，已用本地天色')
      }
    } catch {
      if (ticket !== liveTicket || settings.city !== reqCity) return
      live = false
      liveMeta = null
      syncLive()
      onNotice?.('离线，已用本地天色')
    } finally {
      if (ticket === liveTicket) {
        liveBusy = false
        syncLive()
      }
    }
  }
  if (liveButton) {
    liveButton.onclick = () => {
      if (live) {
        liveTicket++
        liveBusy = false
        live = false
        liveMeta = null
        update()
      } else {
        fetchLiveWeather()
      }
    }
  }
  $('city').onchange = e => {
    liveTicket++
    settings.city = e.target.value
    update()
    if (live) fetchLiveWeather()
  }
  $('time').oninput = e => { settings.time = e.target.valueAsNumber; update() }
  for (const button of $('times').children) button.onclick = () => {
    Object.assign(settings, button.dataset)
    update()
  }
  for (const button of $('weather').children) button.onclick = () => {
    liveTicket++
    liveBusy = false
    live = false
    liveMeta = null
    Object.assign(settings, button.dataset)
    update()
  }
  update()
  return (force = false) => {
    if (force || settings.time === 'now' && Math.floor(Date.now() / 60000) !== lastMinute) update()
  }
}

export function roomUI({ views, move, act, orbit, onSky, resize, onSoundToggle, onLiveWeather, onLantern, onGuqinToggle, onTeaFocus, onSnapshot, onStyleChange }) {
  const toggles = ['forecast','teaFocus','more','pose'].map($).filter(Boolean)
  let opened, previousMode
  let hintTimer
  const dismissHint = () => { $('hint').hidden = true;clearTimeout(hintTimer) }
  function hint(text,ms=5200){
    dismissHint()
    $('hint').textContent=text
    $('hint').hidden=false
    hintTimer=setTimeout(dismissHint,ms)
  }
  function close(restoreFocus = false) {
    if (!opened) return
    $(opened.getAttribute('aria-controls')).hidden = true
    opened.setAttribute('aria-expanded', 'false')
    if (restoreFocus) opened.focus({preventScroll:true})
    opened = null
  }
  for (const button of toggles) button.onclick = () => {
    const show = opened !== button
    close()
    dismissHint()
    if (show) {
      opened = button
      $(button.getAttribute('aria-controls')).hidden = false
      button.setAttribute('aria-expanded', 'true')
    }
  }
  function toggleChrome() {
    close()
    dismissHint()
    $('chrome').hidden = !$('chrome').hidden
    $('home').focus({preventScroll:true})
  }
  $('hide').onclick = toggleChrome
  const soundButton = $('sound')
  function syncSound(enabled) {
    if (!soundButton) return
    const on = Boolean(enabled)
    soundButton.setAttribute('aria-pressed', String(on))
    soundButton.title = on ? '关闭雨声' : '听雨声'
    soundButton.setAttribute('aria-label', soundButton.title)
  }
  if (soundButton) {
    soundButton.onclick = () => {
      close()
      const next = onSoundToggle?.()
      if (typeof next === 'boolean') syncSound(next)
    }
  }
  const snapshotButton = $('snapshot')
  if (snapshotButton) {
    snapshotButton.onclick = () => {
      close()
      onSnapshot?.()
    }
  }
  const lanternButton = $('lantern')
  function syncLantern(status) {
    if (!lanternButton) return
    lanternButton.hidden = !(status?.night || status?.dusk)
  }
  if (lanternButton) {
    lanternButton.onclick = () => {
      close()
      dismissHint()
      onLantern?.()
    }
  }
  const guqinButton = $('guqinToggle')
  function syncGuqin(enabled) {
    if (!guqinButton) return
    guqinButton.setAttribute('aria-pressed', String(Boolean(enabled)))
  }
  if (guqinButton) {
    guqinButton.onclick = () => {
      const next = onGuqinToggle?.()
      if (typeof next === 'boolean') syncGuqin(next)
    }
  }
  function syncArtStyle(mode = 'natural') {
    if ($('artStyles')) mark('artStyles', 'style', mode)
  }
  if ($('artStyles')) {
    for (const button of $('artStyles').children) {
      button.onclick = () => {
        const mode = button.dataset.style || 'natural'
        const actual = onStyleChange?.(mode)
        if (actual) syncArtStyle(actual)
      }
    }
  }
  const teaButton = $('teaFocus')
  const teaTimer = $('teaTimer')
  const teaState = $('teaState')
  const teaControls = $('teaControls')
  const teaToggle = $('teaToggle')
  const teaStop = $('teaStop')
  if ($('teaPresets')) {
    for (const preset of FOCUS_PRESETS) {
      addChoice('teaPresets', 'preset', preset.id, preset.minutes + '分 · ' + preset.label)
    }
    for (const button of $('teaPresets').children) {
      button.onclick = () => {
        close()
        onTeaFocus?.('start', button.dataset.preset)
      }
    }
  }
  if (teaToggle) teaToggle.onclick = () => onTeaFocus?.('toggle')
  if (teaStop) teaStop.onclick = () => { close(); onTeaFocus?.('cancel') }
  function syncTeaFocus(status = {}) {
    const active = Boolean(status.active)
    const paused = Boolean(status.paused)
    if (teaButton) teaButton.setAttribute('aria-pressed', String(active))
    if (teaTimer) {
      teaTimer.hidden = !active
      teaTimer.textContent = active ? (status.formatted || '') : ''
    }
    if (teaState) {
      teaState.textContent = active
        ? (status.label ? status.label + ' · ' : '') + (paused ? '暂歇中' : status.formatted || '')
        : '随心择一盏工夫'
    }
    if (teaControls) teaControls.hidden = !active
    if (teaToggle) teaToggle.textContent = paused ? '继续' : '暂停'
    if ($('teaPresets')) mark('teaPresets', 'preset', active ? (status.presetId || '') : '')
  }
  $('pause').onclick = () => { close(); act('pause') }
  for (const [key,label] of Object.entries(activities)) {
    if (key === 'pause') continue
    addChoice('actions', 'pose', key, label)
  }
  for (const button of $('actions').children) button.onclick = () => {
    close(true)
    act(button.dataset.pose)
  }
  for (const [id, [label]] of Object.entries(views)) {
    if (!$('spots').querySelector('[data-id="' + id + '"]')) addChoice('stops', 'id', id, label)
  }
  for (const button of document.querySelectorAll('[data-id]')) button.onclick = () => {
    dismissHint()
    close(true)
    move(button.dataset.id)
  }
  for (const button of $('angles').children) button.onclick = () => { close(); orbit(button.dataset.angle) }
  function focus(id) {
    $('angles').hidden = id !== 'xiaoyu'
    if (id !== 'home') dismissHint()
    mark('spots', 'id', id)
    mark('stops', 'id', id)
    const other = $('stops').querySelector('[aria-pressed=true]')
    $('position').textContent = other?.textContent || '漫游'
    $('more').classList.toggle('current', Boolean(other) || id === 'free')
  }
  function pose(state) {
    const label = actionLabel(state)
    if ($('actionLabel').textContent !== label) {
      $('actionLabel').textContent = label
      $('pose').setAttribute('aria-label', '选择动作，当前' + label)
    }
    const thought = state.reason || '随心走走'
    if ($('thought').textContent !== thought) $('thought').textContent = thought
    if (state.mode === previousMode) return
    previousMode = state.mode
    const paused = state.mode === 'pause'
    $('pose').dataset.paused = String(paused)
    $('pause').title = paused ? '继续动作' : '暂停动作'
    $('pause').setAttribute('aria-label', $('pause').title)
    $('pause').setAttribute('aria-pressed', String(paused))
    $('playIcon').setAttribute('d', paused ? 'M7 4l12 8-12 8z' : 'M8 5v14M16 5v14')
    if (!paused) mark('actions','pose', state.mode)
  }
  const fullscreen = $('expand')
  fullscreen.hidden = !document.fullscreenEnabled
  fullscreen.onclick = async () => {
    close()
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { fullscreen.hidden = true }
  }
  document.addEventListener('fullscreenchange', () => {
    const full = Boolean(document.fullscreenElement)
    fullscreen.title = full ? '退出全屏' : '全屏'
    fullscreen.setAttribute('aria-label', fullscreen.title)
    $('fullIcon').setAttribute('d', full ? 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5' : 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5')
    resize()
  })
  const syncClock = skyControls(onSky, { onLiveWeather, onNotice: hint })
  hintTimer=setTimeout(dismissHint, 6000)
  return { close, focus, pose, toggleChrome, syncClock, hint, dismissHint, sound: syncSound, lantern: syncLantern, guqin: syncGuqin, teaFocus: syncTeaFocus, artStyle: syncArtStyle }
}
