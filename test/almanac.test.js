import test from 'node:test'
import assert from 'node:assert/strict'
import { formatTermBadge, solarTerm } from '../lib/room/almanac.js'

const cst = (year, month, day, hour = 12, minute = 0) =>
  Date.UTC(year, month - 1, day, hour - 8, minute, 0)

test('solarTerm calculates accurate 2025 Winter Solstice pentads in Beijing Time (UTC+8)', () => {
  // 2025 Winter Solstice instant is 2025-12-21 23:02:48 CST
  const before = solarTerm(cst(2025, 12, 21, 22, 0))
  assert.equal(before.term, '大雪')
  assert.equal(before.houIndex, 2)
  assert.equal(before.houLabel, '三候')

  const firstDay = solarTerm(cst(2025, 12, 21, 23, 30))
  assert.equal(firstDay.term, '冬至')
  assert.equal(firstDay.houIndex, 0)
  assert.equal(firstDay.houLabel, '初候')
  assert.equal(firstDay.pentad, '蚯蚓结')
  assert.equal(firstDay.season, 'winter')
  assert.equal(firstDay.note, '冬至初候 · 蚯蚓结')
  assert.equal(formatTermBadge(firstDay), '冬至 · 初候')

  const secondHou = solarTerm(cst(2025, 12, 26, 12, 0))
  assert.equal(secondHou.term, '冬至')
  assert.equal(secondHou.houIndex, 1)
  assert.equal(secondHou.houLabel, '二候')
  assert.equal(secondHou.pentad, '麋角解')

  const thirdHou = solarTerm(cst(2025, 12, 31, 12, 0))
  assert.equal(thirdHou.term, '冬至')
  assert.equal(thirdHou.houIndex, 2)
  assert.equal(thirdHou.houLabel, '三候')
  assert.equal(thirdHou.pentad, '水泉动')
})

test('solarTerm covers all 24 solar terms, four seasons, and bounded warmth across a full year', () => {
  const seenTerms = new Set()
  const start = cst(2025, 1, 1, 12, 0)
  for (let d = 0; d < 366; d++) {
    const info = solarTerm(start + d * 86400000)
    seenTerms.add(info.term)
    assert.ok(info.termIndex >= 0 && info.termIndex <= 23)
    assert.ok([0, 1, 2].includes(info.houIndex))
    assert.ok(['初候', '二候', '三候'].includes(info.houLabel))
    assert.ok(['spring', 'summer', 'autumn', 'winter'].includes(info.season))
    assert.ok(info.warmth >= -1 && info.warmth <= 1)
    assert.ok(typeof info.bloomHint === 'string' && info.bloomHint.length > 0)
    assert.match(info.paletteTint, /^#[0-9a-f]{6}$/i)
    assert.equal(info.note, `${info.term}${info.houLabel} · ${info.pentad}`)
  }
  assert.equal(seenTerms.size, 24)

  const spring = solarTerm(cst(2025, 3, 21, 12, 0))
  assert.equal(spring.term, '春分')
  assert.equal(spring.season, 'spring')

  const summer = solarTerm(cst(2025, 6, 22, 12, 0))
  assert.equal(summer.term, '夏至')
  assert.equal(summer.season, 'summer')
  assert.ok(summer.warmth > 0.8)

  const autumn = solarTerm(cst(2025, 9, 23, 12, 0))
  assert.equal(autumn.term, '秋分')
  assert.equal(autumn.season, 'autumn')

  const winter = solarTerm(cst(2025, 1, 20, 12, 0))
  assert.equal(winter.season, 'winter')
  assert.ok(winter.warmth < -0.8)
})

test('solarTerm and formatTermBadge handle omitted or non-finite inputs safely', () => {
  const current = solarTerm()
  assert.equal(typeof current.term, 'string')
  assert.equal(formatTermBadge(null), `${current.term} · ${current.houLabel}`)
  const fallback = solarTerm(Number.NaN)
  assert.equal(typeof fallback.note, 'string')
})
