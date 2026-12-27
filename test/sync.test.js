import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createArchive } from '../lib/archive.js'
import { createLetterMemory } from '../lib/memory.js'
import { validLife } from '../lib/room/life.js'
import { validInterests } from '../lib/room/interests.js'
import { validNotebook } from '../lib/room/notebook.js'
import { validCharacter } from '../lib/room/character.js'
import { validLeisure } from '../lib/room/leisure.js'
import {
  chunkSyncBundle,
  exportSyncBundle,
  mergeRoomSnapshots,
  mergeSyncBundle,
  syncWithDirectory,
} from '../lib/sync.js'

async function tempDir(t, prefix = 'whale-sync-test-') {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('mergeRoomSnapshots is commutative, idempotent, and satisfies all room validators', async t => {
  const homeA = await tempDir(t)
  const homeB = await tempDir(t)
  let nowA = Date.UTC(2025, 4, 2, 6, 0, 0) // 2025-05-02 14:00 CST (newer)
  let nowB = Date.UTC(2025, 4, 1, 2, 0, 0) // 2025-05-01 10:00 CST
  const archA = createArchive({ home: homeA, clock: () => nowA })
  const archB = createArchive({ home: homeB, clock: () => nowB })

  try {
    archA.update({ type: 'read', base: 0, page: 0, sky: 'sun' })
    archA.update({ type: 'next', base: 1, page: 0, sky: 'sun' })
    archA.update({
      type: 'pursuit',
      base: 2,
      topic: 'paint',
      motif: 'pond',
      began: null,
      kind: 'watch',
      sky: 'sun',
      night: false,
      needs: [70, 60, 50, 50],
    })
    nowA += 4000
    archA.update({
      type: 'pursuit',
      base: 3,
      topic: 'paint',
      motif: 'pond',
      began: nowA - 4000,
      kind: 'work',
      sky: 'sun',
      night: false,
      needs: [70, 60, 50, 50],
    })
    nowA += 30000
    archA.update({
      type: 'pursuit',
      base: 4,
      topic: 'roam',
      motif: 'pond',
      began: null,
      kind: 'stretch',
      sky: 'sun',
      night: false,
      needs: [70, 60, 50, 50],
    })
    nowA += 4000
    archA.update({
      type: 'pursuit',
      base: 5,
      topic: 'roam',
      motif: 'pond',
      began: nowA - 4000,
      kind: 'watch',
      sky: 'sun',
      night: false,
      needs: [70, 60, 50, 50],
      fish: 'redcap',
      bank: 'west',
    })

    archB.update({ type: 'read', base: 0, page: 0, sky: 'rain' })
    archB.update({ type: 'share', base: 1, kind: 'tea', sky: 'rain', from: 0 })
    archB.update({
      type: 'pursuit',
      base: 2,
      topic: 'garden',
      motif: 'pond',
      began: null,
      kind: 'inspect',
      sky: 'sun',
      night: false,
      needs: [65, 65, 60, 60],
    })
    nowB += 5000
    archB.update({
      type: 'pursuit',
      base: 3,
      topic: 'garden',
      motif: 'pond',
      began: nowB - 5000,
      kind: 'water',
      sky: 'sun',
      night: false,
      needs: [65, 65, 60, 60],
    })

    const snapA = archA.snapshot()
    const snapB = archB.snapshot()

    const ab = mergeRoomSnapshots(snapA, snapB)
    const ba = mergeRoomSnapshots(snapB, snapA)
    assert.deepEqual(ab, ba)

    const aa = mergeRoomSnapshots(ab, ab)
    assert.deepEqual(aa, ab)

    assert.equal(validLife(ab.state), true)
    assert.equal(validInterests(ab.mind), true)
    assert.equal(validNotebook(ab.notebook), true)
    assert.equal(validCharacter(ab.character), true)
    assert.equal(validLeisure(ab.leisure), true)
    assert.equal(ab.state.book.page, 1)
    assert.equal(ab.mind.journal.length, 3)
    assert.equal(ab.notebook.cards.length, 1)
    assert.equal(ab.notebook.sightings.length, 1)

    // mergeSnapshot writes once and becomes a no-op on repeat
    const firstMerge = archB.mergeSnapshot(ab)
    assert.equal(firstMerge.changed, true)
    const repeatMerge = archB.mergeSnapshot(ab)
    assert.equal(repeatMerge.changed, false)
  } finally {
    archA.close()
    archB.close()
  }
})

test('exportSyncBundle, mergeSyncBundle, chunkSyncBundle, and syncWithDirectory converge two devices safely', async t => {
  const homeA = await tempDir(t)
  const homeB = await tempDir(t)
  const syncDir = await tempDir(t, 'whale-sync-dir-')
  let now = Date.UTC(2025, 6, 10, 4, 0, 0)
  const archA = createArchive({ home: homeA, clock: () => now })
  const memA = createLetterMemory({ home: homeA, clock: () => now })
  const archB = createArchive({ home: homeB, clock: () => now })
  const memB = createLetterMemory({ home: homeB, clock: () => now })

  try {
    archA.update({ type: 'read', base: 0, page: 0, sky: 'sun' })
    memA.record({ userText: '夏至荷花开了几朵？', replyText: '池心已经绽了两朵粉荷。', weather: 'sun', term: '夏至' })
    memA.saveReflection('夏至常在池畔看荷花。', [])

    now += 86400000
    archB.update({ type: 'read', base: 0, page: 0, sky: 'rain' })
    archB.update({ type: 'next', base: 1, page: 0, sky: 'rain' })
    memB.record({ userText: '今日听雨了吗？', replyText: '檐下滴水声声不断。', weather: 'rain', term: '小暑' })

    // Tampered checksum rejected
    const bundleA = exportSyncBundle({ archive: archA, memory: memA, clock: () => now, deviceId: 'dev-a' })
    assert.equal(JSON.stringify(bundleA).includes(homeA), false)
    const tampered = { ...bundleA, deviceId: 'evil-device' }
    assert.throws(() => mergeSyncBundle({ archive: archB, memory: memB, bundle: tampered }), err => err.code === 'INVALID_SYNC')

    // Chunked sync converges B
    const chunks = chunkSyncBundle(bundleA, 2800)
    assert.ok(chunks.length >= 2)
    for (const chunk of chunks) {
      assert.ok(Buffer.byteLength(JSON.stringify(chunk), 'utf8') <= 2800)
      mergeSyncBundle({ archive: archB, memory: memB, bundle: chunk })
    }
    assert.equal(memB.recent(10).entries.length, 2)

    // Directory two-way sync converges A and B identically
    assert.throws(() => syncWithDirectory('../relative', { archive: archA, memory: memA }), err => err.code === 'INVALID_SYNC_DIR')
    syncWithDirectory(syncDir, { archive: archA, memory: memA, clock: () => now, deviceId: 'a' })
    assert.equal(existsSync(join(syncDir, 'whale-sync.json')), true)
    const syncB = syncWithDirectory(syncDir, { archive: archB, memory: memB, clock: () => now, deviceId: 'b' })
    assert.equal(syncB.ok, true)
    const syncA2 = syncWithDirectory(syncDir, { archive: archA, memory: memA, clock: () => now, deviceId: 'a' })
    assert.equal(syncA2.roomChanged, true)
    assert.equal(syncA2.importedEntries, 1)
    assert.equal(archA.snapshot().state.book.page, 1)
    assert.equal(memA.recent(10).entries.length, 2)

    // Corrupt file fails safely
    await writeFile(join(syncDir, 'whale-sync.json'), JSON.stringify({ schema: 99 }), 'utf8')
    assert.throws(() => syncWithDirectory(syncDir, { archive: archA, memory: memA }), err => err.code === 'INVALID_SYNC')
    assert.equal(JSON.parse(await readFile(join(syncDir, 'whale-sync.json'), 'utf8')).schema, 99)
  } finally {
    archA.close()
    memA.close()
    archB.close()
    memB.close()
  }
})

test('chunkSyncBundle splits oversized bundle.room (>4000B) cleanly and merges back with zero data loss', async t => {
  const homeSrc = await tempDir(t)
  const homeDst = await tempDir(t)
  let now = Date.UTC(2025, 3, 1, 2, 0, 0)
  const archSrc = createArchive({ home: homeSrc, clock: () => now })
  const memSrc = createLetterMemory({ home: homeSrc, clock: () => now })
  const archDst = createArchive({ home: homeDst, clock: () => now })
  const memDst = createLetterMemory({ home: homeDst, clock: () => now })

  try {
    const paintMotifs = ['pond', 'rain', 'mist', 'sunrise', 'sunset', 'lamp', 'snow', 'pond']
    const nextEdit = () => archSrc.snapshot().state.edit
    const nextVer = () => archSrc.snapshot().state.version

    for (let i = 0; i < 24; i++) {
      now += 2 * 86400000
      archSrc.update({ type: 'share', base: nextEdit(), kind: i % 2 ? 'tea' : 'window', sky: i % 3 ? 'sun' : 'rain', from: null })

      const motif = paintMotifs[i % paintMotifs.length]
      const beganPaint = now
      archSrc.update({
        type: 'pursuit',
        base: nextVer(),
        topic: 'paint',
        motif,
        began: null,
        kind: 'watch',
        sky: 'sun',
        night: false,
        needs: [70, 65, 60, 55],
      })
      now += 5000
      archSrc.update({
        type: 'pursuit',
        base: nextVer(),
        topic: 'paint',
        motif,
        began: beganPaint,
        kind: 'work',
        sky: 'sun',
        night: false,
        needs: [70, 65, 60, 55],
      })

      now += 30000
      const beganGarden = now
      archSrc.update({
        type: 'pursuit',
        base: nextVer(),
        topic: 'garden',
        motif: 'pond',
        began: null,
        kind: 'inspect',
        sky: 'sun',
        night: false,
        needs: [65, 65, 60, 60],
      })
      now += 5000
      archSrc.update({
        type: 'pursuit',
        base: nextVer(),
        topic: 'garden',
        motif: 'pond',
        began: beganGarden,
        kind: 'water',
        sky: 'sun',
        night: false,
        needs: [65, 65, 60, 60],
      })
      const gardenAt = now
      now += 9000
      archSrc.update({ type: 'practice', base: nextVer(), kind: 'verse', from: gardenAt })

      if (i < 12) {
        now += 30000
        const beganRoam = now
        archSrc.update({
          type: 'pursuit',
          base: nextVer(),
          topic: 'roam',
          motif: 'pond',
          began: null,
          kind: 'stretch',
          sky: 'sun',
          night: false,
          needs: [70, 60, 50, 50],
        })
        now += 5000
        archSrc.update({
          type: 'pursuit',
          base: nextVer(),
          topic: 'roam',
          motif: 'pond',
          began: beganRoam,
          kind: 'watch',
          sky: 'sun',
          night: false,
          needs: [70, 60, 50, 50],
          fish: i % 2 ? 'redcap' : 'orange',
          bank: 'west',
        })
      }
    }

    const bundle = exportSyncBundle({ archive: archSrc, memory: memSrc, clock: () => now, deviceId: 'heavy' })
    const roomBytes = Buffer.byteLength(JSON.stringify({ schema: 1, kind: 'whale-sync', room: bundle.room }), 'utf8')
    assert.ok(roomBytes > 4000, `expected >4000 bytes, got ${roomBytes}`)

    const chunks = chunkSyncBundle(bundle, 2000)
    const roomChunks = chunks.filter(c => c.room)
    assert.ok(roomChunks.length >= 2)
    for (const chunk of chunks) {
      assert.ok(Buffer.byteLength(JSON.stringify(chunk), 'utf8') <= 2000)
      mergeSyncBundle({ archive: archDst, memory: memDst, bundle: chunk })
    }

    const srcSnap = archSrc.snapshot()
    const dstSnap = archDst.snapshot()
    assert.deepEqual(dstSnap.state.days, srcSnap.state.days)
    assert.deepEqual(dstSnap.mind.journal, srcSnap.mind.journal)
    assert.deepEqual(dstSnap.notebook.sightings, srcSnap.notebook.sightings)
    assert.deepEqual(dstSnap.notebook.cards, srcSnap.notebook.cards)
    assert.deepEqual(dstSnap.leisure.days, srcSnap.leisure.days)
  } finally {
    archSrc.close()
    memSrc.close()
    archDst.close()
    memDst.close()
  }
})
