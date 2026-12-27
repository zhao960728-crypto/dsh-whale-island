import { pickVariant } from './phrasing.js'

export const FOCUS_PRESETS = Object.freeze([
  Object.freeze({ id: 'tea', minutes: 15, label: '一盏茶' }),
  Object.freeze({ id: 'incense', minutes: 25, label: '一炷香' }),
  Object.freeze({ id: 'scroll', minutes: 45, label: '半卷书' })
])

const PRESET_BY_ID = new Map(FOCUS_PRESETS.map(p => [p.id, p]))
const PRESET_BY_MINUTES = new Map(FOCUS_PRESETS.map(p => [p.minutes, p]))

const WEATHER_LABELS = {
  sun: '晴',
  cloud: '多云',
  mist: '雾',
  rain: '雨',
  storm: '雷雨',
  snow: '雪'
}

const GARDEN_STAGE_LABELS = [
  '静静立在窗边',
  '新梢已抽嫩叶',
  '枝头含着花苞',
  '山茶正值花开'
]

function resolvePreset(minutesOrId) {
  if (minutesOrId === undefined) return PRESET_BY_ID.get('tea')
  if (typeof minutesOrId === 'string') {
    return PRESET_BY_ID.get(minutesOrId.trim()) || null
  }
  if (typeof minutesOrId === 'number' && Number.isFinite(minutesOrId) && minutesOrId > 0) {
    const rounded = Math.round(minutesOrId * 100) / 100
    const matched = PRESET_BY_MINUTES.get(rounded)
    if (matched) return matched
    return { id: 'custom', minutes: rounded, label: `${rounded}分钟` }
  }
  return null
}

function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00'
  const totalSeconds = Math.ceil(ms / 1000)
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function createTeaFocus({ clock = Date.now, onComplete } = {}) {
  let active = false
  let paused = false
  let currentPreset = null
  let totalMs = 0
  let remainingMs = 0
  let lastTickAt = 0
  let completed = false

  function status() {
    const progress = active && totalMs > 0
      ? Math.min(1, Math.max(0, (totalMs - remainingMs) / totalMs))
      : 0
    return {
      active,
      paused,
      presetId: currentPreset?.id ?? null,
      label: currentPreset?.label ?? '',
      totalMs,
      remainingMs,
      progress,
      formatted: formatDuration(remainingMs)
    }
  }

  function reset() {
    active = false
    paused = false
    currentPreset = null
    totalMs = 0
    remainingMs = 0
    lastTickAt = 0
  }

  function tick(now = clock()) {
    if (!active || paused || !Number.isFinite(now)) return status()
    const delta = Math.max(0, now - lastTickAt)
    lastTickAt = now
    remainingMs = Math.max(0, remainingMs - delta)
    if (remainingMs === 0 && !completed) {
      completed = true
      const finishedPreset = { ...currentPreset }
      reset()
      onComplete?.(finishedPreset)
    }
    return status()
  }

  function start(minutesOrId) {
    const preset = resolvePreset(minutesOrId)
    if (!preset) return false
    const ms = Math.round(preset.minutes * 60000)
    if (!Number.isFinite(ms) || ms <= 0) return false
    const now = clock()
    currentPreset = { ...preset }
    totalMs = ms
    remainingMs = ms
    lastTickAt = Number.isFinite(now) ? now : 0
    active = true
    paused = false
    completed = false
    return true
  }

  function pause() {
    if (!active || paused) return false
    tick(clock())
    if (!active) return false
    paused = true
    return true
  }

  function resume() {
    if (!active || !paused) return false
    const now = clock()
    lastTickAt = Number.isFinite(now) ? now : lastTickAt
    paused = false
    return true
  }

  function cancel() {
    if (!active) return false
    reset()
    return true
  }

  return {
    start,
    pause,
    resume,
    cancel,
    tick,
    status
  }
}

export function focusPrompt(phase = 'start', preset = null, almanacInfo = {}, weather = 'sun') {
  const id = typeof preset === 'string' ? preset : (preset?.id || 'tea')
  const label = (typeof preset === 'object' && preset?.label) || PRESET_BY_ID.get(id)?.label || '一盏茶'
  const term = almanacInfo?.term ? `${almanacInfo.term}` : ''
  const weatherWord = WEATHER_LABELS[weather] || '晴'

  if (phase === 'done') {
    const donePools = {
      tea: [
        '一盏茶凉到恰好入口，正好抬眼望一望窗外。',
        `${term ? term + '的' : ''}风正轻，这一盏茶的工夫已经安稳走完了。`,
        '茶气散了一半，也先搁下笔歇一口气吧。'
      ],
      incense: [
        '这一炷香燃尽了，松松肩，看看水院里的光色。',
        '香灰静静落下，手头这段安静的时候也到了头。',
        `外头正值${weatherWord}色，起身伸个懒腰刚好。`
      ],
      scroll: [
        '半卷书读到一个段落，把红绳书签夹好就行。',
        '这一段慢工夫走完了，茶案那边还温着水。',
        '字句先停在这里，窗外的天色也换了一分。'
      ]
    }
    const pool = donePools[id] || [
      `这一段${label}已经安稳结束，喝口茶缓一缓吧。`,
      '时候到了，不必赶着去下一件事，先透口气。'
    ]
    return pickVariant(pool, `done:${id}:${term}:${weather}`)
  }

  const startPools = {
    tea: [
      '先温一盏茶，这半刻钟里不必急着看表。',
      `${term ? term + '里' : ''}外头风静，一盏茶的工夫足够安稳做完一件事。`,
      '水刚刚烧开，我陪你静静待这一盏茶的工夫。'
    ],
    incense: [
      '点上一炷香，趁香烟慢慢走，专心陪自己待一会儿。',
      `窗外${weatherWord}光正好，这一炷香的时间留给你。`,
      '香炉里刚起一缕青烟，余下的事都不着急。'
    ],
    scroll: [
      '摊开半卷书，把杂乱的声响都留在月洞门外。',
      `${term ? '正逢' + term + '，' : ''}这一段半卷书的时光足够沉下心来。`,
      '红绳书签还留在案边，慢慢读，不求快。'
    ]
  }
  const pool = startPools[id] || [
    `留出这一段${label}的静气，只管安心做自己的事。`,
    '水院里安安静静的，我就在窗边陪着这一段工夫。'
  ]
  return pickVariant(pool, `start:${id}:${term}:${weather}`)
}

function formatCstDateParts(ts) {
  const safe = Number.isFinite(ts) ? ts : Date.now()
  const d = new Date(safe + 8 * 3600000)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + 1
  const day = d.getUTCDate()
  return {
    iso: `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    zh: `${y}年${m}月${day}日`
  }
}

function cleanText(value, maxLen = 160) {
  if (value == null) return ''
  const str = String(value).replace(/[\r\n]+/g, ' ').trim()
  if (!str) return ''
  return str.length > maxLen ? str.slice(0, maxLen) + '…' : str
}

export function formatLocalJournal({
  now = Date.now(),
  almanac = null,
  weather = 'sun',
  bookTitle = '檐下',
  bookPage = null,
  gardenStage = 0,
  personalNote = '',
  keepsakes = [],
  entries = [],
  reflections = []
} = {}) {
  const date = formatCstDateParts(now)
  const filename = `鲸屿纪念册-${date.iso}.md`
  const lines = [`# 鲸屿纪念册 · ${date.zh}`, '']

  const term = cleanText(almanac?.term, 24)
  const pentad = cleanText(almanac?.pentad ?? almanac?.houLabel, 24)
  const weatherLabel = WEATHER_LABELS[weather] || cleanText(weather, 16) || '晴'

  lines.push('## 时令与水院', '')
  if (term) {
    lines.push(`- 节气物候：${term}${pentad ? ' · ' + pentad : ''}`)
  }
  lines.push(`- 院中天色：${weatherLabel}`)
  if (Number.isInteger(bookPage) && bookPage >= 0) {
    lines.push(`- 共读书卷：《${cleanText(bookTitle, 24) || '檐下'}》第 ${bookPage + 1} 页`)
  }
  const stageIdx = Number.isInteger(gardenStage) ? Math.max(0, Math.min(3, gardenStage)) : 0
  lines.push(`- 窗边山茶：${GARDEN_STAGE_LABELS[stageIdx]}`)
  const note = cleanText(personalNote, 180)
  if (note) {
    lines.push(`- 小屿近语：${note}`)
  }
  lines.push('')

  const keepsakeList = Array.isArray(keepsakes) ? keepsakes.slice(0, 8) : []
  if (keepsakeList.length) {
    lines.push('## 留痕小物', '')
    for (const k of keepsakeList) {
      if (typeof k === 'string') {
        const txt = cleanText(k, 120)
        if (txt) lines.push(`- ${txt}`)
      } else if (k && typeof k === 'object') {
        const name = cleanText(k.name, 24)
        const spot = cleanText(k.spot, 24)
        const summary = cleanText(k.summary ?? k.detail, 140)
        if (name) {
          lines.push(`- **${name}**${spot ? `（${spot}）` : ''}${summary ? `：${summary}` : ''}`)
        }
      }
    }
    lines.push('')
  }

  const reflectionList = Array.isArray(reflections) ? reflections.slice(0, 24) : []
  if (reflectionList.length) {
    lines.push('## 长期印象', '')
    for (const r of reflectionList) {
      const txt = typeof r === 'string' ? cleanText(r, 120) : cleanText(r?.summary, 120)
      if (txt) lines.push(`- ${txt}`)
    }
    lines.push('')
  }

  const entryList = Array.isArray(entries) ? entries.slice(0, 40) : []
  if (entryList.length) {
    lines.push('## 往来短笺', '')
    for (const e of entryList) {
      if (!e || typeof e !== 'object') continue
      const userText = cleanText(e.userText ?? e.user_text, 160)
      const replyText = cleanText(e.replyText ?? e.reply_text, 200)
      const ts = e.createdAt ?? e.created_at ?? e.at
      const d = Number.isFinite(ts) ? formatCstDateParts(ts).zh : ''
      const tag = e.source === 'ink' ? '宣纸落墨' : '信笺'
      const meta = [d, tag, cleanText(e.term, 12)].filter(Boolean).join(' · ')
      lines.push(`### ${meta || '短笺'}`)
      if (userText) lines.push(`- 寄语：${userText}`)
      if (replyText) lines.push(`- 小屿：${replyText}`)
      lines.push('')
    }
  }

  return {
    filename,
    markdown: lines.join('\n').trimEnd() + '\n'
  }
}
