import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  FOCUS_PRESETS,
  createTeaFocus,
  focusPrompt,
  formatLocalJournal
} from '../lib/room/focus.js'

const FORBIDDEN = /\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|EventSource|postMessage)\b|document\.cookie/

test('FOCUS_PRESETS exposes the three standard presets', () => {
  assert.deepEqual(
    FOCUS_PRESETS.map(p => ({ id: p.id, minutes: p.minutes, label: p.label })),
    [
      { id: 'tea', minutes: 15, label: '一盏茶' },
      { id: 'incense', minutes: 25, label: '一炷香' },
      { id: 'scroll', minutes: 45, label: '半卷书' }
    ]
  )
})

test('createTeaFocus handles presets, countdown, pause/resume, cancel, and single completion callback', () => {
  let now = 1000000
  const completed = []
  const focus = createTeaFocus({
    clock: () => now,
    onComplete: preset => completed.push(preset)
  })

  assert.deepEqual(focus.status(), {
    active: false,
    paused: false,
    presetId: null,
    label: '',
    totalMs: 0,
    remainingMs: 0,
    progress: 0,
    formatted: '00:00'
  })

  // Start 'tea' (15 min = 900000 ms)
  assert.equal(focus.start('tea'), true)
  assert.equal(focus.status().formatted, '15:00')
  assert.equal(focus.status().label, '一盏茶')

  now += 28000
  const mid = focus.tick()
  assert.equal(mid.formatted, '14:32')
  assert.equal(mid.remainingMs, 872000)
  assert.ok(mid.progress > 0 && mid.progress < 0.1)

  // Pause holds remainingMs steady while clock advances
  assert.equal(focus.pause(), true)
  assert.equal(focus.pause(), false)
  now += 60000
  assert.equal(focus.tick().remainingMs, 872000)
  assert.equal(focus.status().paused, true)

  // Resume continues countdown
  assert.equal(focus.resume(), true)
  assert.equal(focus.resume(), false)
  now += 872000
  const done = focus.tick()
  assert.equal(done.active, false)
  assert.equal(done.formatted, '00:00')
  assert.equal(completed.length, 1)
  assert.equal(completed[0].id, 'tea')
  assert.equal(completed[0].minutes, 15)

  // Subsequent ticks must never fire onComplete again
  now += 50000
  focus.tick()
  assert.equal(completed.length, 1)

  // Start by minutes ('incense' = 25, 'scroll' = 45) and cancel
  assert.equal(focus.start(25), true)
  assert.equal(focus.status().presetId, 'incense')
  assert.equal(focus.cancel(), true)
  assert.equal(focus.cancel(), false)
  assert.equal(focus.status().active, false)
  assert.equal(completed.length, 1)

  assert.equal(focus.start('scroll'), true)
  assert.equal(focus.status().formatted, '45:00')
  assert.equal(focus.status().label, '半卷书')
})

test('createTeaFocus handles invalid arguments and backward clocks safely', () => {
  let now = 50000
  const focus = createTeaFocus({ clock: () => now })

  for (const bad of [-5, 0, NaN, Infinity, null, 'unknown', {}, false]) {
    assert.equal(focus.start(bad), false)
    assert.equal(focus.status().active, false)
  }

  assert.equal(focus.start(10), true)
  assert.equal(focus.status().presetId, 'custom')
  assert.equal(focus.status().formatted, '10:00')

  // Backward clock should never increase remainingMs
  now -= 10000
  assert.equal(focus.tick().remainingMs, 600000)
  focus.tick(NaN)
  assert.equal(focus.status().remainingMs, 600000)
})

test('focusPrompt returns restrained start and done lines', () => {
  for (const preset of FOCUS_PRESETS) {
    const startLine = focusPrompt('start', preset, { term: '立秋' }, 'rain')
    const doneLine = focusPrompt('done', preset, { term: '立秋' }, 'rain')
    assert.ok(startLine.length >= 10)
    assert.ok(doneLine.length >= 10)
    assert.notEqual(startLine, doneLine)
    assert.doesNotMatch(startLine + doneLine, /打卡|积分|成就|任务/)
  }
})

test('formatLocalJournal builds clean Chinese Markdown without leaking secrets or paths', () => {
  const ts = Date.parse('2026-11-07T10:30:00+08:00')
  const result = formatLocalJournal({
    now: ts,
    almanac: { term: '立冬', pentad: '水始冰' },
    weather: 'mist',
    bookTitle: '檐下',
    bookPage: 2,
    gardenStage: 3,
    personalNote: '山茶花开了，窗台很静。',
    keepsakes: [
      { id: 'petal', name: '压干山茶瓣', spot: '茶案一角', summary: '2026年11月7日照料' }
    ],
    reflections: [
      { summary: '喜在起雾天窗边喝茶。' }
    ],
    entries: [
      { userText: '起雾了', replyText: '远山藏在雾里了。', term: '立冬', source: 'local', createdAt: ts }
    ]
  })

  assert.equal(result.filename, '鲸屿纪念册-2026-11-07.md')
  assert.match(result.markdown, /# 鲸屿纪念册 · 2026年11月7日/)
  assert.match(result.markdown, /立冬 · 水始冰/)
  assert.match(result.markdown, /《檐下》第 3 页/)
  assert.match(result.markdown, /山茶正值花开/)
  assert.match(result.markdown, /压干山茶瓣/)
  assert.match(result.markdown, /喜在起雾天窗边喝茶/)
  assert.match(result.markdown, /寄语：起雾了/)
  assert.doesNotMatch(result.markdown, /apiKey|baseUrl|C:\\|\/Users\//i)
})

test('focus.js complies with build.test.js static constraints', async () => {
  const src = await readFile(new URL('../lib/room/focus.js', import.meta.url), 'utf8')
  assert.ok(!FORBIDDEN.test(src), 'focus.js contains forbidden browser/network API')
})
