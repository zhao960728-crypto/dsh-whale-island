import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  strokeWidth,
  renderInkSegment,
  renderInkStroke,
  summarizeDrawing,
  createInkPad
} from '../lib/room/inkpad.js'

const FORBIDDEN = /\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|EventSource|postMessage)\b|document\.cookie/

function createMockCtx() {
  const ops = []
  return {
    ops,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    save() { ops.push(['save']) },
    restore() { ops.push(['restore']) },
    createLinearGradient() {
      return { addColorStop() {} }
    },
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h, this.fillStyle]) },
    beginPath() { ops.push(['beginPath']) },
    moveTo(x, y) { ops.push(['moveTo', x, y]) },
    lineTo(x, y) { ops.push(['lineTo', x, y]) },
    quadraticCurveTo(cx, cy, x, y) { ops.push(['quadraticCurveTo', cx, cy, x, y]) },
    arc(x, y, r) { ops.push(['arc', x, y, r]) },
    fill() { ops.push(['fill', this.fillStyle, this.globalAlpha]) },
    stroke() { ops.push(['stroke', this.strokeStyle, this.lineWidth, this.globalAlpha]) }
  }
}

function createMockCanvas(width = 360, height = 240) {
  const ctx = createMockCtx()
  const listeners = new Map()
  return {
    width,
    height,
    ctx,
    listeners,
    getContext(type) { return type === '2d' ? ctx : null },
    getBoundingClientRect() { return { left: 0, top: 0, width, height } },
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type, fn) {
      if (listeners.get(type) === fn) listeners.delete(type)
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    emit(type, evt) { listeners.get(type)?.(evt) }
  }
}

test('strokeWidth smoothly tapers from slow heavy ink to fast thin tip', () => {
  const slow = strokeWidth(0, 6)
  const mid = strokeWidth(1.2, 6)
  const fast = strokeWidth(5.0, 6)
  assert.ok(slow > mid && mid > fast)
  assert.ok(slow <= 9 && fast >= 1.5)
  assert.equal(strokeWidth(-1, 6), slow)
})

test('renderInkStroke draws dots and tapered strokes across light, dark, and cinnabar inks', () => {
  const ctx = createMockCtx()
  renderInkStroke(ctx, [{ x: 20, y: 30, t: 0 }], { ink: 'cinnabar' })
  assert.ok(ctx.ops.some(op => op[0] === 'arc'))
  assert.ok(ctx.ops.some(op => op[0] === 'fill' && op[1] === '#b23d2d'))

  const ctx2 = createMockCtx()
  renderInkStroke(ctx2, [
    { x: 10, y: 10, t: 0, p: 0.4 },
    { x: 30, y: 20, t: 40, p: 0.7 },
    { x: 120, y: 40, t: 55, p: 0.5 }
  ], { ink: 'light', baseWidth: 7 })
  assert.ok(ctx2.ops.some(op => op[0] === 'stroke'))
  assert.ok(ctx2.ops.some(op => op[0] === 'quadraticCurveTo'))
})

test('summarizeDrawing computes strokeCount, coverage, tone, and summary', () => {
  const empty = summarizeDrawing([])
  assert.deepEqual(empty.strokeCount, 0)
  assert.equal(empty.coverage, 0)
  assert.equal(empty.tone, 'empty')
  assert.match(empty.summary, /留白/)

  const sparse = summarizeDrawing([
    { ink: 'light', baseWidth: 6, points: [{ x: 10, y: 10, t: 0 }, { x: 40, y: 25, t: 40 }] }
  ])
  assert.equal(sparse.strokeCount, 1)
  assert.equal(sparse.tone, 'light')
  assert.ok(sparse.coverage > 0 && sparse.coverage < 0.08)

  const mixed = summarizeDrawing([
    { ink: 'dark', baseWidth: 8, points: [{ x: 10, y: 20, t: 0 }, { x: 200, y: 20, t: 300 }] },
    { ink: 'cinnabar', baseWidth: 6, points: [{ x: 20, y: 60, t: 0 }, { x: 180, y: 60, t: 250 }] }
  ])
  assert.equal(mixed.strokeCount, 2)
  assert.equal(mixed.tone, 'mixed')
  assert.match(mixed.summary, /2 笔/)
})

test('createInkPad handles incremental pointermove, undo, limits, clear, and dispose', () => {
  const canvas = createMockCanvas()
  const pad = createInkPad(canvas)
  assert.equal(pad.hasInk(), false)
  const initialFillRectCount = canvas.ctx.ops.filter(op => op[0] === 'fillRect').length
  assert.ok(initialFillRectCount > 0)

  assert.equal(pad.setInk('cinnabar'), 'cinnabar')
  canvas.emit('pointerdown', { pointerId: 1, button: 0, pointerType: 'pen', clientX: 24, clientY: 36, timeStamp: 100, pressure: 0.6 })
  canvas.emit('pointermove', { pointerId: 1, clientX: 60, clientY: 48, timeStamp: 130, pressure: 0.7 })
  canvas.emit('pointermove', { pointerId: 1, clientX: 110, clientY: 70, timeStamp: 155, pressure: 0.4 })
  canvas.emit('pointerup', { pointerId: 1, timeStamp: 170 })

  // Incremental pointermove must NOT trigger full-canvas fillRect redraws.
  assert.equal(canvas.ctx.ops.filter(op => op[0] === 'fillRect').length, initialFillRectCount)

  assert.equal(pad.hasInk(), true)
  const strokes = pad.getStrokes()
  assert.equal(strokes.length, 1)
  assert.equal(strokes[0].ink, 'cinnabar')
  assert.equal(strokes[0].points.length, 3)

  // Draw a second stroke and test undo()
  pad.setInk('dark')
  canvas.emit('pointerdown', { pointerId: 1, button: 0, pointerType: 'pen', clientX: 80, clientY: 90, timeStamp: 200 })
  canvas.emit('pointermove', { pointerId: 1, clientX: 120, clientY: 100, timeStamp: 220 })
  canvas.emit('pointerup', { pointerId: 1, timeStamp: 240 })
  assert.equal(pad.getStrokes().length, 2)

  assert.equal(pad.undo(), true)
  assert.equal(pad.getStrokes().length, 1)
  assert.equal(pad.undo(), true)
  assert.equal(pad.hasInk(), false)
  assert.equal(pad.undo(), false)

  // Verify lostpointercapture cleanly ends the active stroke without leaving sticky drawing
  canvas.emit('pointerdown', { pointerId: 4, button: 0, clientX: 30, clientY: 40, timeStamp: 260 })
  canvas.emit('pointermove', { pointerId: 4, clientX: 50, clientY: 55, timeStamp: 275 })
  assert.equal(pad.getStrokes()[0].points.length, 2)
  canvas.emit('lostpointercapture', { pointerId: 4 })
  canvas.emit('pointermove', { pointerId: 4, clientX: 90, clientY: 85, timeStamp: 295 })
  assert.equal(pad.getStrokes()[0].points.length, 2)
  assert.equal(pad.undo(), true)

  // Verify single-stroke point cap (600) and total stroke cap (120)
  canvas.emit('pointerdown', { pointerId: 2, button: 0, clientX: 10, clientY: 10, timeStamp: 300 })
  for (let i = 1; i <= 650; i++) {
    canvas.emit('pointermove', { pointerId: 2, clientX: 10 + (i % 300) * 3, clientY: 10 + Math.floor(i / 300) * 5, timeStamp: 300 + i * 10 })
  }
  canvas.emit('pointerup', { pointerId: 2, timeStamp: 7000 })
  assert.equal(pad.getStrokes()[0].points.length, 600)

  for (let s = 1; s < 130; s++) {
    canvas.emit('pointerdown', { pointerId: 3, button: 0, clientX: 20, clientY: 20, timeStamp: 8000 + s * 20 })
    canvas.emit('pointerup', { pointerId: 3, timeStamp: 8010 + s * 20 })
  }
  assert.equal(pad.getStrokes().length, 120)

  // Verify renderInkSegment direct export
  const segCtx = createMockCtx()
  renderInkSegment(segCtx, { x: 0, y: 0, t: 0 }, { x: 10, y: 10, t: 16 }, { x: 25, y: 15, t: 32 }, { ink: 'dark' })
  assert.ok(segCtx.ops.some(op => op[0] === 'quadraticCurveTo'))

  pad.clear()
  assert.equal(pad.hasInk(), false)
  assert.equal(pad.getStrokes().length, 0)

  pad.dispose()
  assert.equal(canvas.listeners.size, 0)
})

test('inkpad.js complies with build.test.js static constraints', async () => {
  const src = await readFile(new URL('../lib/room/inkpad.js', import.meta.url), 'utf8')
  assert.ok(!FORBIDDEN.test(src), 'inkpad.js contains forbidden browser/network API')
})
