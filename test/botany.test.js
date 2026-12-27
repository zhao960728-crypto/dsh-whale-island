import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from '../lib/room/three.js'
import { generateCamelliaTree, createCamelliaGrowthLayer } from '../lib/room/botany.js'

const FORBIDDEN = /\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|EventSource|postMessage)\b|document\.cookie/

test('generateCamelliaTree is deterministic, bounded, and grows monotonically with stage', () => {
  for (const s of [0, 1]) {
    const empty = generateCamelliaTree(s, 101)
    assert.deepEqual(empty.branches, [])
    assert.deepEqual(empty.leaves, [])
    assert.deepEqual(empty.buds, [])
    assert.deepEqual(empty.blooms, [])
  }

  const a = generateCamelliaTree(4, 202)
  const b = generateCamelliaTree(4, 202)
  assert.deepEqual(a, b)

  let prev = generateCamelliaTree(2, 101)
  assert.ok(prev.branches.length > 0)
  assert.ok(prev.leaves.length > 0)
  assert.ok(prev.buds.length > 0)
  assert.equal(prev.blooms.length, 0)

  for (let stage = 3; stage <= 8; stage++) {
    const cur = generateCamelliaTree(stage, 101)
    assert.ok(cur.branches.length >= prev.branches.length)
    assert.ok(cur.leaves.length >= prev.leaves.length)
    assert.ok(cur.buds.length >= prev.buds.length)
    assert.ok(cur.blooms.length >= prev.blooms.length)
    if (stage === 3) assert.ok(cur.blooms.length > 0)

    for (const br of cur.branches) {
      for (const pt of [br.from, br.to]) {
        assert.ok(pt[1] >= 0.35 && pt[1] <= 0.9, `branch y out of bounds: ${pt[1]}`)
        assert.ok(Math.hypot(pt[0] - 0.015, pt[2] - 0.005) <= 0.35)
      }
    }
    prev = cur
  }

  // Stage above 8 caps cleanly at 8
  assert.deepEqual(generateCamelliaTree(15, 101), generateCamelliaTree(8, 101))
})

test('createCamelliaGrowthLayer syncs stages, sways smoothly, and disposes cleanly', () => {
  const scene = new T.Scene()
  const layer = createCamelliaGrowthLayer(scene)

  assert.ok(scene.children.includes(layer.group))
  assert.equal(layer.group.userData.dynamic, true)
  assert.equal(layer.group.visible, false)

  layer.sync(1, 101)
  assert.equal(layer.group.visible, false)

  layer.sync(2, 101)
  assert.equal(layer.group.visible, true)
  assert.equal(layer.stage, 2)
  const canopy = layer.group.children[0]
  const countAt2 = canopy.children.length
  assert.ok(countAt2 > 0)

  // Calling sync with identical (stage, seed) should not rebuild children
  const firstChildRef = canopy.children[0]
  layer.sync(2, 101)
  assert.equal(canopy.children[0], firstChildRef)

  layer.sync(6, 101)
  assert.equal(layer.stage, 6)
  assert.ok(canopy.children.length > countAt2)

  layer.sync(8, 101)
  assert.equal(layer.stage, 8)
  assert.ok(canopy.children.length > 0 && canopy.children.length <= 12)
  assert.ok(canopy.children.every(child => child.isInstancedMesh))

  layer.update(1.5, 18)
  assert.ok(Number.isFinite(canopy.rotation.z) && Math.abs(canopy.rotation.z) > 0)
  assert.ok(Math.abs(canopy.rotation.z) < 0.1)

  layer.sync(0, 101)
  assert.equal(layer.group.visible, false)

  layer.dispose()
  assert.ok(!scene.children.includes(layer.group))
})

test('botany.js complies with build.test.js static constraints', async () => {
  const src = await readFile(new URL('../lib/room/botany.js', import.meta.url), 'utf8')
  assert.ok(!FORBIDDEN.test(src), 'botany.js contains forbidden browser/network API')
})
