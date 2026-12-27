// Pure JS courtyard gallery helper, postcard colophon stamping, and UTF-8 backup chunking.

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

const FISH_NAMES = {
  redcap: '白底红斑锦鲤',
  gold: '金色锦鲤',
  orange: '橘白相间锦鲤'
}

const encoder = new TextEncoder()
const utf8Bytes = str => encoder.encode(str).length

function formatDate(ts) {
  if (!Number.isSafeInteger(ts) || ts < 0) return ''
  const d = new Date(ts + 8 * 3600000)
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
}

export function buildGallery(notebook, mind) {
  const cards = Array.isArray(notebook?.cards) ? notebook.cards : []
  if (!cards.length) return []

  const sorted = cards
    .filter(c => c && typeof c === 'object')
    .slice()
    .sort((a, b) => ((b.at ?? 0) - (a.at ?? 0)) || ((b.observed ?? 0) - (a.observed ?? 0)))
    .slice(0, 12)

  return sorted.map((card, index) => {
    const motif = card.motif || 'pond'
    const style = card.style || 'open'
    const fish = card.fish ?? null
    const ts = card.at ?? card.observed ?? 0
    return {
      index,
      at: card.at ?? 0,
      observed: card.observed ?? 0,
      motif,
      motifName: MOTIF_NAMES[motif] || '水院',
      style,
      styleName: STYLE_NAMES[style] || '水院构图',
      fish,
      fishName: fish ? (FISH_NAMES[fish] || '锦鲤') : '',
      dateText: formatDate(ts),
      card
    }
  })
}

export function stampPostcardCanvas(
  sourceCanvas,
  { title = '听雨斋', term = '', houLabel = '', dateText = '' } = {}
) {
  if (typeof document === 'undefined' || typeof document?.createElement !== 'function') return null
  const srcW = Number(sourceCanvas?.width) || 0
  const srcH = Number(sourceCanvas?.height) || 0
  if (!sourceCanvas || srcW <= 0 || srcH <= 0) return null

  const targetW = Math.min(1600, Math.round(srcW))
  const targetH = Math.max(1, Math.round(srcH * (targetW / srcW)))
  const out = document.createElement('canvas')
  if (!out) return null
  out.width = targetW
  out.height = targetH

  const ctx = out.getContext?.('2d')
  if (!ctx) return null

  ctx.save?.()
  ctx.drawImage?.(sourceCanvas, 0, 0, targetW, targetH)

  const scale = Math.max(0.5, targetW / 768)
  const pad = Math.round(18 * scale)
  const sealSize = Math.max(14, Math.round(20 * scale))
  const sealX = pad
  const sealY = targetH - pad - sealSize

  // Small cinnabar square seal「屿」
  ctx.fillStyle = 'rgba(171, 51, 38, 0.86)'
  ctx.fillRect?.(sealX, sealY, sealSize, sealSize)
  ctx.strokeStyle = 'rgba(246, 238, 217, 0.65)'
  ctx.lineWidth = Math.max(1, scale)
  ctx.strokeRect?.(sealX + 1, sealY + 1, sealSize - 2, sealSize - 2)

  ctx.fillStyle = '#f6eed9'
  ctx.font = `bold ${Math.max(10, Math.round(12 * scale))}px "STKaiti","KaiTi","SimSun",serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText?.('屿', sealX + sealSize * 0.5, sealY + sealSize * 0.52)

  // Pale Xuan-paper small regular-script colophon beside the seal
  const seasonPart = [term, houLabel].filter(Boolean).join(' ')
  const caption = [title, seasonPart, dateText].filter(Boolean).join(' · ')
  if (caption) {
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.font = `${Math.max(11, Math.round(13 * scale))}px "STKaiti","KaiTi","SimSun",serif`
    ctx.shadowColor = 'rgba(20, 28, 30, 0.45)'
    ctx.shadowBlur = Math.round(3 * scale)
    ctx.fillStyle = 'rgba(246, 238, 217, 0.88)'
    ctx.fillText?.(caption, sealX + sealSize + Math.round(9 * scale), sealY + sealSize * 0.52)
  }

  ctx.restore?.()
  return out
}

function trimStringToFit(baseObj, field, value, maxBytes) {
  const chars = Array.from(String(value || ''))
  let lo = 0
  let hi = chars.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    baseObj[field] = chars.slice(0, mid).join('')
    if (utf8Bytes(JSON.stringify(baseObj)) <= maxBytes) lo = mid
    else hi = mid - 1
  }
  baseObj[field] = chars.slice(0, lo).join('')
  return baseObj
}

function fitSingleItem(kind, item, maxBytes) {
  const single = kind === 'entry'
    ? { schema: 1, entries: [item], reflections: [] }
    : { schema: 1, entries: [], reflections: [item] }
  if (utf8Bytes(JSON.stringify(single)) <= maxBytes) return item

  const clone = { ...item }
  if (kind === 'entry') {
    const testWrap = { schema: 1, entries: [clone], reflections: [] }
    if (clone.replyText !== undefined) {
      trimStringToFit(clone, 'replyText', clone.replyText, Math.max(64, maxBytes - 180))
      if (utf8Bytes(JSON.stringify(testWrap)) <= maxBytes) return clone
    }
    if (clone.userText !== undefined) {
      trimStringToFit(clone, 'userText', clone.userText, Math.max(64, maxBytes - 180))
    }
    // Final guarantee against envelope overhead
    while (utf8Bytes(JSON.stringify({ schema: 1, entries: [clone], reflections: [] })) > maxBytes) {
      if (clone.replyText && clone.replyText.length > 0) clone.replyText = clone.replyText.slice(0, -1)
      else if (clone.userText && clone.userText.length > 0) clone.userText = clone.userText.slice(0, -1)
      else break
    }
    return clone
  }

  if (clone.summary !== undefined) {
    while (utf8Bytes(JSON.stringify({ schema: 1, entries: [], reflections: [clone] })) > maxBytes && clone.summary.length > 0) {
      clone.summary = clone.summary.slice(0, -1)
    }
  }
  return clone
}

export function chunkBackupForImport(backup, maxBytes = 2800) {
  if (!backup || typeof backup !== 'object') return []
  const entries = Array.isArray(backup.entries) ? backup.entries : []
  const reflections = Array.isArray(backup.reflections) ? backup.reflections : []
  if (!entries.length && !reflections.length) return []

  const limit = Math.max(180, Number.isFinite(maxBytes) ? Math.floor(maxBytes) : 2800)
  const chunks = []
  let current = { schema: 1, entries: [], reflections: [] }

  const flush = () => {
    if (current.entries.length || current.reflections.length) {
      chunks.push(current)
      current = { schema: 1, entries: [], reflections: [] }
    }
  }

  const pushItem = (kind, rawItem) => {
    if (!rawItem || typeof rawItem !== 'object') return
    const item = fitSingleItem(kind, rawItem, limit)
    const target = kind === 'entry' ? current.entries : current.reflections
    target.push(item)
    if (utf8Bytes(JSON.stringify(current)) <= limit) return
    target.pop()
    flush()
    const nextTarget = kind === 'entry' ? current.entries : current.reflections
    nextTarget.push(item)
    if (utf8Bytes(JSON.stringify(current)) > limit) {
      nextTarget.pop()
    }
  }

  for (const r of reflections) pushItem('reflection', r)
  for (const e of entries) pushItem('entry', e)
  flush()

  return chunks
}
