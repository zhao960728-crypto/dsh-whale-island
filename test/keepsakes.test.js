import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from '../lib/room/three.js'
import { deriveKeepsakes, createKeepsakeLayer } from '../lib/room/keepsakes.js'
import { emptyLife } from '../lib/room/life.js'
import { emptyInterests } from '../lib/room/interests.js'
import { emptyCharacter } from '../lib/room/character.js'
import { emptyLeisure } from '../lib/room/leisure.js'
import { advanceRoom, emptyNotebook } from '../lib/room/notebook.js'
import { reading } from '../lib/room/voice.js'

const day = 86400000
const t0 = Date.parse('2026-05-05T09:15:00+08:00')
const FORBIDDEN = /\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|EventSource|postMessage)\b|document\.cookie/

function blank() {
  return {
    state: emptyLife(),
    mind: emptyInterests(),
    notebook: emptyNotebook(),
    character: emptyCharacter(),
    leisure: emptyLeisure(),
    hope: null,
    draft: null
  }
}

function step(r, event, at) {
  const base = ['pursuit', 'practice', 'own'].includes(event.type) ? r.state.version : r.state.edit
  const out = advanceRoom(
    r.state,
    r.mind,
    r.notebook,
    event.type === 'sync' ? event : { ...event, base },
    at,
    r.character,
    r.leisure,
    r.hope,
    r.draft
  )
  assert.equal(out.conflict, false, JSON.stringify(event))
  return out
}

function tendGarden(r, at, kind = 'prune') {
  const a = step(r, {
    type: 'pursuit', topic: 'garden', kind: 'inspect', sky: 'sun',
    motif: 'pond', night: false, needs: [75, 25, 50, 55], began: null
  }, at)
  return step(a, {
    type: 'pursuit', topic: 'garden', kind, sky: 'sun',
    motif: 'pond', night: false, needs: [75, 25, 50, 55], began: at
  }, at + 15000)
}

function spotFish(r, at, fish = 'redcap', bank = 'west') {
  const a = step(r, {
    type: 'pursuit', topic: 'roam', kind: 'stretch', sky: 'sun',
    motif: 'pond', night: false, needs: [75, 25, 50, 55], began: null
  }, at)
  return step(a, {
    type: 'pursuit', topic: 'roam', kind: 'watch', sky: 'sun',
    motif: 'pond', night: false, needs: [75, 25, 50, 55], began: at, fish, bank
  }, at + 15000)
}

function sketchCourtyard(r, at, motif = 'pond') {
  const sky = ['rain', 'mist', 'snow'].includes(motif) ? motif : 'sun'
  const a = step(r, {
    type: 'pursuit', topic: 'paint', kind: sky === 'sun' ? 'watch' : 'window', sky,
    motif, night: false, needs: [75, 25, 50, 55], began: null
  }, at)
  return step(a, {
    type: 'pursuit', topic: 'paint', kind: 'work', sky,
    motif, night: false, needs: [75, 25, 50, 55], began: at
  }, at + 14000)
}

test('deriveKeepsakes returns empty for fresh archive and unlocks each keepsake from real history', () => {
  assert.deepEqual(deriveKeepsakes(), [])
  assert.deepEqual(deriveKeepsakes(blank()), [])

  // Only 1 garden visit (sprout) and 1 sketch should not unlock petal or scroll yet.
  let r = tendGarden(blank(), t0)
  r = sketchCourtyard(r, t0 + 3600000, 'pond')
  assert.deepEqual(deriveKeepsakes(r), [])

  // Second garden visit reaches bud + practice adds verse quote -> unlocks petal and bookmark.
  r = tendGarden(r, t0 + day)
  const verseFrom = r.now
  r = step(r, { type: 'practice', kind: 'verse', from: verseFrom }, verseFrom + 12000)
  const midKeepsakes = deriveKeepsakes(r)
  assert.deepEqual(midKeepsakes.map(k => k.id), ['petal', 'bookmark'])
  const petal = midKeepsakes.find(k => k.id === 'petal')
  assert.equal(petal.name, '压干山茶瓣')
  assert.equal(petal.spot, '茶案一角')
  assert.equal(petal.dateText, '2026年5月6日')
  assert.ok(petal.summary.includes(reading(r.leisure.days.at(-1))))

  // Reading a page updates bookmark with book page; sighting a koi unlocks pebble; 2nd sketch unlocks scroll.
  r = step(r, { type: 'read', page: 0, sky: 'sun' }, t0 + 2 * day)
  r = step(r, { type: 'next', page: 0, sky: 'sun' }, t0 + 2 * day + 20000)
  r = spotFish(r, t0 + 3 * day, 'orange', 'east')
  r = sketchCourtyard(r, t0 + 4 * day, 'mist')

  const all = deriveKeepsakes(r)
  assert.equal(all.length, 4)
  assert.deepEqual(all.map(k => k.id), ['petal', 'pebble', 'bookmark', 'scroll'])

  const pebble = all.find(k => k.id === 'pebble')
  assert.equal(pebble.spot, '窗台')
  assert.match(pebble.summary, /橘白相间锦鲤/)
  assert.equal(pebble.dateText, '2026年5月8日')

  const bookmark = all.find(k => k.id === 'bookmark')
  assert.equal(bookmark.spot, '书案边')
  assert.match(bookmark.summary, /第 2 页/)
  assert.ok(bookmark.detail.includes(reading(r.leisure.days.at(-1))))

  const scroll = all.find(k => k.id === 'scroll')
  assert.equal(scroll.spot, '书案角')
  assert.match(scroll.summary, /烟岚/)
  assert.match(scroll.detail, /2 幅/)

  for (const item of all) {
    assert.ok(item.id && item.name && item.spot && item.summary && item.detail && item.dateText)
  }

  // Optional letters / inkpad notes unlock the 5th keepsake ('inknote').
  const withLetters = deriveKeepsakes({
    ...r,
    letters: {
      entries: [{ userText: '窗外雨声正好', replyText: '刚沏了一壶茶。', source: 'ink', createdAt: t0 + 5 * day }]
    }
  })
  assert.equal(withLetters.length, 5)
  const inknote = withLetters.find(k => k.id === 'inknote')
  assert.ok(inknote)
  assert.equal(inknote.name, '宣纸镇纸')
  assert.equal(inknote.spot, '书案左角')
  assert.equal(inknote.dateText, '2026年5月10日')
  assert.match(inknote.summary, /宣纸留墨/)
})

test('createKeepsakeLayer creates 5 tagged meshes hidden by default and syncs visibility cleanly', () => {
  const scene = new T.Scene()
  const layer = createKeepsakeLayer(scene)

  assert.ok(scene.children.includes(layer.group))
  assert.equal(layer.targets.length, 5)
  assert.deepEqual(layer.targets.map(t => t.userData.keepsake).sort(), ['bookmark', 'inknote', 'pebble', 'petal', 'scroll'])

  for (const target of layer.targets) {
    assert.equal(target.visible, false)
    target.traverse(child => {
      assert.equal(child.userData.keepsake, target.userData.keepsake)
    })
  }

  layer.sync([{ id: 'petal' }, { id: 'scroll' }, { id: 'inknote' }])
  assert.equal(layer.targets.find(t => t.userData.keepsake === 'petal').visible, true)
  assert.equal(layer.targets.find(t => t.userData.keepsake === 'pebble').visible, false)
  assert.equal(layer.targets.find(t => t.userData.keepsake === 'bookmark').visible, false)
  assert.equal(layer.targets.find(t => t.userData.keepsake === 'scroll').visible, true)
  assert.equal(layer.targets.find(t => t.userData.keepsake === 'inknote').visible, true)

  // Verify raycaster picking resolves userData.keepsake on visible targets.
  const pebbleTarget = layer.targets.find(t => t.userData.keepsake === 'pebble')
  layer.sync(['pebble'])
  pebbleTarget.updateMatrixWorld(true)
  const raycaster = new T.Raycaster(
    new T.Vector3(pebbleTarget.position.x, pebbleTarget.position.y + 0.5, pebbleTarget.position.z),
    new T.Vector3(0, -1, 0)
  )
  const hits = raycaster.intersectObjects(layer.targets, true)
  assert.ok(hits.length > 0)
  assert.equal(hits[0].object.userData.keepsake, 'pebble')

  layer.sync([])
  assert.ok(layer.targets.every(t => t.visible === false))
})

test('keepsakes.js complies with build.test.js static constraints', async () => {
  const src = await readFile(new URL('../lib/room/keepsakes.js', import.meta.url), 'utf8')
  assert.ok(!FORBIDDEN.test(src), 'keepsakes.js contains forbidden browser/network API')
})
