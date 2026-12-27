// Pure JS Canvas 2D inkpad with O(1) incremental stroke rendering,
// velocity-sensitive brush tapering, Xuan-paper micro-bleed, and flying-white texture.

const MAX_POINTS_PER_STROKE = 600
const MAX_STROKES = 120

const INKS = {
  dark: {
    core: '#1f2326',
    halo: 'rgba(31, 35, 38, 0.14)',
    dry: 'rgba(31, 35, 38, 0.48)',
    alpha: 0.92
  },
  light: {
    core: '#6b7578',
    halo: 'rgba(107, 117, 120, 0.12)',
    dry: 'rgba(107, 117, 120, 0.36)',
    alpha: 0.64
  },
  cinnabar: {
    core: '#b23d2d',
    halo: 'rgba(178, 61, 45, 0.15)',
    dry: 'rgba(178, 61, 45, 0.46)',
    alpha: 0.88
  }
}

export function strokeWidth(velocity, baseWidth = 6) {
  const base = Number.isFinite(baseWidth) && baseWidth > 0 ? baseWidth : 6
  const v = Number.isFinite(velocity) && velocity > 0 ? velocity : 0
  const minW = base * 0.28
  const maxW = base * 1.45
  const factor = 1 / (1 + Math.pow(v / 1.2, 1.25))
  return minW + (maxW - minW) * factor
}

function normalizePoint(pt, index) {
  if (Array.isArray(pt)) {
    return { x: Number(pt[0]) || 0, y: Number(pt[1]) || 0, t: index * 16, p: 0.5 }
  }
  return {
    x: Number(pt?.x) || 0,
    y: Number(pt?.y) || 0,
    t: Number.isFinite(pt?.t) ? pt.t : index * 16,
    p: Number.isFinite(pt?.p) ? Math.max(0.05, Math.min(1, pt.p)) : 0.5
  }
}

function resolveInk(tone) {
  return Object.hasOwn(INKS, tone) ? tone : 'dark'
}

function drawInkDot(ctx, pt, palette, baseWidth, bleed) {
  const r = strokeWidth(0, baseWidth) * (0.45 + 0.35 * pt.p)
  if (bleed) {
    ctx.globalAlpha = 0.75
    ctx.fillStyle = palette.halo
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, r * 1.45, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = palette.alpha
  ctx.fillStyle = palette.core
  ctx.beginPath()
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2)
  ctx.fill()
}

function drawSegmentPass(ctx, prevPrev, prev, curr, palette, w, vel, bleed) {
  const mx = (prev.x + curr.x) * 0.5
  const my = (prev.y + curr.y) * 0.5

  if (bleed) {
    ctx.strokeStyle = palette.halo
    ctx.globalAlpha = 1
    ctx.lineWidth = w * 1.48
    ctx.beginPath()
    if (prevPrev) {
      const pmx = (prevPrev.x + prev.x) * 0.5
      const pmy = (prevPrev.y + prev.y) * 0.5
      ctx.moveTo(pmx, pmy)
      ctx.quadraticCurveTo(prev.x, prev.y, mx, my)
    } else {
      ctx.moveTo(prev.x, prev.y)
      ctx.quadraticCurveTo(prev.x, prev.y, mx, my)
    }
    ctx.lineTo(curr.x, curr.y)
    ctx.stroke()
  }

  const fast = vel > 1.75
  ctx.strokeStyle = fast ? palette.dry : palette.core
  ctx.globalAlpha = fast ? palette.alpha * 0.72 : palette.alpha
  ctx.lineWidth = w
  ctx.beginPath()
  if (prevPrev) {
    const pmx = (prevPrev.x + prev.x) * 0.5
    const pmy = (prevPrev.y + prev.y) * 0.5
    ctx.moveTo(pmx, pmy)
    ctx.quadraticCurveTo(prev.x, prev.y, curr.x, curr.y)
  } else {
    ctx.moveTo(prev.x, prev.y)
    ctx.lineTo(curr.x, curr.y)
  }
  ctx.stroke()

  if (fast && w > 2.2) {
    const dx = curr.x - prev.x
    const dy = curr.y - prev.y
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const off = w * 0.28
    ctx.strokeStyle = '#f3ead6'
    ctx.globalAlpha = 0.34
    ctx.lineWidth = Math.max(0.8, w * 0.22)
    ctx.beginPath()
    ctx.moveTo(prev.x + nx * off, prev.y + ny * off)
    ctx.lineTo(curr.x + nx * off, curr.y + ny * off)
    ctx.stroke()
  }
}

export function renderInkSegment(ctx, prevPrev, prev, curr, options = {}) {
  if (!ctx || !curr) return
  const inkKey = resolveInk(options.ink ?? options.tone)
  const palette = INKS[inkKey]
  const baseWidth = Number.isFinite(options.baseWidth) && options.baseWidth > 0 ? options.baseWidth : 6
  const bleed = options.bleed !== false
  const c = normalizePoint(curr, 2)

  ctx.save?.()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (!prev) {
    drawInkDot(ctx, c, palette, baseWidth, bleed)
    ctx.restore?.()
    return
  }

  const p = normalizePoint(prev, 1)
  const pp = prevPrev ? normalizePoint(prevPrev, 0) : null
  const dx = c.x - p.x
  const dy = c.y - p.y
  const dt = Math.max(1, c.t - p.t)
  const vel = Number.isFinite(options.velocity) ? options.velocity : Math.hypot(dx, dy) / dt
  const prevW = Number.isFinite(options.prevWidth)
    ? options.prevWidth
    : strokeWidth(vel, baseWidth) * (0.72 + 0.56 * p.p)
  const currW = Number.isFinite(options.currWidth)
    ? options.currWidth
    : strokeWidth(vel, baseWidth) * (0.72 + 0.56 * c.p)
  const w = (prevW + currW) * 0.5

  drawSegmentPass(ctx, pp, p, c, palette, w, vel, bleed)
  ctx.restore?.()
}

export function renderInkStroke(ctx, points, options = {}) {
  if (!ctx || !Array.isArray(points) || !points.length) return
  const inkKey = resolveInk(options.ink ?? options.tone)
  const palette = INKS[inkKey]
  const baseWidth = Number.isFinite(options.baseWidth) && options.baseWidth > 0 ? options.baseWidth : 6
  const bleed = options.bleed !== false
  const pts = points.map(normalizePoint)

  ctx.save?.()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (pts.length === 1) {
    drawInkDot(ctx, pts[0], palette, baseWidth, bleed)
    ctx.restore?.()
    return
  }

  const widths = []
  const vels = []
  let smoothVel = 0
  for (let i = 0; i < pts.length; i++) {
    let instVel = 0
    if (i > 0) {
      const dx = pts[i].x - pts[i - 1].x
      const dy = pts[i].y - pts[i - 1].y
      const dt = Math.max(1, pts[i].t - pts[i - 1].t)
      instVel = Math.hypot(dx, dy) / dt
    }
    smoothVel = i === 0 ? instVel : smoothVel * 0.62 + instVel * 0.38
    vels.push(smoothVel)
    const progress = pts.length > 1 ? i / (pts.length - 1) : 0.5
    const entryTaper = Math.min(1, progress / 0.12)
    const exitTaper = Math.min(1, (1 - progress) / 0.16)
    const taper = 0.38 + 0.62 * Math.min(entryTaper, exitTaper)
    const pressure = 0.72 + 0.56 * pts[i].p
    widths.push(strokeWidth(smoothVel, baseWidth) * taper * pressure)
  }

  for (let i = 1; i < pts.length; i++) {
    const w = (widths[i - 1] + widths[i]) * 0.5
    drawSegmentPass(ctx, i >= 2 ? pts[i - 2] : null, pts[i - 1], pts[i], palette, w, vels[i], bleed)
  }

  ctx.restore?.()
}

export function summarizeDrawing(strokes, bounds = {}) {
  const list = Array.isArray(strokes) ? strokes : []
  const valid = list.filter(s => {
    const pts = Array.isArray(s) ? s : s?.points
    return Array.isArray(pts) && pts.length > 0
  })

  if (!valid.length) {
    return {
      strokeCount: 0,
      coverage: 0,
      tone: 'empty',
      summary: '素纸未落墨，留白整张。'
    }
  }

  const width = Number.isFinite(bounds.width) && bounds.width > 0 ? bounds.width : 360
  const height = Number.isFinite(bounds.height) && bounds.height > 0 ? bounds.height : 240
  const area = width * height
  const toneScores = { dark: 0, light: 0, cinnabar: 0 }
  let inkArea = 0

  for (const raw of valid) {
    const pts = (Array.isArray(raw) ? raw : raw.points).map(normalizePoint)
    const ink = resolveInk(Array.isArray(raw) ? 'dark' : raw.ink)
    const baseW = (!Array.isArray(raw) && Number.isFinite(raw.baseWidth) && raw.baseWidth > 0) ? raw.baseWidth : 6
    let strokeLen = 0
    if (pts.length === 1) {
      const r = strokeWidth(0, baseW)
      inkArea += Math.PI * r * r
      toneScores[ink] += baseW * 2
    } else {
      for (let i = 1; i < pts.length; i++) {
        const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
        const dt = Math.max(1, pts[i].t - pts[i - 1].t)
        const w = strokeWidth(seg / dt, baseW)
        strokeLen += seg
        inkArea += seg * w
      }
      toneScores[ink] += Math.max(baseW, strokeLen)
    }
  }

  const coverage = Math.min(1, Math.round((inkArea / area) * 1000) / 1000)
  const totalScore = toneScores.dark + toneScores.light + toneScores.cinnabar || 1
  const activeTones = Object.entries(toneScores)
    .filter(([, score]) => score / totalScore >= 0.18)
    .sort((a, b) => b[1] - a[1])

  let tone = activeTones[0]?.[0] || 'dark'
  if (activeTones.length >= 2) tone = 'mixed'

  const toneText = {
    dark: '墨色沉稳',
    light: '淡墨清润',
    cinnabar: '朱色点染',
    mixed: '墨分浓淡'
  }[tone]

  let summary
  if (valid.length <= 2 && coverage < 0.08) {
    summary = `${toneText}，寥寥 ${valid.length} 笔，留白很宽。`
  } else if (coverage < 0.08) {
    summary = `${toneText}，共 ${valid.length} 笔，疏朗留白，气韵清简。`
  } else if (coverage <= 0.32) {
    summary = `${toneText}，共 ${valid.length} 笔，虚实有度，留白恰好。`
  } else {
    summary = `${toneText}，共 ${valid.length} 笔，落墨充实饱满。`
  }

  return {
    strokeCount: valid.length,
    coverage,
    tone,
    summary
  }
}

function paintXuanPaper(ctx, w, h) {
  if (!ctx) return
  ctx.save?.()
  if (typeof ctx.createLinearGradient === 'function') {
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#f6eed9')
    g.addColorStop(0.55, '#f1e6cc')
    g.addColorStop(1, '#eadcbf')
    ctx.fillStyle = g
  } else {
    ctx.fillStyle = '#f1e6cc'
  }
  ctx.fillRect?.(0, 0, w, h)

  // Subtle deterministic paper fibers
  ctx.fillStyle = 'rgba(138, 114, 82, 0.07)'
  let seed = 6174
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 42; i++) {
    const x = next() * w
    const y = next() * h
    const len = 6 + next() * 16
    ctx.fillRect?.(x, y, len, 1)
  }
  ctx.restore?.()
}

export function createInkPad(canvas) {
  const ctx = canvas?.getContext?.('2d') ?? null
  let currentInk = 'dark'
  let active = false
  let activePointerId = null
  let currentStroke = null
  let smoothVel = 0
  let lastWidth = 0
  const strokes = []

  const dims = () => ({
    width: Number(canvas?.width) || 360,
    height: Number(canvas?.height) || 240
  })

  function drawBase() {
    const { width, height } = dims()
    paintXuanPaper(ctx, width, height)
  }

  function redrawAll() {
    drawBase()
    for (const stroke of strokes) {
      renderInkStroke(ctx, stroke.points, { ink: stroke.ink, baseWidth: stroke.baseWidth })
    }
  }

  function toPoint(e) {
    const { width, height } = dims()
    const rect = canvas?.getBoundingClientRect?.()
    const scaleX = rect && rect.width > 0 ? width / rect.width : 1
    const scaleY = rect && rect.height > 0 ? height / rect.height : 1
    const left = rect?.left ?? 0
    const top = rect?.top ?? 0
    const clientX = Number.isFinite(e?.clientX) ? e.clientX : Number(e?.offsetX ?? 0)
    const clientY = Number.isFinite(e?.clientY) ? e.clientY : Number(e?.offsetY ?? 0)
    const x = (clientX - left) * scaleX
    const y = (clientY - top) * scaleY
    const t = Number.isFinite(e?.timeStamp) && e.timeStamp > 0 ? e.timeStamp : Date.now()
    const p = Number.isFinite(e?.pressure) && e.pressure > 0 ? e.pressure : 0.5
    return { x, y, t, p }
  }

  function onPointerDown(e) {
    if (e?.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return
    if (strokes.length >= MAX_STROKES) return
    active = true
    activePointerId = e?.pointerId ?? null
    if (activePointerId !== null) canvas?.setPointerCapture?.(activePointerId)
    const baseWidth = currentInk === 'light' ? 7 : currentInk === 'cinnabar' ? 5.2 : 6
    const pt = toPoint(e)
    currentStroke = { ink: currentInk, baseWidth, points: [pt] }
    strokes.push(currentStroke)
    smoothVel = 0
    lastWidth = strokeWidth(0, baseWidth) * 0.45 * (0.72 + 0.56 * pt.p)
    renderInkSegment(ctx, null, null, pt, { ink: currentInk, baseWidth })
  }

  function onPointerMove(e) {
    if (!active || !currentStroke) return
    if (activePointerId !== null && e?.pointerId !== undefined && e.pointerId !== activePointerId) return
    if (currentStroke.points.length >= MAX_POINTS_PER_STROKE) return
    const pt = toPoint(e)
    const pts = currentStroke.points
    const prev = pts.at(-1)
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return
    const prevPrev = pts.length >= 2 ? pts.at(-2) : null
    const dx = pt.x - prev.x
    const dy = pt.y - prev.y
    const dt = Math.max(1, pt.t - prev.t)
    const instVel = Math.hypot(dx, dy) / dt
    smoothVel = pts.length <= 1 ? instVel : smoothVel * 0.62 + instVel * 0.38
    const currWidth = strokeWidth(smoothVel, currentStroke.baseWidth) * (0.72 + 0.56 * pt.p)
    pts.push(pt)
    renderInkSegment(ctx, prevPrev, prev, pt, {
      ink: currentStroke.ink,
      baseWidth: currentStroke.baseWidth,
      prevWidth: lastWidth,
      currWidth,
      velocity: smoothVel
    })
    lastWidth = currWidth
  }

  function finishStroke(e) {
    if (!active) return
    if (activePointerId !== null && e?.pointerId !== undefined && e.pointerId !== activePointerId) return
    if (activePointerId !== null) canvas?.releasePointerCapture?.(activePointerId)
    active = false
    activePointerId = null
    currentStroke = null
  }

  drawBase()
  canvas?.addEventListener?.('pointerdown', onPointerDown)
  canvas?.addEventListener?.('pointermove', onPointerMove)
  canvas?.addEventListener?.('pointerup', finishStroke)
  canvas?.addEventListener?.('pointercancel', finishStroke)
  canvas?.addEventListener?.('lostpointercapture', finishStroke)

  return {
    setInk(tone) {
      currentInk = resolveInk(tone)
      return currentInk
    },
    clear() {
      strokes.length = 0
      active = false
      activePointerId = null
      currentStroke = null
      smoothVel = 0
      lastWidth = 0
      drawBase()
    },
    undo() {
      if (!strokes.length) return false
      strokes.pop()
      active = false
      activePointerId = null
      currentStroke = null
      smoothVel = 0
      lastWidth = 0
      redrawAll()
      return true
    },
    getStrokes() {
      return strokes.map(s => ({
        ink: s.ink,
        baseWidth: s.baseWidth,
        points: s.points.map(pt => ({ ...pt }))
      }))
    },
    summarize() {
      return summarizeDrawing(strokes, dims())
    },
    hasInk() {
      return strokes.length > 0
    },
    dispose() {
      canvas?.removeEventListener?.('pointerdown', onPointerDown)
      canvas?.removeEventListener?.('pointermove', onPointerMove)
      canvas?.removeEventListener?.('pointerup', finishStroke)
      canvas?.removeEventListener?.('pointercancel', finishStroke)
      canvas?.removeEventListener?.('lostpointercapture', finishStroke)
    }
  }
}
