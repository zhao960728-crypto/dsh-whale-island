// Pure JS calculation of the 24 solar terms (二十四节气) and 72 pentads (七十二候)
// in Beijing Time (UTC+8) using apparent solar ecliptic longitude (Meeus Ch.25).

const HOUR_MS = 3600000
const DAY_MS = 86400000
const CST_OFFSET_MS = 8 * HOUR_MS
const RAD = Math.PI / 180
const HOU_LABELS = ['初候', '二候', '三候']

const TERMS = [
  { term: '立春', season: 'spring', bloomHint: '早梅初吐', paletteTint: '#dce8dc', pentads: ['东风解冻', '蛰虫始振', '鱼陟负冰'] },
  { term: '雨水', season: 'spring', bloomHint: '杏花微雨', paletteTint: '#d7e6de', pentads: ['獭祭鱼', '鸿雁来', '草木萌动'] },
  { term: '惊蛰', season: 'spring', bloomHint: '桃夭欲燃', paletteTint: '#d5e7d6', pentads: ['桃始华', '仓庚鸣', '鹰化为鸠'] },
  { term: '春分', season: 'spring', bloomHint: '海棠初晴', paletteTint: '#d8ead5', pentads: ['玄鸟至', '雷乃发声', '始电'] },
  { term: '清明', season: 'spring', bloomHint: '新柳含烟', paletteTint: '#cfe6d2', pentads: ['桐始华', '田鼠化为鴽', '虹始见'] },
  { term: '谷雨', season: 'spring', bloomHint: '牡丹迎风', paletteTint: '#cbe3ce', pentads: ['萍始生', '鸣鸠拂其羽', '戴胜降于桑'] },
  { term: '立夏', season: 'summer', bloomHint: '青梅缀枝', paletteTint: '#cde4cf', pentads: ['蝼蝈鸣', '蚯蚓出', '王瓜生'] },
  { term: '小满', season: 'summer', bloomHint: '栀子初白', paletteTint: '#d3e5cb', pentads: ['苦菜秀', '靡草死', '麦秋至'] },
  { term: '芒种', season: 'summer', bloomHint: '石榴映檐', paletteTint: '#dbe4c6', pentads: ['螳螂生', '鵙始鸣', '反舌无声'] },
  { term: '夏至', season: 'summer', bloomHint: '荷风初盛', paletteTint: '#e0e3c3', pentads: ['鹿角解', '蜩始鸣', '半夏生'] },
  { term: '小暑', season: 'summer', bloomHint: '茉莉夜香', paletteTint: '#e5e0c2', pentads: ['温风至', '蟋蟀居壁', '鹰始挚'] },
  { term: '大暑', season: 'summer', bloomHint: '白莲照水', paletteTint: '#e8dcc0', pentads: ['腐草为萤', '土润溽暑', '大雨行时'] },
  { term: '立秋', season: 'autumn', bloomHint: '梧桐一叶', paletteTint: '#e6d9c2', pentads: ['凉风至', '白露降', '寒蝉鸣'] },
  { term: '处暑', season: 'autumn', bloomHint: '木槿微凉', paletteTint: '#e5d5c1', pentads: ['鹰乃祭鸟', '天地始肃', '禾乃登'] },
  { term: '白露', season: 'autumn', bloomHint: '秋葵沾露', paletteTint: '#e2d2c3', pentads: ['鸿雁来', '玄鸟归', '群鸟养羞'] },
  { term: '秋分', season: 'autumn', bloomHint: '丹桂飘香', paletteTint: '#e0cfc1', pentads: ['雷始收声', '蛰虫坯户', '水始涸'] },
  { term: '寒露', season: 'autumn', bloomHint: '秋菊凝霜', paletteTint: '#dcd0c8', pentads: ['鸿雁来宾', '雀入大水为蛤', '菊有黄华'] },
  { term: '霜降', season: 'autumn', bloomHint: '红枫映石', paletteTint: '#d7ced0', pentads: ['豺乃祭兽', '草木黄落', '蛰虫咸俯'] },
  { term: '立冬', season: 'winter', bloomHint: '残荷听风', paletteTint: '#d2d3d8', pentads: ['水始冰', '地始冻', '雉入大水为蜃'] },
  { term: '小雪', season: 'winter', bloomHint: '山茶点绛', paletteTint: '#cdd3dc', pentads: ['虹藏不见', '天气上升地气下降', '闭塞而成冬'] },
  { term: '大雪', season: 'winter', bloomHint: '青竹栖雪', paletteTint: '#c8d3df', pentads: ['鹖鴠不鸣', '虎始交', '荔挺出'] },
  { term: '冬至', season: 'winter', bloomHint: '蜡梅初绽', paletteTint: '#c5d4e2', pentads: ['蚯蚓结', '麋角解', '水泉动'] },
  { term: '小寒', season: 'winter', bloomHint: '水仙含苞', paletteTint: '#c7d8e4', pentads: ['雁北乡', '鹊始巢', '雉始雊'] },
  { term: '大寒', season: 'winter', bloomHint: '雪梅待春', paletteTint: '#cedde5', pentads: ['鸡始乳', '征鸟厉疾', '水泽腹坚'] },
]

function normDeg(deg) {
  const mod = deg % 360
  return mod < 0 ? mod + 360 : mod
}

function signedAngleDiff(a, b) {
  let diff = normDeg(a - b)
  if (diff > 180) diff -= 360
  return diff
}

// Apparent solar ecliptic longitude in degrees [0, 360).
function solarLongitude(ms) {
  const jd = ms / DAY_MS + 2440587.5
  const jde = jd + 69.184 / 86400
  const t = (jde - 2451545.0) / 36525
  const l0 = 280.46646 + 36000.76983 * t + 0.0003032 * t * t
  const m = 357.52911 + 35999.05029 * t - 0.0001537 * t * t
  const mRad = m * RAD
  const c =
    (1.914602 - 0.004817 * t - 0.000014 * t * t) * Math.sin(mRad) +
    (0.019993 - 0.000101 * t) * Math.sin(2 * mRad) +
    0.000289 * Math.sin(3 * mRad)
  const sunTrue = l0 + c
  const omega = 125.04 - 1934.136 * t
  return normDeg(sunTrue - 0.00569 - 0.00478 * Math.sin(omega * RAD))
}

function findTermStart(approxMs, targetDeg) {
  let t = approxMs
  // Sun moves ~0.9856 deg/day; 4 iterations converge well under 1 second.
  for (let i = 0; i < 5; i++) {
    const err = signedAngleDiff(solarLongitude(t), targetDeg)
    if (Math.abs(err) < 1e-6) break
    t -= (err / 0.985647) * DAY_MS
  }
  return t
}

function cstDay(ms) {
  return Math.floor((ms + CST_OFFSET_MS) / DAY_MS)
}

/**
 * Compute the 24 solar terms and 72 pentads in Beijing Time (UTC+8).
 * @param {number} [timestamp=Date.now()]
 */
export function solarTerm(timestamp = Date.now()) {
  const ts = Number.isFinite(timestamp) ? timestamp : Date.now()
  const lambda = solarLongitude(ts)
  const shifted = normDeg(lambda - 315)
  const termIndex = Math.floor(shifted / 15) % 24
  const entry = TERMS[termIndex]
  const targetDeg = normDeg(315 + termIndex * 15)
  const offsetDeg = normDeg(lambda - targetDeg)
  const approxStart = ts - (offsetDeg / 0.985647) * DAY_MS
  const termStart = findTermStart(approxStart, targetDeg)
  const dayDiff = Math.max(0, cstDay(ts) - cstDay(termStart))
  const houIndex = Math.min(2, Math.floor(dayDiff / 5))
  const houLabel = HOU_LABELS[houIndex]
  const pentad = entry.pentads[houIndex]
  // Peak warmth around 小暑/大暑 (~105°–120°), coldest around 小寒/大寒 (~285°–300°).
  const rawWarmth = Math.sin((lambda - 15) * RAD)
  const warmth = Math.max(-1, Math.min(1, Math.round(rawWarmth * 1000) / 1000))
  return {
    term: entry.term,
    termIndex,
    pentad,
    houIndex,
    houLabel,
    season: entry.season,
    warmth,
    bloomHint: entry.bloomHint,
    paletteTint: entry.paletteTint,
    note: `${entry.term}${houLabel} · ${pentad}`,
  }
}

/**
 * Format a compact badge label such as '冬至 · 初候'.
 * @param {ReturnType<typeof solarTerm>} [info]
 */
export function formatTermBadge(info) {
  const data = info && typeof info.term === 'string' && typeof info.houLabel === 'string'
    ? info
    : solarTerm()
  return `${data.term} · ${data.houLabel}`
}
