import * as T from './three.js'
import { bookTitle, pages } from './life.js'
import { reading } from './voice.js'

const FISH_NAMES = {
  redcap: '白底红斑锦鲤',
  gold: '金色锦鲤',
  orange: '橘白相间锦鲤'
}

const MOTIF_NAMES = {
  pond: '池云',
  rain: '听雨',
  mist: '烟岚',
  snow: '初雪',
  sunrise: '朝晖',
  sunset: '落照',
  lamp: '夜泊',
  sprout: '新芽',
  bud: '含苞',
  flower: '山茶'
}

const STYLE_NAMES = {
  open: '开阔水面',
  gate: '月洞门框景',
  reed: '芦苇遮映',
  legacy: '水院旧稿'
}

function formatDate(ts) {
  if (!Number.isSafeInteger(ts) || ts < 0) return ''
  const d = new Date(ts + 8 * 3600000)
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
}

const defaultGetTs = item => item?.at ?? 0

function latestByTime(list, getTs = defaultGetTs) {
  if (!Array.isArray(list) || !list.length) return null
  let best = list[0]
  let bestTs = getTs(best)
  for (let i = 1; i < list.length; i++) {
    const item = list[i]
    const ts = getTs(item)
    if (ts >= bestTs) {
      best = item
      bestTs = ts
    }
  }
  return best
}

const letterGetTs = item => item?.createdAt ?? item?.created_at ?? item?.at ?? 0

// Derive up to 5 tangible courtyard keepsakes from lived history alone.
export function deriveKeepsakes({ state, mind, notebook, leisure, hope, letters } = {}) {
  const keepsakes = []
  const journal = Array.isArray(mind?.journal) ? mind.journal : []
  const cards = Array.isArray(notebook?.cards) ? notebook.cards : []
  const sightings = Array.isArray(notebook?.sightings) ? notebook.sightings : []
  const days = Array.isArray(leisure?.days) ? leisure.days : []

  // 1) 压干山茶瓣（茶案一角）
  const gardenEntries = journal.filter(x => x.topic === 'garden')
  const camelliaVerses = days
    .filter(d => d.kind === 'verse' && ['leaf', 'bud', 'bloom', 'drop', 'shade'].includes(d.cue))
  const camelliaCards = cards.filter(c => c.motif === 'bud' || c.motif === 'flower')
  const hasCamelliaStage = gardenEntries.length >= 2 ||
    camelliaCards.length > 0 ||
    camelliaVerses.some(d => d.cue === 'bud' || d.cue === 'bloom') ||
    journal.some(x => x.topic === 'paint' && x.subjects?.some(s => s === 'bud' || s === 'flower'))

  if (hasCamelliaStage) {
    const latestGarden = latestByTime(gardenEntries)
    const latestVerse = latestByTime(camelliaVerses)
    const latestCard = latestByTime(camelliaCards)
    const latestAt = Math.max(
      latestGarden?.at ?? 0,
      latestVerse?.at ?? 0,
      latestCard?.at ?? 0,
      Number.isSafeInteger(mind?.watered) ? mind.watered : 0
    )
    const dateText = formatDate(latestAt)
    const bloomed = gardenEntries.length >= 3 ||
      camelliaCards.some(c => c.motif === 'flower') ||
      camelliaVerses.some(d => d.cue === 'bloom')
    const quote = latestVerse
      ? reading(latestVerse)
      : bloomed
        ? '山茶开了，枝头还是那么静。'
        : '一点红，安安静静地合着。'
    keepsakes.push({
      id: 'petal',
      name: '压干山茶瓣',
      spot: '茶案一角',
      summary: `${dateText || '近日'}照料 · 「${quote}」`,
      detail: `茶案一角压着一枚山茶瓣。${dateText ? dateText + '照料枝头后，' : ''}留下过这句：「${quote}」。`,
      dateText
    })
  }

  // 2) 青瓷池石（窗台）
  const latestSighting = latestByTime(sightings)
  if (latestSighting) {
    const fishName = FISH_NAMES[latestSighting.fish] || '锦鲤'
    const bankName = latestSighting.bank === 'west' ? '西岸' : '东岸'
    const dateText = formatDate(latestSighting.at)
    keepsakes.push({
      id: 'pebble',
      name: '青瓷池石',
      spot: '窗台',
      summary: `${fishName} · ${dateText || '近日'}`,
      detail: `${dateText ? dateText + '在' : '在'}池塘${bankName}认出了${fishName}，从水边带回这枚青瓷池石摆在窗台。`,
      dateText
    })
  }

  // 3) 红绳折页笺（书案边）
  const book = state?.book ?? null
  const verseDays = days.filter(d => d.kind === 'verse')
  const latestVerse = latestByTime(verseDays)
  if (book || latestVerse) {
    const latestAt = Math.max(book?.at ?? 0, latestVerse?.at ?? 0)
    const dateText = formatDate(latestAt)
    const pageLabel = book ? `《${bookTitle}》第 ${book.page + 1} 页` : ''
    const quote = latestVerse ? `「${reading(latestVerse)}」` : ''
    const resolvedThread = hope?.finished && latestVerse?.at === hope.finished ? '（前后两句刚好合在同一页）' : ''
    const detail = book && latestVerse
      ? `书案边留着红绳折页笺，${pageLabel}夹着「${pages[book.page]}」，近旁还抄着${quote}${resolvedThread}。`
      : book
        ? `书案边留着红绳折页笺，停在${pageLabel}：「${pages[book.page]}」。`
        : `书案边的红绳折页笺上，还记着近来写下的那句${quote}${resolvedThread}。`
    keepsakes.push({
      id: 'bookmark',
      name: '红绳折页笺',
      spot: '书案边',
      summary: [pageLabel, quote].filter(Boolean).join(' · '),
      detail,
      dateText
    })
  }

  // 4) 卷起的写生草稿（书案角）
  const paintEntries = journal.filter(x => x.topic === 'paint')
  const subjectTotal = paintEntries.reduce((sum, x) => sum + (x.subjects?.length || 1), 0)
  const sketchCount = Math.max(cards.length, paintEntries.length, subjectTotal)
  if (sketchCount >= 2) {
    const latestCard = latestByTime(cards)
    const latestPaint = latestByTime(paintEntries)
    const motifKey = latestCard?.motif ?? latestPaint?.motif ?? 'pond'
    const styleKey = latestCard?.style ?? 'open'
    const motifName = MOTIF_NAMES[motifKey] || '水院'
    const styleName = STYLE_NAMES[styleKey] || '水院构图'
    const dateText = formatDate(latestCard?.at ?? latestPaint?.at ?? 0)
    keepsakes.push({
      id: 'scroll',
      name: '卷起的写生草稿',
      spot: '书案角',
      summary: `${styleName} · ${motifName}`,
      detail: `书案角卷着几张水院草稿（已画 ${sketchCount} 幅）。${dateText ? dateText + '的' : '最近的'}那张取「${styleName}」，画的是「${motifName}」。`,
      dateText
    })
  }

  // 5) 宣纸镇纸（书案左角）— 当存在往来短笺或宣纸留墨时出现
  const letterEntries = Array.isArray(letters)
    ? letters
    : Array.isArray(letters?.entries)
      ? letters.entries
      : []
  const hasInkLetter = Boolean(
    letterEntries.length > 0 ||
    letters?.hasInk ||
    (Number(letters?.inkCount) || 0) > 0 ||
    (Number(letters?.count) || 0) > 0
  )
  if (hasInkLetter) {
    const latestLetter = latestByTime(letterEntries, letterGetTs) ?? letters?.latest ?? null
    const rawTs = letterGetTs(latestLetter) || (letters?.at ?? 0)
    const dateText = formatDate(rawTs)
    const isInk = latestLetter?.source === 'ink' || Boolean(letters?.hasInk) || (Number(letters?.inkCount) || 0) > 0
    const rawSnippet = String(
      latestLetter?.userText ?? latestLetter?.user_text ?? latestLetter?.summary ?? latestLetter?.replyText ?? latestLetter?.reply_text ?? ''
    ).replace(/[\r\n]+/g, ' ').trim()
    const snippet = rawSnippet.length > 16 ? rawSnippet.slice(0, 16) + '…' : rawSnippet
    const summary = isInk
      ? `宣纸留墨${dateText ? ' · ' + dateText : ''}`
      : snippet
        ? `「${snippet}」${dateText ? ' · ' + dateText : ''}`
        : `往来短笺${dateText ? ' · ' + dateText : ''}`
    const detail = isInk
      ? `书案左角压着一枚核桃木黄铜镇纸，底下留着你${dateText ? dateText + '在' : '在'}宣纸上落过的墨痕。`
      : `书案左角用镇纸压着往来信笺${dateText ? '（最近记于 ' + dateText + '）' : ''}${snippet ? `，纸上还留着「${snippet}」` : ''}。`
    keepsakes.push({
      id: 'inknote',
      name: '宣纸镇纸',
      spot: '书案左角',
      summary,
      detail,
      dateText
    })
  }

  return keepsakes.slice(0, 5)
}

function tagKeepsake(node, id) {
  node.userData.keepsake = id
  node.traverse(child => {
    child.userData.keepsake = id
  })
}

export function createKeepsakeLayer(scene) {
  const root = new T.Group()
  root.name = 'keepsakes'
  root.userData.dynamic = true
  scene?.add?.(root)

  const paperMat = new T.MeshStandardMaterial({ color: '#f3e7ce', roughness: 0.78 })
  const petalDeepMat = new T.MeshStandardMaterial({ color: '#b44457', roughness: 0.62, side: T.DoubleSide })
  const petalSoftMat = new T.MeshStandardMaterial({ color: '#d77787', roughness: 0.58, side: T.DoubleSide })
  const goldMat = new T.MeshStandardMaterial({ color: '#dfb152', roughness: 0.42, metalness: 0.25 })
  const celadonMat = new T.MeshStandardMaterial({ color: '#6b9c91', roughness: 0.26, metalness: 0.05 })
  const stoneMat = new T.MeshStandardMaterial({ color: '#587771', roughness: 0.44 })
  const cordMat = new T.MeshStandardMaterial({ color: '#b13a2c', roughness: 0.55 })
  const woodCapMat = new T.MeshStandardMaterial({ color: '#6f4a33', roughness: 0.58 })
  const scrollBandMat = new T.MeshStandardMaterial({ color: '#395b63', roughness: 0.6 })

  // 1) 压干山茶瓣 — 茶案一角 (tea table top surface y = 0.600)
  const petal = new T.Group()
  petal.name = 'keepsake-petal'
  petal.position.set(-0.18, 0.601, 0.88)
  petal.rotation.y = 0.26
  const coaster = new T.Mesh(new T.BoxGeometry(0.086, 0.003, 0.062), paperMat)
  coaster.position.y = 0.0015
  petal.add(coaster)
  const mainPetal = new T.Mesh(new T.SphereGeometry(0.018, 12, 8), petalDeepMat)
  mainPetal.scale.set(1.15, 0.14, 0.92)
  mainPetal.position.set(-0.006, 0.005, 0.003)
  mainPetal.rotation.y = 0.4
  petal.add(mainPetal)
  const sidePetal = new T.Mesh(new T.SphereGeometry(0.015, 12, 8), petalSoftMat)
  sidePetal.scale.set(1.05, 0.13, 0.85)
  sidePetal.position.set(0.012, 0.006, -0.005)
  sidePetal.rotation.set(0.04, -0.65, -0.05)
  petal.add(sidePetal)
  const stamen = new T.Mesh(new T.SphereGeometry(0.0032, 8, 6), goldMat)
  stamen.position.set(0.002, 0.006, 0.001)
  petal.add(stamen)
  petal.visible = false
  tagKeepsake(petal, 'petal')
  root.add(petal)

  // 2) 青瓷池石 — 窗台 (south lattice windowsill top y = 0.861, z = -4.954)
  const pebble = new T.Group()
  pebble.name = 'keepsake-pebble'
  pebble.position.set(-3.02, 0.861, -4.91)
  pebble.rotation.y = -0.32
  const mainStone = new T.Mesh(new T.SphereGeometry(0.031, 14, 10), celadonMat)
  mainStone.scale.set(1.26, 0.54, 0.92)
  mainStone.position.set(0, 0.016, 0)
  pebble.add(mainStone)
  const tinyStone = new T.Mesh(new T.SphereGeometry(0.016, 10, 8), stoneMat)
  tinyStone.scale.set(1.18, 0.58, 0.86)
  tinyStone.position.set(0.044, 0.009, 0.016)
  tinyStone.rotation.y = 0.7
  pebble.add(tinyStone)
  pebble.visible = false
  tagKeepsake(pebble, 'pebble')
  root.add(pebble)

  // 3) 红绳折页笺 — 书案边 (studio desk top world y = 0.894)
  const bookmark = new T.Group()
  bookmark.name = 'keepsake-bookmark'
  bookmark.position.set(4.74, 0.894, -0.28)
  bookmark.rotation.y = -0.36
  const slip = new T.Mesh(new T.BoxGeometry(0.046, 0.004, 0.128), paperMat)
  slip.position.y = 0.002
  bookmark.add(slip)
  const foldLine = new T.Mesh(new T.BoxGeometry(0.044, 0.002, 0.046), petalSoftMat)
  foldLine.position.set(0, 0.0045, -0.028)
  bookmark.add(foldLine)
  const cord = new T.Mesh(new T.CylinderGeometry(0.0022, 0.0022, 0.072, 8), cordMat)
  cord.rotation.x = Math.PI / 2
  cord.rotation.z = 0.28
  cord.position.set(0.011, 0.003, -0.088)
  bookmark.add(cord)
  const bead = new T.Mesh(new T.SphereGeometry(0.0045, 8, 6), goldMat)
  bead.position.set(0.004, 0.0045, -0.056)
  bookmark.add(bead)
  bookmark.visible = false
  tagKeepsake(bookmark, 'bookmark')
  root.add(bookmark)

  // 4) 卷起的写生草稿 — 书案角 (studio desk corner world y = 0.894)
  const scroll = new T.Group()
  scroll.name = 'keepsake-scroll'
  scroll.position.set(4.76, 0.894, -2.78)
  scroll.rotation.y = 0.42
  const roll = new T.Mesh(new T.CylinderGeometry(0.019, 0.019, 0.21, 14), paperMat)
  roll.rotation.z = Math.PI / 2
  roll.position.y = 0.019
  scroll.add(roll)
  for (const s of [-1, 1]) {
    const cap = new T.Mesh(new T.CylinderGeometry(0.013, 0.013, 0.018, 12), woodCapMat)
    cap.rotation.z = Math.PI / 2
    cap.position.set(s * 0.112, 0.019, 0)
    scroll.add(cap)
  }
  const band = new T.Mesh(new T.CylinderGeometry(0.0205, 0.0205, 0.016, 14), scrollBandMat)
  band.rotation.z = Math.PI / 2
  band.position.y = 0.019
  scroll.add(band)
  scroll.visible = false
  tagKeepsake(scroll, 'scroll')
  root.add(scroll)

  // 5) 宣纸镇纸 — 书案左角 (studio desk left corner world y = 0.894)
  const inknote = new T.Group()
  inknote.name = 'keepsake-inknote'
  inknote.position.set(5.50, 0.894, -3.02)
  inknote.rotation.y = -0.18
  const noteSheet = new T.Mesh(new T.BoxGeometry(0.112, 0.004, 0.078), paperMat)
  noteSheet.position.y = 0.002
  inknote.add(noteSheet)
  const inkStrokeMark = new T.Mesh(new T.BoxGeometry(0.068, 0.0015, 0.011), new T.MeshStandardMaterial({ color: '#262b2e', roughness: 0.72 }))
  inkStrokeMark.position.set(0.008, 0.0045, 0.006)
  inkStrokeMark.rotation.y = 0.14
  inknote.add(inkStrokeMark)
  const weightBar = new T.Mesh(new T.BoxGeometry(0.022, 0.014, 0.094), woodCapMat)
  weightBar.position.set(-0.036, 0.009, 0)
  inknote.add(weightBar)
  const weightInlay = new T.Mesh(new T.BoxGeometry(0.008, 0.003, 0.074), goldMat)
  weightInlay.position.set(-0.036, 0.0165, 0)
  inknote.add(weightInlay)
  inknote.visible = false
  tagKeepsake(inknote, 'inknote')
  root.add(inknote)

  const nodes = { petal, pebble, bookmark, scroll, inknote }
  const targets = [petal, pebble, bookmark, scroll, inknote]

  function sync(keepsakeList) {
    const active = new Set(
      Array.isArray(keepsakeList)
        ? keepsakeList.map(item => (typeof item === 'string' ? item : item?.id)).filter(Boolean)
        : []
    )
    for (const [id, node] of Object.entries(nodes)) {
      node.visible = active.has(id)
    }
  }

  return { group: root, targets, sync }
}
