import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLetterMemory, tokenizeText } from '../lib/memory.js'

async function tempHome(t) {
  const home = await mkdtemp(join(tmpdir(), 'whale-memory-test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  return home
}

test('tokenizeText produces deduplicated 2-grams, Hanzi unigrams, and ASCII words capped at 256', () => {
  const tokens = tokenizeText('江南水院，江南水院，喝tea tea！')
  const list = tokens.split(' ')
  assert.ok(list.includes('江南'))
  assert.ok(list.includes('南水'))
  assert.ok(list.includes('水院'))
  assert.ok(list.includes('喝'))
  assert.ok(list.includes('tea'))
  assert.equal(list.length, new Set(list).size)

  const huge = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ')
  assert.equal(tokenizeText(huge).split(' ').length, 256)
})

test('createLetterMemory records, recalls via FTS5 with time decay, and caps at 120 entries', async t => {
  const home = await tempHome(t)
  let now = Date.UTC(2025, 3, 1, 4, 0, 0) // 2025-04-01 12:00 CST
  const mem = createLetterMemory({ home, clock: () => now })
  try {
    // Write an old entry about 桂花茶 and a newer one 30 days later with identical match density
    mem.record({
      userText: '今天泡了一杯桂花茶，院子很静。',
      replyText: '风吹过檐角，刚好适合喝一杯。',
      weather: 'sun',
      term: '春分',
    })
    now += 30 * 86400000
    mem.record({
      userText: '今天泡了一杯桂花茶，听着雨声。',
      replyText: '细雨落下的时候，刚好适合喝一杯。',
      weather: 'rain',
      term: '立夏',
    })
    mem.record({
      userText: '池塘里游过来一条红帽锦鲤。',
      replyText: '它大概也喜欢今日的天光。',
      weather: 'sun',
      term: '立夏',
    })

    assert.equal(existsSync(join(home, 'letters.sqlite')), true)
    assert.equal(existsSync(join(home, 'xiaoyu.sqlite')), false)

    // Punctuation-safe 2-gram query + time decay puts newer match first
    const res = mem.recall('桂花茶？*()', { limit: 3 })
    assert.equal(res.matches.length, 2)
    assert.equal(res.matches[0].term, '立夏')
    assert.equal(res.matches[1].term, '春分')
    assert.ok(res.matches[0].score > res.matches[1].score)

    // Single character recall fallback works
    const single = mem.recall('鲤')
    assert.equal(single.matches.length, 1)
    assert.match(single.matches[0].userText, /锦鲤/)

    // Fill past 120 entries and verify cap + FTS5 cleanup
    for (let i = 0; i < 125; i++) {
      now += 1000
      mem.record({ userText: `第${i}封来信`, replyText: `第${i}封回信`, source: 'local' })
    }
    const latest = mem.recent(120)
    assert.equal(latest.entries.length, 120)
    assert.equal(mem.recall('桂花茶').matches.length, 0)
  } finally {
    mem.close()
  }
})

test('createLetterMemory enforces UTC+8 day boundary for reflection, deduplicates, and caps at 24', async t => {
  const home = await tempHome(t)
  // 2025-12-21 23:30:00 CST = 2025-12-21 15:30:00 UTC
  let now = Date.UTC(2025, 11, 21, 15, 30, 0)
  const mem = createLetterMemory({ home, clock: () => now })
  try {
    assert.equal(mem.shouldReflect(), false)
    const e1 = mem.record({ userText: '冬至吃汤圆了吗', replyText: '煮了一小碗，暖暖的。', term: '冬至' })
    assert.equal(mem.shouldReflect(), false)
    const e2 = mem.record({ userText: '窗外腊梅开了', replyText: '风里已有淡淡香气。', term: '冬至' })
    assert.equal(mem.shouldReflect(), true)

    const longSummary = '喜欢在冬至夜里煮汤圆看腊梅，说话总是轻声细语且从不急躁。'.repeat(2)
    const r1 = mem.saveReflection(longSummary, [e1.id, e2.id])
    assert.ok([...r1.summary].length <= 48)
    assert.equal(mem.shouldReflect(), false)

    // Duplicate summary merges instead of creating a second row
    mem.saveReflection(r1.summary, [e1.id])
    assert.equal(mem.recent().reflections.length, 1)

    // Same CST day with 2 new letters still does not trigger reflection
    now += 20 * 60000 // 23:50 CST same day
    mem.record({ userText: '夜深了', replyText: '早些歇息。' })
    mem.record({ userText: '晚安', replyText: '好梦。' })
    assert.equal(mem.shouldReflect(), false)

    // Cross Beijing midnight -> 00:05 CST next day -> now shouldReflect() is true
    now += 15 * 60000 // 2025-12-22 00:05 CST
    assert.equal(mem.shouldReflect(), true)

    // Cap at 24 reflections
    for (let i = 0; i < 30; i++) {
      now += 1000
      mem.saveReflection(`第${i}条长期印象`, [])
    }
    assert.equal(mem.recent().reflections.length, 24)

    mem.clear()
    const empty = mem.recent()
    assert.equal(empty.entries.length, 0)
    assert.equal(empty.reflections.length, 0)
  } finally {
    mem.close()
  }

  const ro = new DatabaseSync(join(home, 'letters.sqlite'), { readOnly: true })
  try {
    const indexes = ro
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('idx_correspondence_time', 'idx_reflections_time')")
      .all()
      .map(r => r.name)
      .sort()
    assert.deepEqual(indexes, ['idx_correspondence_time', 'idx_reflections_time'])
  } finally {
    ro.close()
  }
})

test('createLetterMemory exportBackup and importBackup support chunked idempotent merge, FTS5 indexing, and strict validation', async t => {
  const homeA = await tempHome(t)
  const homeB = await tempHome(t)
  let now = Date.UTC(2025, 10, 5, 4, 0, 0)
  const memA = createLetterMemory({ home: homeA, clock: () => now })
  const memB = createLetterMemory({ home: homeB, clock: () => now })

  try {
    memA.record({ userText: '秋分桂花落了一地。', replyText: '风里都是甜意。', weather: 'sun', term: '秋分' })
    now += 60000
    memA.record({ userText: '寒露泡了青柑茶。', replyText: '茶汤暖手。', weather: 'cloud', term: '寒露' })
    memA.saveReflection('偏爱秋日桂花与青柑茶。', [])

    const backup = memA.exportBackup()
    assert.equal(backup.schema, 1)
    assert.equal(backup.entries.length, 2)
    assert.equal(backup.reflections.length, 1)
    assert.equal(JSON.stringify(backup).includes(homeA), false)

    // Chunked import into B
    const chunk1 = { schema: 1, entries: [backup.entries[0]], reflections: [] }
    const chunk2 = { schema: 1, entries: [backup.entries[1]], reflections: backup.reflections }
    assert.deepEqual(memB.importBackup(chunk1), { importedEntries: 1, importedReflections: 0, skipped: 0 })
    assert.deepEqual(memB.importBackup(chunk2), { importedEntries: 1, importedReflections: 1, skipped: 0 })

    // Idempotent re-import skips duplicates
    assert.deepEqual(memB.importBackup(backup), { importedEntries: 0, importedReflections: 0, skipped: 3 })

    // FTS5 recall finds imported entries
    const recalled = memB.recall('桂花')
    assert.equal(recalled.matches.length, 1)
    assert.match(recalled.matches[0].userText, /桂花/)

    // Invalid backup payloads throw INVALID_BACKUP
    for (const bad of [
      null,
      [],
      { schema: 2, entries: [], reflections: [] },
      { schema: 1, extra: true },
      { schema: 1, entries: [{ createdAt: -1, userText: 'a', replyText: 'b' }] },
      { schema: 1, reflections: [{ createdAt: 1, summary: '' }] },
      { schema: 1, entries: Array.from({ length: 121 }, (_, i) => ({ createdAt: i, userText: 'a', replyText: 'b' })) },
    ]) {
      assert.throws(() => memB.importBackup(bad), err => err.code === 'INVALID_BACKUP')
    }
  } finally {
    memA.close()
    memB.close()
  }
})
