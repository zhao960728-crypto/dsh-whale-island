// Lightweight deterministic phrasing tools for Xiaoyu's replies and seasonal asides.
// Zero external dependencies; pure JS safe for both Node tests and offline preview builds.

const MAX_GRAMMAR_DEPTH = 24
const TOKEN_STRIP_RE = /#[^#\s]+#/g
const TOKEN_MATCH_RE = /#([^#\s]+)#/g
const NEWLINE_COLLAPSE_RE = /[\r\n]+/g
const SENTENCE_SPLIT_RE = /(?<=[。？])/
const ELLIPSIS_END_RE = /…$/
const WEAVE_MODES = new Set(['shuffle', 'cycle', 'stopping'])

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    let h = Math.floor(seed) >>> 0
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0
    return (h ^ (h >>> 16)) >>> 0
  }
  const str = String(seed ?? 'xiaoyu')
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function createRng(seed) {
  let a = hashSeed(seed) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function normalizeAvoid(avoid) {
  if (!avoid) return []
  return Array.isArray(avoid) ? avoid : [...avoid]
}

export function expandGrammar(rules, startKey = 'origin', seed = 1) {
  if (!rules || typeof rules !== 'object') return ''
  const rng = createRng(seed)
  const pick = entry => {
    if (typeof entry === 'string') return entry
    if (!Array.isArray(entry) || !entry.length) return ''
    return entry[Math.floor(rng() * entry.length)]
  }
  const expand = (template, depth) => {
    if (typeof template !== 'string') return ''
    if (depth >= MAX_GRAMMAR_DEPTH) return template.replace(TOKEN_STRIP_RE, '')
    return template.replace(TOKEN_MATCH_RE, (_, symbol) => {
      if (!Object.hasOwn(rules, symbol)) return ''
      return expand(pick(rules[symbol]), depth + 1)
    })
  }
  const initial = typeof startKey === 'string' && Object.hasOwn(rules, startKey)
    ? pick(rules[startKey])
    : typeof startKey === 'string'
      ? startKey
      : ''
  return expand(initial, 0)
}

export function pickVariant(pool, seed = 1, avoid = []) {
  const items = Array.isArray(pool) ? pool.filter(x => x !== undefined && x !== null) : []
  if (!items.length) return ''
  if (items.length === 1) return items[0]
  const avoidList = normalizeAvoid(avoid)
  const avoidSet = new Set(avoidList)
  let candidates = items.filter(item => !avoidSet.has(item))
  if (!candidates.length) {
    const newest = avoidList.at(-1)
    candidates = items.filter(item => item !== newest)
    if (!candidates.length) candidates = items
  }
  const rng = createRng(seed)
  return candidates[Math.floor(rng() * candidates.length)]
}

export function createWeave(pool, options = {}) {
  const opts = typeof options === 'string' ? { mode: options } : (options || {})
  const mode = WEAVE_MODES.has(opts.mode) ? opts.mode : 'shuffle'
  const items = Array.isArray(pool) ? pool.filter(x => x !== undefined && x !== null) : []
  const baseSeed = opts.seed ?? 1
  let step = 0
  let index = 0
  let bag = []
  let last

  const refillBag = seedValue => {
    const rng = createRng(seedValue)
    const next = items.slice()
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[next[i], next[j]] = [next[j], next[i]]
    }
    if (next.length > 1 && last !== undefined && next.at(-1) === last) {
      const swapIdx = Math.floor(rng() * (next.length - 1))
      ;[next[next.length - 1], next[swapIdx]] = [next[swapIdx], next[next.length - 1]]
    }
    bag = next
  }

  return {
    next(callSeed, avoid = []) {
      if (!items.length) return ''
      const avoidSet = new Set(normalizeAvoid(avoid))
      step++
      if (mode === 'stopping') {
        let pos = index
        while (pos < items.length - 1 && avoidSet.has(items[pos])) pos++
        const picked = items[pos]
        index = Math.min(items.length - 1, pos + 1)
        last = picked
        return picked
      }
      if (mode === 'cycle') {
        let offset = 0
        while (offset < items.length && avoidSet.has(items[(index + offset) % items.length])) offset++
        const picked = items[(index + offset) % items.length]
        index = (index + offset + 1) % items.length
        last = picked
        return picked
      }
      if (!bag.length) refillBag(`${baseSeed}:${step}:${callSeed ?? ''}`)
      const usable = bag.filter(item => !avoidSet.has(item))
      let picked
      if (usable.length) {
        picked = callSeed !== undefined
          ? pickVariant(usable, callSeed, avoid)
          : usable.at(-1)
        bag.splice(bag.lastIndexOf(picked), 1)
      } else {
        picked = pickVariant(items, callSeed ?? `${baseSeed}:${step}`, avoid)
        const idx = bag.lastIndexOf(picked)
        if (idx >= 0) bag.splice(idx, 1)
      }
      last = picked
      return picked
    },
    reset() {
      step = 0
      index = 0
      bag = []
      last = undefined
    },
    remaining() {
      if (mode === 'shuffle') return bag.length || items.length
      if (mode === 'stopping') return Math.max(0, items.length - index)
      return items.length
    }
  }
}

const TERM_DATA = {
  立春: { season: 'spring', cues: ['檐角的风好像先软了一点', '池边的土松了，春气正往外透'] },
  雨水: { season: 'spring', cues: ['青砖上沾着微潮，瓦檐常有细水声', '雨气润着窗棂，空气里有点草木味'] },
  惊蛰: { season: 'spring', cues: ['枝头比前几日醒得早，仿佛听见了春雷', '院里的嫩梢悄没声地往前蹿了半寸'] },
  春分: { season: 'spring', cues: ['昼夜分得匀称，午后的光也暖而不燥', '风过月洞门，凉暖恰好合在一处'] },
  清明: { season: 'spring', cues: ['水色清得见底，连云影都落得清楚', '风里带一点青草气，院子看着格外明净'] },
  谷雨: { season: 'spring', cues: ['春意快走完这一程了，叶子正吸足了水', '细雨润过山茶，新叶厚实了不少'] },
  立夏: { season: 'summer', cues: ['荷叶边渐渐舒展，日影也长了一些', '廊下的风带上了初夏的微温'] },
  小满: { season: 'summer', cues: ['池水满得恰好，石岸湿了一圈', '草木都长实了些，绿意比前一阵沉'] },
  芒种: { season: 'summer', cues: ['风里带着夏初的潮气，石阶微温', '竹影密了，午后坐在屋里倒很清静'] },
  夏至: { season: 'summer', cues: ['白昼最长的时候到了，晚霞肯多留一会儿', '太阳绕到高处，树荫底下最凉快'] },
  小暑: { season: 'summer', cues: ['午后风慢下来，水面晃着细碎的光', '檐下阴凉里适合搁一盏微凉的茶'] },
  大暑: { season: 'summer', cues: ['日头正盛，连竹叶都静悄悄地垂着', '要等傍晚的风吹进院里，才觉得松快'] },
  立秋: { season: 'autumn', cues: ['早晚的风里多了一丝凉意，池面看着更静了', '暑气刚退了一角，窗边吹风最舒服'] },
  处暑: { season: 'autumn', cues: ['太阳落得早了些，晚风带点干爽', '水院里的光比前阵子柔和了许多'] },
  白露: { season: 'autumn', cues: ['清晨草叶上凝着细露，窗棂摸着有点凉', '早起推窗，水汽比夏末清冽不少'] },
  秋分: { season: 'autumn', cues: ['天高云淡，月洞门外透亮得很', '一早一晚都要添些暖意了'] },
  寒露: { season: 'autumn', cues: ['水气渐渐冷下来，池水看着像一块深玉', '檐下的风有了秋深的意思'] },
  霜降: { season: 'autumn', cues: ['晨起石阶泛着微凉，枝叶边添了点秋色', '天色冷了，屋里点盏灯会暖和许多'] },
  立冬: { season: 'winter', cues: ['日影斜进屋里更深了，茶得趁热喝', '院子静了下来，风声听得更清楚'] },
  小雪: { season: 'winter', cues: ['天色沉静，像在安静地等一场雪', '屋里暖意融融的，很适合翻几页书'] },
  大雪: { season: 'winter', cues: ['池水冷得像一块玉，连波纹都慢了下来', '院子里静得只听见风掠过瓦檐'] },
  冬至: { season: 'winter', cues: ['冬至天短，窗边点灯早，明天起白天又要长回来了', '日影落得早，屋里的茶香倒留得久'] },
  小寒: { season: 'winter', cues: ['寒风掠过窗纸沙沙的，山茶却还在静静地长', '外面冷清，茶案这边倒是温热'] },
  大寒: { season: 'winter', cues: ['最冷的日子快过去了，枝头已经在攒力气', '屋里温着茶，外面守着一份静'] }
}

const SEASON_LABELS = {
  spring: '春天',
  summer: '夏天',
  autumn: '秋天',
  winter: '冬天',
  春: '春天',
  夏: '夏天',
  秋: '秋天',
  冬: '冬天'
}

const WEATHER_CUES = {
  sun: ['日头清亮，水波晃着一点暖光', '窗棂把光影切得整整齐齐', '池面映着天色，看着很通透'],
  cloud: ['云层厚薄刚好，院里不刺眼也不昏沉', '天色柔和，水面像铺了一层素绢', '没有直射的光，远山轮廓倒很耐看'],
  mist: ['薄雾把远山收轻了，只留近处几枝竹影', '水面上浮着一层雾气，月洞门像画框一样', '雾慢慢漫过来，院子显得更深了'],
  rain: ['雨点落在瓦上沉、落在水里清，各有各的调子', '池面一圈一圈漾开涟漪，连风都湿润了', '檐下听着滴水声，时间好像走得慢一些'],
  storm: ['阵雨把水面敲得紧，屋里倒显得安稳', '雨势急时，正适合坐在窗内把茶温着', '檐外风雨声响成一片，心里反而静下来'],
  snow: ['雪把屋檐描出一条白边，院子一下子静极了', '雪花慢慢落进池里就没了影子，只剩水面微凉', '四下白茫茫的，屋里的暖意更实在了']
}

const POSE_BITS = {
  tea: '我刚在茶案边坐下',
  read: '书刚翻过一页',
  watch: '我正从池边回来',
  window: '我刚才站在窗边吹了会儿风',
  water: '我刚给山茶添了点水',
  prune: '我刚替山茶理了理叶子',
  work: '写生草稿还铺在书案上',
  rest: '我正靠在榻上歇一会儿',
  sleep: '屋里灯收得很暗',
  stretch: '我刚在院里松了松肩'
}

const MOTIF_BITS = {
  pond: '水里的云影还在慢慢挪',
  rain: '水面刚落过一圈雨纹',
  mist: '远处的树梢藏在雾里',
  snow: '屋檐边还留着一丝白',
  sunrise: '清晨的水面比天先亮了一点',
  sunset: '落日还留在水面上没散',
  lamp: '灯笼影子在水底轻轻晃',
  sprout: '山茶新抽的嫩叶亮晶晶的',
  bud: '枝头那粒花苞又饱满了一点',
  flower: '新开的那朵山茶正静静立着'
}

function pentadText(pentad) {
  if (!pentad) return ''
  if (typeof pentad === 'string') return pentad.trim()
  return String(pentad.name ?? pentad.label ?? pentad.title ?? '').trim()
}

function normalizeSeason(season, term) {
  if (season && SEASON_LABELS[season]) return season
  if (term && TERM_DATA[term]) return TERM_DATA[term].season
  return ''
}

export function seasonalWhisper({ term, pentad, weather = 'sun', season, seed = 1, avoid = [] } = {}) {
  const weatherList = WEATHER_CUES[weather] || WEATHER_CUES.sun
  const termInfo = term && TERM_DATA[term]
  const resolvedSeason = normalizeSeason(season, term)
  const seasonName = SEASON_LABELS[resolvedSeason] || ''
  const pText = pentadText(pentad)

  const pool = []
  for (let i = 0; i < weatherList.length; i++) {
    const w = weatherList[i]
    if (termInfo) {
      pool.push(`${term}时节，${w}。`)
      pool.push(`${termInfo.cues[i % termInfo.cues.length]}。`)
      if (pText) {
        pool.push(`${term}逢「${pText}」，${w}。`)
        pool.push(`物候走到「${pText}」，${termInfo.cues[0]}。`)
      }
    } else if (pText) {
      pool.push(`正是「${pText}」的时候，${w}。`)
      pool.push(`${w}，节候已悄悄转到「${pText}」。`)
    } else if (seasonName) {
      pool.push(`${seasonName}的院子里，${w}。`)
      pool.push(`${w}，很有几分${seasonName}的静气。`)
    } else {
      pool.push(`${w}。`)
    }
  }
  if (termInfo && !pText) {
    pool.push(`已是${term}了，${termInfo.cues[0]}。`)
  }
  return pickVariant(pool, `${seed}:${term ?? ''}:${pText}:${weather}:${seasonName}`, avoid)
}

const TOPIC_RULES = [
  ['night_wish', /晚安|好梦|睡了|早点睡|熄灯|去睡/],
  ['tired', /累|疲|困|辛苦|忙|休息|歇|烦|压力/],
  ['camellia', /山茶|茶花|花苞|嫩叶|浇花|花盆/],
  ['flower', /花|开了|花瓣|香气/],
  ['rain', /雨|听雨|打雷|滴答|潮湿/],
  ['tea', /茶|沏茶|喝茶|热茶|龙井|白茶|茶香/],
  ['fish', /鱼|锦鲤|池塘|水里|游来游去/],
  ['paint', /画|写生|宣纸|水墨|草稿|画框/],
  ['book', /书|读书|檐下|书签|翻书|一页/],
  ['dance', /舞|跳舞|懒腰|伸展|步子|手腕/],
  ['almanac', /节气|物候|立春|雨水|惊蛰|春分|清明|谷雨|立夏|小满|芒种|夏至|小暑|大暑|立秋|处暑|白露|秋分|寒露|霜降|立冬|小雪|大雪|冬至|小寒|大寒|春天|夏天|秋天|冬天/],
  ['weather', /风|雪|雾|云|晴|晒|太阳|月亮|冷|暖|凉/],
  ['greeting', /早安|早上好|午安|晚上好|你好|在吗|小屿/]
]

const SOFT_CLOSE = [
  '你那边还好吗？',
  '有空慢慢聊就好。',
  '先照顾好自己，不急。',
  '什么时候想来水院坐坐，我都留着门。'
]

const REPLY_BRANCHES = {
  rain: [
    '#contextBit#。听雨的时候最适合把话放轻，你那边落雨了吗？',
    '瓦上的雨声沉，池里的雨声清。#termBit#，雨点落得比平时更有节奏。',
    '我把窗留了一道缝，#weatherShort#。听雨不觉得闷，反倒容易静下来。',
    '#poseTeaOrWindow#下雨天屋里很安稳，陪你多听一会儿也无妨。'
  ],
  tea: [
    '茶汤还温着，放一放再喝正好。你忙完这一阵，也坐下来抿一口吧。',
    '#contextBit#，茶案上刚沏了一盏淡茶。#termBit#，喝点热的刚刚好。',
    '不着急，茶凉一点反而更出香。今天想配点什么话下茶？',
    '刚把杯子温好，水汽轻飘飘地散在光里。#weatherShort#。'
  ],
  camellia: [
    '刚才去照看过那盆山茶了，新叶舒展得挺好，枝头也比前几天精神。',
    '山茶不催人，只按自己的步子长。#termBit#，过两天说不定又能看见新动静。',
    '叶子底下我还仔细拨开看了一眼，水珠顺着叶尖滴下去，看着很清爽。',
    '#contextBit#。山茶放在南窗边受着气，这几天安安静静的。'
  ],
  flower: [
    '院里的花木都不急着热闹，总是静静地把颜色留到刚刚好的时候。',
    '#termBit#，枝头一点一点起了变化。#weatherShort#。',
    '刚才走过盆边时还多看了两眼，风过时有很淡的一点清气。'
  ],
  fish: [
    '水清的时候，那几尾锦鲤常从石桥底下绕过来，摆尾的弧度好看得很。',
    '我在池边站了一会儿，橘白和金色的那两尾倒像认得脚步声。',
    '#weatherShort#，锦鲤贴着荷叶阴影游过去，水面上只留一圈浅纹。'
  ],
  paint: [
    '写生草稿还摊在书案上，留了大片空白给今天的水光。#termBit#，光线正合适。',
    '画水院最怕画满，留一点纸白，雾气和云影才自己站得出来。',
    '#contextBit#。下回再添几笔，看看能不能把今天的窗影也收进去。'
  ],
  book: [
    '《檐下》那页还夹着红绳书签，合上以后，句子却常常留在心里多走两步。',
    '读到合心意的地方停一停最好，不用急着翻完。你今天翻到哪一页了？',
    '#contextBit#。字句和院里的雨声混在一起，读着格外有分寸。'
  ],
  dance: [
    '方才伸完懒腰顺着那股劲儿转了半拍，原来手腕也能带着步子走。',
    '不是正经练什么招式，只是跟着风来的方向停半拍再落手，心里就松了。',
    '#termBit#，人也跟着轻快起来，在池边走了两圈都不觉得累。'
  ],
  tired: [
    '累了就先把手里那些没做完的事搁一搁，靠在榻上歇一会儿吧。',
    '水院里没什么非赶不可的时辰。#weatherShort#，你先喘口气。',
    '话也不用多说，坐着发会儿呆也算休息。等缓过来再慢慢理头绪。'
  ],
  night_wish: [
    '夜色深了，廊下的灯我调暗了些。好好歇息，晚安。',
    '外头已经静下来了，明天太阳升起来之前，不用再惦记别的事。晚安。',
    '#weatherShort#。把一天的事轻轻合上吧，好梦。'
  ],
  almanac: [
    '#termBit#，#weatherShort#。水院里的草木比人更早觉出节气在挪步。',
    '顺着时令过日子很好，该温茶时温茶，该听雨时听雨。#termBit#，正好适合放慢一点。',
    '#termBit#，连池面的光色都和前阵子微有不同。#softClose#'
  ],
  weather: [
    '#weatherShort#，#termBit#。院子里的景致每天都差一点点，细看才觉出来。',
    '站在月洞门内望出去，今天的风色都落进水里了。#softClose#',
    '#contextBit#。#weatherShort#，正合适在窗边多留半刻。'
  ],
  greeting: [
    '#contextBit#，听见信笺响就过来看看。#weatherShort#，今天过得顺心吗？',
    '我在呢。#termBit#，院子里安安静静的，刚好收下你这封信。',
    '你来了。刚才还在想窗外那点光色，正好写进回信里给你。'
  ],
  default: [
    '信我收到了。#contextBit#，#weatherShort#。#softClose#',
    '字迹看得很清楚。#termBit#，院里的一切都照常，心里也安稳。',
    '你说的这些我记下了。#weatherShort#，等会儿再慢慢想一遍。',
    '#contextBit#。读完这几句，觉得屋里也亮堂了一点。#softClose#'
  ]
}

const POSE_TEA_BRANCH = ['茶刚温好，', '听着外头的声响，']
const POSE_WINDOW_BRANCH = ['我刚从窗边回头，', '听着外头的声响，']

function detectTopics(message) {
  const text = String(message || '').trim()
  for (let i = 0; i < TOPIC_RULES.length; i++) {
    const [id, re] = TOPIC_RULES[i]
    if (re.test(text)) return id
  }
  return 'default'
}

function extractRecalledHint(recalled) {
  if (!recalled) return ''
  let raw = ''
  if (typeof recalled === 'string') {
    raw = recalled
  } else if (Array.isArray(recalled)) {
    const first = recalled.find(Boolean)
    raw = typeof first === 'string'
      ? first
      : (first?.userText ?? first?.user_text ?? first?.summary ?? first?.replyText ?? first?.reply_text ?? '')
  } else if (typeof recalled === 'object') {
    const match = Array.isArray(recalled.matches) ? recalled.matches[0] : null
    const refl = Array.isArray(recalled.reflections) ? recalled.reflections[0] : null
    raw = recalled.summary
      ?? match?.userText ?? match?.user_text ?? match?.replyText ?? match?.reply_text
      ?? refl?.summary ?? (typeof refl === 'string' ? refl : '')
  }
  const clean = String(raw || '').replace(NEWLINE_COLLAPSE_RE, ' ').trim()
  if (!clean) return ''
  return clean.length > 18 ? clean.slice(0, 18) + '…' : clean
}

export function localReply({
  message = '',
  weather = 'sun',
  season,
  term,
  pentad,
  motif,
  pose,
  seed,
  recalled = null
} = {}) {
  const cleanMsg = String(message || '').trim()
  const primary = detectTopics(cleanMsg)
  const weatherCues = WEATHER_CUES[weather] || WEATHER_CUES.sun
  const termInfo = term && TERM_DATA[term]
  const pText = pentadText(pentad)
  const seasonName = SEASON_LABELS[normalizeSeason(season, term)] || ''

  const termBits = []
  if (term && termInfo) {
    termBits.push(`眼下正是${term}`)
    termBits.push(termInfo.cues[0])
    if (pText) termBits.push(`这几日赶上「${pText}」`)
  } else if (pText) {
    termBits.push(`物候转到「${pText}」`)
  } else if (seasonName) {
    termBits.push(`到了${seasonName}的院子里`)
  } else {
    termBits.push('这几天的光景很安稳')
  }

  const contextBits = [
    POSE_BITS[pose] || '我刚在廊下站了一会儿',
    MOTIF_BITS[motif] || weatherCues[0]
  ]

  const grammar = {
    weatherShort: weatherCues,
    termBit: termBits,
    contextBit: contextBits,
    softClose: SOFT_CLOSE,
    poseTeaOrWindow: pose === 'tea' ? POSE_TEA_BRANCH : POSE_WINDOW_BRANCH,
    [primary]: REPLY_BRANCHES[primary]
  }

  const effectiveSeed = seed !== undefined && seed !== null
    ? `${seed}:${cleanMsg}:${weather}:${term ?? ''}:${pText}`
    : `${cleanMsg}:${weather}:${term ?? ''}:${pText}:${motif ?? ''}:${pose ?? ''}`

  const reply = expandGrammar(grammar, primary, effectiveSeed)
  const hint = extractRecalledHint(recalled)
  if (!hint || hint === cleanMsg || reply.includes(hint.replace(ELLIPSIS_END_RE, ''))) return reply
  const head = reply.split(SENTENCE_SPLIT_RE)[0] || reply
  const recallLead = pickVariant([
    `记得你先前也提过「${hint}」。`,
    `听你这么一说，想起前阵子那句「${hint}」。`
  ], `${effectiveSeed}:recalled`)
  return `${recallLead}${head}`
}

export function reunionLine(awayMs = 0, almanacInfo = {}, weather = 'sun', seed = 1) {
  const ms = Number.isFinite(awayMs) && awayMs > 0 ? awayMs : 0
  const hourMs = 3600000
  const dayMs = 86400000
  const term = almanacInfo?.term || ''
  const pText = pentadText(almanacInfo?.pentad ?? almanacInfo?.houLabel)
  const seasonName = SEASON_LABELS[normalizeSeason(almanacInfo?.season, term)] || ''
  const weatherCue = (WEATHER_CUES[weather] || WEATHER_CUES.sun)[0]
  const termCue = term && TERM_DATA[term] ? TERM_DATA[term].cues[0] : weatherCue

  let bucket = 'short'
  if (ms >= 7 * dayMs) bucket = 'long'
  else if (ms >= 2 * dayMs) bucket = 'days'
  else if (ms >= 10 * hourMs) bucket = 'overnight'
  else if (ms >= 2 * hourMs) bucket = 'hours'

  const grammar = {
    seasonBit: [
      term ? `已经走到${term}了` : (seasonName ? `已是${seasonName}光景` : '院里照常安静'),
      pText ? `外头正值「${pText}」` : termCue
    ],
    weatherBit: [weatherCue],
    short: [
      '你回来啦。茶还温着，外头刚吹过一阵风。',
      '刚才在檐下站了片刻，回来得刚刚好。'
    ],
    hours: [
      '半日不见，院里的光影已经挪过半堵墙了。',
      '才隔几个时辰，池面风色又换了一点。#weatherBit#。'
    ],
    overnight: [
      '一夜过去，晨起池面平静了许多。#seasonBit#。',
      '隔了一宿回来，窗台还干爽着，院子安安静静的。'
    ],
    days: [
      '这几天水院照旧安稳，山茶也按自己的步子慢慢长。',
      '几日没来，#seasonBit#。我把书签还留老地方呢。'
    ],
    long: [
      '好些日子没见了，门前的青苔添了一层浅绿，#seasonBit#。',
      '隔了这么久回来，屋里的茶具倒还收得整整齐齐，随时能再沏一壶。'
    ]
  }

  return expandGrammar(grammar, bucket, `${seed}:${bucket}:${term}:${weather}`)
}

export function inkReply(drawingSummary, almanacInfo = {}, weather = 'sun', seed = 1) {
  const count = Number(drawingSummary?.strokeCount) || 0
  const coverage = Number(drawingSummary?.coverage) || 0
  const tone = drawingSummary?.tone || (count === 0 ? 'empty' : 'dark')
  const term = almanacInfo?.term || ''
  const weatherCue = (WEATHER_CUES[weather] || WEATHER_CUES.sun)[0]

  let bucket = 'balanced'
  if (count === 0 || tone === 'empty') bucket = 'empty'
  else if (coverage < 0.08 && count <= 2) bucket = 'sparse'
  else if (coverage > 0.35) bucket = 'dense'

  const toneNote = {
    cinnabar: '这一点朱砂落在宣纸上，像檐边山茶还没落下的颜色。',
    light: '淡墨晕开的地方很轻，像窗外刚散开的薄雾。',
    dark: '墨色沉稳，落笔一点也不慌。',
    mixed: '墨分浓淡，虚实里透着一点院子的静气。',
    empty: '素纸干干净净的，不落一笔也很安稳。'
  }[tone] || '这一笔收得挺轻，看着让人心里静下来。'

  const grammar = {
    toneNote: [toneNote],
    weatherBit: [weatherCue],
    termBit: [term ? `今天恰好是${term}` : '这会儿光影刚好'],
    empty: [
      '留着整张素纸也好，等哪天想到什么再慢慢落笔。',
      '没有落墨的时候，纸白本身就像池面上的云。'
    ],
    sparse: [
      '只落了寥寥几笔，留白处倒和窗外的水色一样清。',
      '#toneNote#余下的空白留给风就好。'
    ],
    balanced: [
      '#toneNote#留白的分寸很舒服，我放在书案上再多看一会儿。',
      '#termBit#，你画下的这几笔正好接上了窗外的景。'
    ],
    dense: [
      '这一幅落墨满实，笔势连着走，像是把院子里的意绪都收进纸里了。',
      '#toneNote#看得出画得很专注，先歇一歇腕子吧。'
    ]
  }

  return expandGrammar(grammar, bucket, `${seed}:${bucket}:${tone}:${count}:${term}:${weather}`)
}
