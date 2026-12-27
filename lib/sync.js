import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { activitiesToRemember, dayAt, validLife } from './room/life.js'
import { partOfDay, validInterests } from './room/interests.js'
import { validNotebook } from './room/notebook.js'
import { emptyCharacter, readCharacter, validCharacter } from './room/character.js'
import { validLeisure } from './room/leisure.js'

const MAX_SYNC_FILE_BYTES = 2 * 1024 * 1024

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function canonicalSort(value) {
  if (Array.isArray(value)) return value.map(canonicalSort)
  if (isPlainObject(value)) {
    const out = {}
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalSort(value[key])
    }
    return out
  }
  return value
}

export function computeChecksum(payload) {
  const { checksum: _ignored, ...rest } = payload
  return createHash('sha256').update(JSON.stringify(canonicalSort(rest))).digest('hex')
}

function pickNewer(a, b, tieKey) {
  if (!a) return b ?? null
  if (!b) return a
  if (a.at !== b.at) return a.at > b.at ? a : b
  return tieKey(a) >= tieKey(b) ? a : b
}

function mergeDays(aDays, bDays) {
  const byDay = new Map()
  for (const d of [...aDays, ...bDays]) {
    const prev = byDay.get(d.day)
    if (!prev) {
      byDay.set(d.day, {
        day: d.day,
        shared: activitiesToRemember.filter(k => d.shared.includes(k)),
        after: d.after,
        rain: d.rain,
      })
    } else {
      const union = new Set([...prev.shared, ...d.shared])
      const after =
        prev.after === d.after
          ? prev.after
          : !prev.after
            ? d.after
            : !d.after
              ? prev.after
              : prev.after > d.after
                ? prev.after
                : d.after
      byDay.set(d.day, {
        day: d.day,
        shared: activitiesToRemember.filter(k => union.has(k)),
        after,
        rain: Boolean(prev.rain || d.rain),
      })
    }
  }
  return [...byDay.values()].sort((a, b) => a.day - b.day).slice(-42)
}

function mergeJournal(aList, bList, since) {
  const byKey = new Map()
  for (const item of [...aList, ...bList]) {
    if (item.at < since) continue
    const key = `${item.topic}:${dayAt(item.at)}`
    const prev = byKey.get(key)
    if (!prev) {
      byKey.set(key, structuredClone(item))
      continue
    }
    const winner =
      item.at > prev.at || (item.at === prev.at && item.motif >= prev.motif) ? item : prev
    const loser = winner === item ? prev : item

    const combinedTimes = [...new Set([...prev.times, ...item.times])]
      .filter(t => t <= winner.at && dayAt(t) === dayAt(winner.at))
      .sort((x, y) => x - y)
    const times = []
    const seenParts = new Set()
    for (const t of combinedTimes) {
      const p = partOfDay(t)
      if (!seenParts.has(p)) {
        seenParts.add(p)
        times.push(t)
      }
      if (times.length >= 3) break
    }
    if (!times.length) times.push(winner.at)

    const merged = {
      topic: winner.topic,
      motif: winner.motif,
      at: winner.at,
      times,
      kind: winner.kind,
      observed: winner.observed,
    }
    if (winner.topic === 'paint') {
      const subs = [...new Set([...(loser.subjects || []), ...(winner.subjects || [])])].filter(
        s => s !== winner.motif
      )
      subs.push(winner.motif)
      merged.subjects = subs
    }
    if (winner.topic === 'roam') {
      const choices = [prev.choice, item.choice].filter(
        c => c && c.at >= since && c.at <= winner.at && dayAt(c.at) === dayAt(winner.at)
      )
      choices.sort((x, y) => x.at - y.at || (x.kind < y.kind ? -1 : 1))
      merged.choice = choices[0] ?? null
    }
    byKey.set(key, merged)
  }

  const perTopic = new Map()
  for (const entry of byKey.values()) {
    if (!perTopic.has(entry.topic)) perTopic.set(entry.topic, [])
    perTopic.get(entry.topic).push(entry)
  }
  const kept = []
  for (const list of perTopic.values()) {
    list.sort((a, b) => a.at - b.at)
    kept.push(...list.slice(-8))
  }
  kept.sort((a, b) => a.at - b.at || a.topic.localeCompare(b.topic))
  return kept
}

function mergeNotebook(aBook, bBook) {
  const sightByDay = new Map()
  for (const s of [...aBook.sightings, ...bBook.sightings]) {
    const d = dayAt(s.at)
    const prev = sightByDay.get(d)
    if (!prev || s.at > prev.at || (s.at === prev.at && s.fish > prev.fish)) {
      sightByDay.set(d, structuredClone(s))
    }
  }
  const sightings = [...sightByDay.values()].sort((a, b) => a.at - b.at).slice(-12)

  const cardByKey = new Map()
  for (const c of [...aBook.cards, ...bBook.cards]) {
    const key = `${c.at}:${c.observed}:${c.motif}`
    const prev = cardByKey.get(key)
    if (!prev || c.style > prev.style) {
      cardByKey.set(key, structuredClone(c))
    }
  }
  const cards = [...cardByKey.values()]
    .sort((a, b) => a.at - b.at || a.observed - b.observed || a.motif.localeCompare(b.motif))
    .slice(-12)

  return { schema: 1, sightings, cards }
}

function mergeLeisure(aLeisure, bLeisure, since) {
  const byAt = new Map()
  for (const d of [...aLeisure.days, ...bLeisure.days]) {
    if (d.from < since) continue
    const prev = byAt.get(d.at)
    if (!prev || d.cue > prev.cue) {
      byAt.set(d.at, structuredClone(d))
    }
  }
  const sorted = [...byAt.values()].sort((a, b) => a.at - b.at || a.from - b.from)
  const valid = []
  for (const item of sorted) {
    const last = valid.at(-1)
    if (!last || dayAt(item.from) - dayAt(last.at) >= 2) {
      valid.push(item)
    }
  }
  return { schema: 1, since, days: valid.slice(-12) }
}

/**
 * Commutative, idempotent CRDT merge for two room snapshots.
 */
export function mergeRoomSnapshots(local, incoming) {
  const since = Math.max(local.mind.since, incoming.mind.since)
  const version = Math.max(local.state.version, incoming.state.version)
  const edit = Math.min(version, Math.max(local.state.edit, incoming.state.edit))

  const state = {
    schema: 1,
    version,
    edit,
    book: structuredClone(
      pickNewer(local.state.book, incoming.state.book, x => `${x.page}:${x.stop ?? ''}`)
    ),
    last: structuredClone(
      pickNewer(local.state.last, incoming.state.last, x => `${x.kind}:${x.sky}`)
    ),
    own: structuredClone(
      pickNewer(local.state.own, incoming.state.own, x => `${x.kind}:${x.sky}`)
    ),
    days: mergeDays(local.state.days, incoming.state.days),
  }

  const ideas = [local.mind.idea, incoming.mind.idea].filter(i => i && i.at >= since)
  const idea = ideas.length
    ? structuredClone(
        ideas.reduce((a, b) => pickNewer(a, b, x => `${x.topic}:${x.motif}`))
      )
    : null

  const mind = {
    schema: 1,
    idea,
    journal: mergeJournal(local.mind.journal, incoming.mind.journal, since),
    watered: Math.max(local.mind.watered, incoming.mind.watered),
    since,
  }

  const notebook = mergeNotebook(local.notebook, incoming.notebook)
  const leisure = mergeLeisure(local.leisure, incoming.leisure, since)
  const character = readCharacter(null, mind, notebook)

  return { state, mind, notebook, character, leisure, hope: null, draft: null }
}

/**
 * Export a sanitized sync bundle containing room snapshot + letters backup + SHA-256 checksum.
 */
export function exportSyncBundle({ archive, memory, clock = Date.now, deviceId = 'whale-island' } = {}) {
  const snap = archive.snapshot()
  const letters = memory.exportBackup()
  const safeDevice = String(deviceId || 'whale-island').replace(/\s+/g, '-').slice(0, 64)
  const payload = {
    schema: 1,
    kind: 'whale-sync',
    exportedAt: clock(),
    deviceId: safeDevice,
    room: {
      state: snap.state,
      mind: snap.mind,
      notebook: snap.notebook,
      character: snap.character,
      leisure: snap.leisure,
    },
    letters,
  }
  return { ...payload, checksum: computeChecksum(payload) }
}

function invalidSync(msg = 'invalid-sync') {
  const err = new TypeError(msg)
  err.code = 'INVALID_SYNC'
  return err
}

function validateRoomPart(room) {
  if (!isPlainObject(room)) throw invalidSync()
  if (!validLife(room.state) || !validInterests(room.mind) || !validNotebook(room.notebook)) {
    throw invalidSync()
  }
  if (!validCharacter(room.character) || room.character.since !== room.mind.since) {
    throw invalidSync()
  }
  if (!validLeisure(room.leisure) || room.leisure.since !== room.mind.since) {
    throw invalidSync()
  }
}

/**
 * Validate and merge an incoming sync bundle (full or partial chunk) into local archive & memory.
 */
export function mergeSyncBundle({ archive, memory, bundle } = {}) {
  if (!isPlainObject(bundle) || bundle.schema !== 1 || bundle.kind !== 'whale-sync') {
    throw invalidSync()
  }
  const allowed = ['schema', 'kind', 'exportedAt', 'deviceId', 'checksum', 'room', 'letters']
  if (!Object.keys(bundle).every(k => allowed.includes(k))) {
    throw invalidSync()
  }
  if (bundle.checksum !== undefined) {
    if (typeof bundle.checksum !== 'string' || bundle.checksum !== computeChecksum(bundle)) {
      throw invalidSync('checksum-mismatch')
    }
  }
  if (bundle.room === undefined && bundle.letters === undefined) {
    throw invalidSync()
  }

  let roomChanged = false
  if (bundle.room !== undefined) {
    validateRoomPart(bundle.room)
    const local = archive.snapshot()
    const merged = mergeRoomSnapshots(local, bundle.room)
    roomChanged = archive.mergeSnapshot(merged).changed
  }

  let importedEntries = 0
  let importedReflections = 0
  let skipped = 0
  if (bundle.letters !== undefined) {
    try {
      const res = memory.importBackup(bundle.letters)
      importedEntries = res.importedEntries
      importedReflections = res.importedReflections
      skipped = res.skipped
    } catch (err) {
      if (err?.code === 'INVALID_BACKUP') throw invalidSync()
      throw err
    }
  }

  return { ok: true, roomChanged, importedEntries, importedReflections, skipped }
}

/**
 * Split a sync bundle into <= maxBytes chunks compatible with the 4KB bridge boundary.
 */
export function chunkSyncBundle(bundle, maxBytes = 2800) {
  const chunks = []
  const fits = obj => Buffer.byteLength(JSON.stringify(obj), 'utf8') <= maxBytes
  if (bundle.room) {
    const roomChunk = { schema: 1, kind: 'whale-sync', room: bundle.room }
    if (fits(roomChunk)) {
      chunks.push(roomChunk)
    } else {
      const r = bundle.room
      const since = r.mind?.since ?? 0
      const baseRoom = (first = false) => ({
        state: { ...r.state, days: [] },
        mind: { ...r.mind, journal: [], idea: first ? r.mind.idea : null },
        notebook: { schema: 1, sightings: [], cards: [] },
        character: emptyCharacter(since),
        leisure: { schema: 1, since, days: [] },
      })
      let cur = baseRoom(true)
      let hasItems = false
      let emittedRoom = false
      const flushRoom = () => {
        chunks.push({ schema: 1, kind: 'whale-sync', room: cur })
        emittedRoom = true
        cur = baseRoom(false)
        hasItems = false
      }
      const sources = [
        [() => cur.state.days, r.state?.days || []],
        [() => cur.mind.journal, r.mind?.journal || []],
        [() => cur.notebook.sightings, r.notebook?.sightings || []],
        [() => cur.notebook.cards, r.notebook?.cards || []],
        [() => cur.leisure.days, r.leisure?.days || []],
      ]
      for (const [getArr, items] of sources) {
        for (const item of items) {
          const arr = getArr()
          arr.push(item)
          if (fits({ schema: 1, kind: 'whale-sync', room: cur })) {
            hasItems = true
            continue
          }
          arr.pop()
          if (hasItems || !emittedRoom) flushRoom()
          const nextArr = getArr()
          nextArr.push(item)
          if (fits({ schema: 1, kind: 'whale-sync', room: cur })) {
            hasItems = true
          } else {
            nextArr.pop()
          }
        }
      }
      if (hasItems || !emittedRoom) {
        chunks.push({ schema: 1, kind: 'whale-sync', room: cur })
      }
    }
  }
  if (bundle.letters) {
    const entries = bundle.letters.entries || []
    const reflections = bundle.letters.reflections || []
    let batchEntries = []
    let batchRefs = []
    const flush = () => {
      if (batchEntries.length || batchRefs.length) {
        chunks.push({
          schema: 1,
          kind: 'whale-sync',
          letters: { schema: 1, entries: batchEntries, reflections: batchRefs },
        })
        batchEntries = []
        batchRefs = []
      }
    }
    for (const e of entries) {
      const cand = {
        schema: 1,
        kind: 'whale-sync',
        letters: { schema: 1, entries: [...batchEntries, e], reflections: batchRefs },
      }
      if (Buffer.byteLength(JSON.stringify(cand), 'utf8') > maxBytes && batchEntries.length) {
        flush()
      }
      batchEntries.push(e)
    }
    for (const r of reflections) {
      const cand = {
        schema: 1,
        kind: 'whale-sync',
        letters: { schema: 1, entries: batchEntries, reflections: [...batchRefs, r] },
      }
      if (
        Buffer.byteLength(JSON.stringify(cand), 'utf8') > maxBytes &&
        (batchEntries.length || batchRefs.length)
      ) {
        flush()
      }
      batchRefs.push(r)
    }
    flush()
  }
  return chunks
}

export function validateSyncDir(dir) {
  if (typeof dir !== 'string') return null
  const trimmed = dir.trim()
  if (!trimmed || trimmed.length > 260 || /[\r\n]/.test(trimmed)) return null
  if (!isAbsolute(trimmed) || trimmed.split(/[\\/]/).includes('..')) return null
  return trimmed
}

/**
 * Two-way atomic sync against a local directory's whale-sync.json (e.g. iCloud/OneDrive/Syncthing folder).
 */
export function syncWithDirectory(syncDir, { archive, memory, clock = Date.now, deviceId = 'whale-island' } = {}) {
  const safeDir = validateSyncDir(syncDir)
  if (!safeDir) {
    const err = new TypeError('invalid-sync-dir')
    err.code = 'INVALID_SYNC_DIR'
    throw err
  }
  mkdirSync(safeDir, { mode: 0o700, recursive: true })
  const file = join(safeDir, 'whale-sync.json')

  let stats = { roomChanged: false, importedEntries: 0, importedReflections: 0, skipped: 0 }
  if (existsSync(file)) {
    const st = statSync(file)
    if (st.size > MAX_SYNC_FILE_BYTES) {
      throw invalidSync('sync-file-too-large')
    }
    const remote = JSON.parse(readFileSync(file, 'utf8'))
    stats = mergeSyncBundle({ archive, memory, bundle: remote })
  }

  const next = exportSyncBundle({ archive, memory, clock, deviceId })
  const tmp = join(safeDir, `whale-sync.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600, encoding: 'utf8' })
    renameSync(tmp, file)
  } catch (err) {
    try { unlinkSync(tmp) } catch {}
    throw err
  }

  return {
    ok: true,
    syncDir: safeDir,
    exportedAt: next.exportedAt,
    checksum: next.checksum,
    ...stats,
  }
}
