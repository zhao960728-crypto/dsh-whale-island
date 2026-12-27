import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  buildGallery,
  stampPostcardCanvas,
  chunkBackupForImport
} from '../lib/room/gallery.js'

const FORBIDDEN = /\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|EventSource|postMessage)\b|document\.cookie/
const encoder = new TextEncoder()

test('buildGallery sorts up to 12 notebook cards newest-first with readable labels', () => {
  assert.deepEqual(buildGallery(null, null), [])
  assert.deepEqual(buildGallery({ cards: [] }, {}), [])

  const baseAt = Date.parse('2026-09-01T10:00:00+08:00')
  const cards = Array.from({ length: 14 }, (_, i) => ({
    at: baseAt + i * 86400000,
    observed: baseAt + i * 86400000 - 10000,
    motif: i === 13 ? 'mist' : i % 2 ? 'rain' : 'pond',
    level: 2,
    seed: 100 + i,
    style: i === 13 ? 'gate' : 'reed',
    fish: i === 12 ? 'redcap' : null,
    from: null
  }))

  const gallery = buildGallery({ schema: 1, sightings: [], cards }, {})
  assert.equal(gallery.length, 12)
  assert.equal(gallery[0].index, 0)
  assert.equal(gallery[0].at, cards[13].at)
  assert.equal(gallery[0].motifName, '烟岚')
  assert.equal(gallery[0].styleName, '月洞门框景')
  assert.equal(gallery[0].dateText, '2026年9月14日')
  assert.equal(gallery[1].fishName, '白底红斑锦鲤')
  assert.equal(gallery[11].at, cards[2].at)
})

test('stampPostcardCanvas stamps colophon and seal safely and returns null without DOM', () => {
  assert.equal(stampPostcardCanvas(null), null)
  assert.equal(stampPostcardCanvas({ width: 768, height: 432 }), null)

  const ops = []
  const fakeOut = {
    width: 0,
    height: 0,
    getContext(type) {
      if (type !== '2d') return null
      return {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: '',
        textBaseline: '',
        shadowColor: '',
        shadowBlur: 0,
        save() { ops.push('save') },
        restore() { ops.push('restore') },
        drawImage(...args) { ops.push(['drawImage', ...args.slice(1)]) },
        fillRect(...args) { ops.push(['fillRect', ...args]) },
        strokeRect(...args) { ops.push(['strokeRect', ...args]) },
        fillText(...args) { ops.push(['fillText', ...args]) }
      }
    }
  }

  const prevDoc = globalThis.document
  globalThis.document = {
    createElement(tag) {
      return tag === 'canvas' ? fakeOut : null
    }
  }
  try {
    const src = { width: 3200, height: 1800 }
    const stamped = stampPostcardCanvas(src, {
      title: '听雨斋',
      term: '冬至',
      houLabel: '初候',
      dateText: '2026年12月22日'
    })
    assert.equal(stamped, fakeOut)
    assert.equal(stamped.width, 1600)
    assert.equal(stamped.height, 900)
    assert.ok(ops.some(op => Array.isArray(op) && op[0] === 'drawImage' && op[3] === 1600 && op[4] === 900))
    assert.ok(ops.some(op => Array.isArray(op) && op[0] === 'fillText' && op[1] === '屿'))
    assert.ok(ops.some(op => Array.isArray(op) && op[0] === 'fillText' && op[1].includes('听雨斋 · 冬至 初候 · 2026年12月22日')))
  } finally {
    if (prevDoc === undefined) delete globalThis.document
    else globalThis.document = prevDoc
  }
})

test('chunkBackupForImport splits backups under UTF-8 maxBytes including multi-byte Chinese text', () => {
  assert.deepEqual(chunkBackupForImport(null), [])
  assert.deepEqual(chunkBackupForImport({ schema: 1, entries: [], reflections: [] }), [])

  const entries = Array.from({ length: 25 }, (_, i) => ({
    createdAt: 1700000000000 + i * 1000,
    weather: 'rain',
    term: '谷雨',
    source: 'local',
    userText: `第${i}封：今天窗外落雨了，池面一圈一圈漾开涟漪。`,
    replyText: `刚在廊下听了一会儿雨声，水气润着山茶叶子，屋里茶还温着。`
  }))
  const reflections = Array.from({ length: 6 }, (_, i) => ({
    createdAt: 1700000000000 + i * 86400000,
    summary: `印象${i}：喜欢在起雾的清晨看锦鲤游过石桥。`,
    sourceIds: [i + 1]
  }))

  const chunks = chunkBackupForImport({ schema: 1, entries, reflections }, 900)
  assert.ok(chunks.length >= 4)

  const recoveredEntries = []
  const recoveredReflections = []
  for (const chunk of chunks) {
    assert.equal(chunk.schema, 1)
    assert.ok(encoder.encode(JSON.stringify(chunk)).length <= 900)
    recoveredEntries.push(...chunk.entries)
    recoveredReflections.push(...chunk.reflections)
  }
  assert.equal(recoveredEntries.length, entries.length)
  assert.equal(recoveredReflections.length, reflections.length)

  // Oversized single entry is safely truncated to fit within maxBytes
  const huge = {
    schema: 1,
    entries: [{
      createdAt: 1700000000000,
      weather: 'sun',
      term: '立夏',
      source: 'api',
      userText: '山水画卷'.repeat(400),
      replyText: '听雨喝茶'.repeat(400)
    }],
    reflections: []
  }
  const smallChunks = chunkBackupForImport(huge, 400)
  assert.equal(smallChunks.length, 1)
  assert.ok(encoder.encode(JSON.stringify(smallChunks[0])).length <= 400)
  assert.ok(smallChunks[0].entries[0].userText.length > 0)
})

test('gallery.js complies with build.test.js static constraints', async () => {
  const src = await readFile(new URL('../lib/room/gallery.js', import.meta.url), 'utf8')
  assert.ok(!FORBIDDEN.test(src), 'gallery.js contains forbidden browser/network API')
})
