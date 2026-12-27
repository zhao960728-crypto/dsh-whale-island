import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  expandGrammar,
  createWeave,
  pickVariant,
  localReply,
  seasonalWhisper,
  reunionLine,
  inkReply
} from '../lib/room/phrasing.js'
import {
  reading,
  seasonalAside,
  replyFallback,
  reunionLine as voiceReunionLine,
  inkReply as voiceInkReply
} from '../lib/room/voice.js'
import { emptyLife } from '../lib/room/life.js'
import { emptyInterests, profile } from '../lib/room/interests.js'
import { emptyCharacter } from '../lib/room/character.js'
import { emptyLeisure } from '../lib/room/leisure.js'
import { emptyNotebook } from '../lib/room/notebook.js'
import { roomSky } from '../lib/room/climate.js'

const FORBIDDEN = /\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|EventSource|postMessage)\b|document\.cookie/

test('expandGrammar is deterministic, supports nested rules, and guards against cycles', () => {
  const rules = {
    origin: ['#weather#的院子里，#action#。'],
    weather: ['晴朗', '微雨', '起雾'],
    action: ['#place#很静', '茶还温着'],
    place: ['窗边', '月洞门']
  }
  const first = expandGrammar(rules, 'origin', 42)
  const second = expandGrammar(rules, 'origin', 42)
  assert.equal(first, second)
  assert.ok(first.length > 0)
  assert.doesNotMatch(first, /#/)

  const seen = new Set()
  for (let s = 1; s <= 25; s++) seen.add(expandGrammar(rules, 'origin', s))
  assert.ok(seen.size >= 3)

  const cyclic = {
    origin: ['前句，#loopA#'],
    loopA: ['#loopB#'],
    loopB: ['#loopA#']
  }
  const guarded = expandGrammar(cyclic, 'origin', 7)
  assert.equal(typeof guarded, 'string')
  assert.doesNotMatch(guarded, /#/)
  assert.ok(guarded.startsWith('前句，'))

  assert.equal(expandGrammar(null, 'origin', 1), '')
})

test('pickVariant and createWeave avoid short-term repetition cleanly', () => {
  const pool = ['甲', '乙', '丙', '丁']
  assert.equal(pickVariant(pool, 9, []), pickVariant(pool, 9, []))
  assert.equal(pickVariant(pool, 9, ['甲', '乙', '丁']), '丙')
  assert.notEqual(pickVariant(['甲', '乙'], 9, ['甲', '乙']), '乙')
  assert.equal(pickVariant([], 1), '')

  const shuffleWeave = createWeave(pool, { mode: 'shuffle', seed: 11 })
  const round1 = [shuffleWeave.next(), shuffleWeave.next(), shuffleWeave.next(), shuffleWeave.next()]
  assert.equal(new Set(round1).size, 4)
  const nextCycleFirst = shuffleWeave.next()
  assert.notEqual(nextCycleFirst, round1.at(-1))

  const cycleWeave = createWeave(['一', '二', '三'], 'cycle')
  assert.deepEqual(
    [cycleWeave.next(), cycleWeave.next(), cycleWeave.next(), cycleWeave.next()],
    ['一', '二', '三', '一']
  )

  const stopWeave = createWeave(['启', '承', '合'], 'stopping')
  assert.deepEqual(
    [stopWeave.next(), stopWeave.next(), stopWeave.next(), stopWeave.next()],
    ['启', '承', '合', '合']
  )
  stopWeave.reset()
  assert.equal(stopWeave.remaining(), 3)
  assert.equal(stopWeave.next(), '启')
})

test('localReply responds to keywords, weather, and solar terms without templates', () => {
  const cases = [
    ['今天外面下雨了吗', 'rain', /雨|窗|檐|瓦/],
    ['陪我喝杯茶吧', 'sun', /茶|温|香|盏/],
    ['窗边的山茶怎么样了', 'cloud', /山茶|叶|枝/],
    ['池子里的锦鲤游过来了', 'sun', /锦鲤|池|桥|水/],
    ['想看看你今天画的写生', 'mist', /画|写生|宣纸|空白/],
    ['《檐下》读到第几页了', 'sun', /檐下|书签|翻|读/],
    ['刚才活动了一下，学了段舞', 'sun', /懒腰|手腕|步|轻快|半拍|落手/],
    ['今天好累啊，想休息一下', 'rain', /歇|榻|休息|搁|缓|喘口气/],
    ['夜深了，早点睡，晚安', 'sun', /晚安|好梦|灯|歇/],
    ['今天正好交节气呢', 'sun', /立夏|节气|草木|光色|萍始生/]
  ]
  for (const [message, weather, pattern] of cases) {
    const reply = localReply({
      message,
      weather,
      season: 'summer',
      term: '立夏',
      pentad: '萍始生',
      motif: 'pond',
      pose: 'tea',
      seed: 101
    })
    assert.ok(reply.length >= 10 && reply.length <= 90, `unexpected length for ${message}: ${reply}`)
    assert.match(reply, pattern, `reply for "${message}" was: ${reply}`)
    assert.equal(
      reply,
      localReply({
        message,
        weather,
        season: 'summer',
        term: '立夏',
        pentad: '萍始生',
        motif: 'pond',
        pose: 'tea',
        seed: 101
      })
    )
  }

  const variants = new Set(
    [1, 2, 3, 4, 5].map(seed => localReply({ message: '陪我喝杯茶', weather: 'rain', term: '谷雨', seed }))
  )
  assert.ok(variants.size >= 2)
})

test('seasonalWhisper adapts to solar terms, pentads, weather, and avoid list', () => {
  const springMist = seasonalWhisper({ term: '清明', pentad: '桐始华', weather: 'mist', seed: 3 })
  const winterSnow = seasonalWhisper({ term: '大雪', pentad: '鹖鴠不鸣', weather: 'snow', seed: 3 })
  assert.notEqual(springMist, winterSnow)
  assert.match(springMist, /清明|桐始华|雾/)
  assert.match(winterSnow, /大雪|鹖鴠不鸣|雪|冷|静/)

  const next = seasonalWhisper({
    term: '清明',
    pentad: '桐始华',
    weather: 'mist',
    seed: 3,
    avoid: [springMist]
  })
  assert.notEqual(next, springMist)
})

test('voice.js exports seasonalAside, replyFallback, and reading compatibly', () => {
  const now = Date.parse('2026-10-23T14:20:00+08:00')
  const p = profile(emptyInterests(), emptyLife(), now, emptyNotebook(), emptyCharacter(), emptyLeisure())
  const sky = roomSky({ weather: 'rain', time: 'day' }, now)
  const almanac = { term: '霜降', houLabel: '豺乃祭兽', season: 'autumn' }

  assert.equal(typeof reading({ cue: 'bud', form: 1 }), 'string')
  const aside1 = seasonalAside(p, almanac)
  const aside2 = seasonalAside(p, { ...almanac, avoid: [aside1] })
  assert.ok(aside1.length > 0 && aside2.length > 0)
  assert.notEqual(aside1, aside2)

  const reply = replyFallback('下雨了，喝口热茶吧', p, sky, almanac)
  assert.ok(reply.length > 0)
  assert.match(reply, /雨|茶|霜降|瓦|窗/)

  const recalledReply = replyFallback('外面还在下雨吗', p, sky, almanac, {
    matches: [{ userText: '上次听雨煮茶很舒服', replyText: '檐下滴水很有节奏。' }],
    reflections: []
  })
  assert.match(recalledReply, /上次听雨煮茶/)
  assert.equal(voiceReunionLine, reunionLine)
  assert.equal(voiceInkReply, inkReply)
})

test('reunionLine and inkReply stay quiet, natural, and responsive to duration and brushwork', () => {
  const shortStay = reunionLine(3 * 3600000, { term: '白露' }, 'sun', 2)
  const overnight = reunionLine(18 * 3600000, { term: '白露' }, 'cloud', 2)
  const multiDay = reunionLine(4 * 86400000, { term: '白露' }, 'rain', 2)
  const longAway = reunionLine(12 * 86400000, { term: '白露' }, 'mist', 2)
  for (const line of [shortStay, overnight, multiDay, longAway]) {
    assert.ok(line.length > 0)
    assert.doesNotMatch(line, /怎么才来|快点|怪你/)
  }
  assert.notEqual(shortStay, longAway)

  const blankReply = inkReply({ strokeCount: 0, coverage: 0, tone: 'empty' }, { term: '小寒' }, 'snow', 5)
  const cinnabarReply = inkReply({ strokeCount: 2, coverage: 0.04, tone: 'cinnabar' }, { term: '小寒' }, 'sun', 5)
  const denseReply = inkReply({ strokeCount: 9, coverage: 0.48, tone: 'mixed' }, { term: '小寒' }, 'rain', 5)
  assert.match(blankReply, /素纸|落笔|纸白/)
  assert.match(cinnabarReply, /朱砂|山茶|留白|风/)
  assert.match(denseReply, /满实|意绪|专注|腕/)
})

test('phrasing.js and voice.js comply with build.test.js static constraints', async () => {
  for (const rel of ['../lib/room/phrasing.js', '../lib/room/voice.js']) {
    const src = await readFile(new URL(rel, import.meta.url), 'utf8')
    assert.ok(!FORBIDDEN.test(src), `${rel} contains forbidden browser/network API`)
  }
})
