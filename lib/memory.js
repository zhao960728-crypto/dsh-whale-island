import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { defaultHome } from './archive.js'

const MAX_CORRESPONDENCE = 120
const MAX_REFLECTIONS = 24
const MAX_REFLECTION_CHARS = 48
const CST_OFFSET_MS = 8 * 3600000
const DAY_MS = 86400000
const CJK_STOP_CHARS = new Set(['的', '了', '着', '过', '吗', '呢', '吧', '啊', '呀', '哦', '嗯', '我', '你', '他', '她', '它', '这', '那', '在', '是', '有', '也', '就', '都', '很'])

function cstDay(ms) {
  return Math.floor((ms + CST_OFFSET_MS) / DAY_MS)
}

function cleanText(text, maxChars) {
  if (typeof text !== 'string') return ''
  const normalized = text.replace(/\s+/g, ' ').trim()
  const chars = [...normalized]
  return chars.length > maxChars ? chars.slice(0, maxChars).join('').trim() : normalized
}

/**
 * Tokenize mixed Chinese/ASCII text into deduplicated 2-grams, individual Hanzi, and ASCII words (max 256).
 */
export function tokenizeText(text) {
  if (typeof text !== 'string' || !text.trim()) return ''
  const seen = new Set()
  const runs = text.toLowerCase().match(/[\u4e00-\u9fff]+|[a-z0-9]+/g)
  if (!runs) return ''
  outer: for (const run of runs) {
    if (/^[a-z0-9]+$/.test(run)) {
      seen.add(run)
      if (seen.size >= 256) break outer
      continue
    }
    const chars = [...run]
    for (let i = 0; i < chars.length - 1; i++) {
      seen.add(chars[i] + chars[i + 1])
      if (seen.size >= 256) break outer
    }
    for (const ch of chars) {
      seen.add(ch)
      if (seen.size >= 256) break outer
    }
  }
  return [...seen].join(' ')
}

function buildFtsQueries(query) {
  if (typeof query !== 'string' || !query.trim()) return { primary: '', fallback: '' }
  const runs = query.toLowerCase().match(/[\u4e00-\u9fff]+|[a-z0-9]+/g)
  if (!runs) return { primary: '', fallback: '' }
  const primarySet = new Set()
  const fallbackSet = new Set()
  for (const run of runs) {
    if (/^[a-z0-9]+$/.test(run)) {
      primarySet.add(run)
      fallbackSet.add(run)
      continue
    }
    const chars = [...run]
    if (chars.length === 1) {
      primarySet.add(chars[0])
      fallbackSet.add(chars[0])
    } else {
      for (let i = 0; i < chars.length - 1; i++) {
        primarySet.add(chars[i] + chars[i + 1])
      }
      for (const ch of chars) {
        if (!CJK_STOP_CHARS.has(ch)) fallbackSet.add(ch)
      }
      if (fallbackSet.size === 0) {
        for (const ch of chars) fallbackSet.add(ch)
      }
    }
  }
  const toExpr = set =>
    [...set]
      .slice(0, 24)
      .map(tok => `"${tok.replace(/"/g, '')}"`)
      .join(' OR ')
  return {
    primary: toExpr(primarySet),
    fallback: toExpr(fallbackSet),
  }
}

function parseSourceIds(raw) {
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter(id => Number.isSafeInteger(id) && id > 0) : []
  } catch {
    return []
  }
}

function mapEntry(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    weather: row.weather,
    term: row.term,
    source: row.source,
    userText: row.user_text,
    replyText: row.reply_text,
  }
}

function mapReflection(row) {
  return {
    id: row.id,
    createdAt: row.created_at,
    summary: row.summary,
    sourceIds: parseSourceIds(row.source_ids),
  }
}

/**
 * Create an isolated SQLite + FTS5 correspondence & reflection memory store (letters.sqlite).
 * @param {object} [options]
 * @param {string} [options.home]
 * @param {() => number} [options.clock]
 */
export function createLetterMemory({ home, clock = Date.now } = {}) {
  let db
  let stmts

  function close() {
    if (db) {
      try { db.close() } catch {}
    }
    db = undefined
    stmts = undefined
  }

  function ensureOpen() {
    if (db) return
    const dir = home ?? defaultHome()
    mkdirSync(dir, { mode: 0o700, recursive: true })
    const file = join(dir, 'letters.sqlite')
    db = new DatabaseSync(file)
    try {
      db.exec('PRAGMA busy_timeout=1200; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;')
      db.exec(`
        CREATE TABLE IF NOT EXISTS correspondence (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          weather TEXT NOT NULL DEFAULT '',
          term TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'local',
          user_text TEXT NOT NULL,
          reply_text TEXT NOT NULL,
          tokens TEXT NOT NULL
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS correspondence_fts USING fts5(
          tokens,
          tokenize='unicode61'
        );
        CREATE TABLE IF NOT EXISTS reflections (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          created_at INTEGER NOT NULL,
          summary TEXT NOT NULL,
          source_ids TEXT NOT NULL DEFAULT '[]'
        );
        CREATE INDEX IF NOT EXISTS idx_correspondence_time ON correspondence(created_at DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_reflections_time ON reflections(created_at DESC, id DESC);
      `)
      stmts = {
        insertEntry: db.prepare(
          'INSERT INTO correspondence (created_at, weather, term, source, user_text, reply_text, tokens) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ),
        insertFts: db.prepare('INSERT INTO correspondence_fts (rowid, tokens) VALUES (?, ?)'),
        overflowEntries: db.prepare(
          'SELECT id FROM correspondence ORDER BY created_at DESC, id DESC LIMIT -1 OFFSET ?'
        ),
        deleteEntry: db.prepare('DELETE FROM correspondence WHERE id = ?'),
        deleteFts: db.prepare('DELETE FROM correspondence_fts WHERE rowid = ?'),
        searchFts: db.prepare(`
          SELECT c.id, c.created_at, c.weather, c.term, c.source, c.user_text, c.reply_text,
                 bm25(correspondence_fts) AS rank
          FROM correspondence_fts
          JOIN correspondence c ON c.id = correspondence_fts.rowid
          WHERE correspondence_fts MATCH ?
          ORDER BY rank ASC, c.created_at DESC
          LIMIT ?
        `),
        recentEntries: db.prepare(
          'SELECT id, created_at, weather, term, source, user_text, reply_text FROM correspondence ORDER BY created_at DESC, id DESC LIMIT ?'
        ),
        allEntriesAsc: db.prepare(
          'SELECT id, created_at, weather, term, source, user_text, reply_text FROM correspondence ORDER BY created_at ASC, id ASC'
        ),
        entriesAfter: db.prepare(
          'SELECT id, created_at, weather, term, source, user_text, reply_text FROM correspondence WHERE created_at > ? ORDER BY created_at ASC, id ASC'
        ),
        recentReflections: db.prepare(
          'SELECT id, created_at, summary, source_ids FROM reflections ORDER BY created_at DESC, id DESC LIMIT ?'
        ),
        allReflections: db.prepare(
          'SELECT id, created_at, summary, source_ids FROM reflections ORDER BY created_at DESC, id DESC'
        ),
        insertReflection: db.prepare(
          'INSERT INTO reflections (created_at, summary, source_ids) VALUES (?, ?, ?)'
        ),
        updateReflection: db.prepare(
          'UPDATE reflections SET created_at = ?, source_ids = ? WHERE id = ?'
        ),
        overflowReflections: db.prepare(
          'SELECT id FROM reflections ORDER BY created_at DESC, id DESC LIMIT -1 OFFSET ?'
        ),
        deleteReflection: db.prepare('DELETE FROM reflections WHERE id = ?'),
      }
    } catch (err) {
      close()
      throw err
    }
  }

  function record({ userText, replyText, weather = '', term = '', source = 'local' } = {}) {
    const user = cleanText(userText, 500)
    const reply = cleanText(replyText, 500)
    if (!user || !reply) return null
    ensureOpen()
    const createdAt = clock()
    const safeWeather = cleanText(weather, 32)
    const safeTerm = cleanText(term, 32)
    const safeSource = cleanText(source, 32) || 'local'
    const tokens = tokenizeText([user, reply, safeWeather, safeTerm].filter(Boolean).join(' '))

    db.exec('BEGIN IMMEDIATE')
    try {
      const info = stmts.insertEntry.run(createdAt, safeWeather, safeTerm, safeSource, user, reply, tokens)
      const id = Number(info.lastInsertRowid)
      stmts.insertFts.run(id, tokens)
      const extra = stmts.overflowEntries.all(MAX_CORRESPONDENCE)
      for (const row of extra) {
        stmts.deleteFts.run(row.id)
        stmts.deleteEntry.run(row.id)
      }
      db.exec('COMMIT')
      return { id, createdAt, weather: safeWeather, term: safeTerm, source: safeSource, userText: user, replyText: reply }
    } catch (err) {
      try { db.exec('ROLLBACK') } catch {}
      throw err
    }
  }

  function recall(query, { limit = 3 } = {}) {
    ensureOpen()
    const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)))
    const { primary, fallback } = buildFtsQueries(query)
    let rows = primary ? stmts.searchFts.all(primary, Math.max(12, safeLimit * 4)) : []
    if (!rows.length && fallback && fallback !== primary) {
      rows = stmts.searchFts.all(fallback, Math.max(12, safeLimit * 4))
    }
    const now = clock()
    const matches = rows
      .map(row => {
        const ageDays = Math.max(0, (now - row.created_at) / DAY_MS)
        const relevance = Math.max(0.01, -Number(row.rank || 0))
        const recency = Math.exp(-ageDays / 14)
        const score = Math.round(relevance * (0.65 + 0.35 * recency) * 10000) / 10000
        return { ...mapEntry(row), score }
      })
      .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)
      .slice(0, safeLimit)

    const reflections = stmts.recentReflections.all(4).map(mapReflection)
    return { matches, reflections }
  }

  function recent(limit = 6) {
    ensureOpen()
    const safeLimit = Math.max(1, Math.min(MAX_CORRESPONDENCE, Math.floor(limit)))
    return {
      entries: stmts.recentEntries.all(safeLimit).map(mapEntry),
      reflections: stmts.recentReflections.all(MAX_REFLECTIONS).map(mapReflection),
    }
  }

  function unreflectedEntries() {
    ensureOpen()
    const refs = stmts.allReflections.all()
    if (!refs.length) {
      return stmts.allEntriesAsc.all().map(mapEntry)
    }
    const reflectedIds = new Set()
    let latestCreatedAt = -1
    for (const r of refs) {
      if (r.created_at > latestCreatedAt) latestCreatedAt = r.created_at
      for (const id of parseSourceIds(r.source_ids)) {
        reflectedIds.add(id)
      }
    }
    return stmts.entriesAfter
      .all(latestCreatedAt)
      .filter(row => !reflectedIds.has(row.id))
      .map(mapEntry)
  }

  function shouldReflect() {
    ensureOpen()
    const refs = stmts.recentReflections.all(1)
    if (refs.length > 0 && cstDay(clock()) <= cstDay(refs[0].created_at)) {
      return false
    }
    return unreflectedEntries().length >= 2
  }

  function saveReflection(summary, sourceIds = []) {
    const cleaned = cleanText(summary, MAX_REFLECTION_CHARS)
    if (!cleaned) return null
    ensureOpen()
    const createdAt = clock()
    const normalizedIds = Array.isArray(sourceIds)
      ? [...new Set(sourceIds.filter(id => Number.isSafeInteger(id) && id > 0))]
      : []

    db.exec('BEGIN IMMEDIATE')
    try {
      const existing = stmts.allReflections.all()
      const dup = existing.find(r => r.summary === cleaned)
      let id
      let mergedIds = normalizedIds
      if (dup) {
        mergedIds = [...new Set([...parseSourceIds(dup.source_ids), ...normalizedIds])]
        stmts.updateReflection.run(createdAt, JSON.stringify(mergedIds), dup.id)
        id = dup.id
      } else {
        const info = stmts.insertReflection.run(createdAt, cleaned, JSON.stringify(normalizedIds))
        id = Number(info.lastInsertRowid)
        const extra = stmts.overflowReflections.all(MAX_REFLECTIONS)
        for (const row of extra) {
          stmts.deleteReflection.run(row.id)
        }
      }
      db.exec('COMMIT')
      return { id, createdAt, summary: cleaned, sourceIds: mergedIds }
    } catch (err) {
      try { db.exec('ROLLBACK') } catch {}
      throw err
    }
  }

  function clear() {
    ensureOpen()
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec('DELETE FROM correspondence_fts; DELETE FROM correspondence; DELETE FROM reflections;')
      db.exec('COMMIT')
    } catch (err) {
      try { db.exec('ROLLBACK') } catch {}
      throw err
    }
  }

  function exportBackup() {
    ensureOpen()
    const entries = stmts.recentEntries
      .all(MAX_CORRESPONDENCE)
      .map(row => ({
        createdAt: row.created_at,
        weather: row.weather,
        term: row.term,
        source: row.source,
        userText: row.user_text,
        replyText: row.reply_text,
      }))
      .reverse()
    const reflections = stmts.recentReflections
      .all(MAX_REFLECTIONS)
      .map(row => ({
        createdAt: row.created_at,
        summary: row.summary,
      }))
      .reverse()
    return {
      schema: 1,
      exportedAt: clock(),
      entries,
      reflections,
    }
  }

  function invalidBackup(msg) {
    const err = new TypeError(msg)
    err.code = 'INVALID_BACKUP'
    return err
  }

  function importBackup(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw invalidBackup('invalid-backup')
    }
    const allowedTop = ['schema', 'exportedAt', 'entries', 'reflections']
    if (!Object.keys(payload).every(k => allowedTop.includes(k))) {
      throw invalidBackup('invalid-backup')
    }
    if (payload.schema !== 1) {
      throw invalidBackup('invalid-backup')
    }
    if (payload.exportedAt !== undefined && (!Number.isSafeInteger(payload.exportedAt) || payload.exportedAt < 0)) {
      throw invalidBackup('invalid-backup')
    }
    const rawEntries = payload.entries ?? []
    const rawReflections = payload.reflections ?? []
    if (!Array.isArray(rawEntries) || rawEntries.length > MAX_CORRESPONDENCE) {
      throw invalidBackup('invalid-backup')
    }
    if (!Array.isArray(rawReflections) || rawReflections.length > MAX_REFLECTIONS) {
      throw invalidBackup('invalid-backup')
    }

    const entryAllowed = ['createdAt', 'weather', 'term', 'source', 'userText', 'replyText']
    const parsedEntries = []
    for (const item of rawEntries) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw invalidBackup('invalid-backup')
      if (!Object.keys(item).every(k => entryAllowed.includes(k))) throw invalidBackup('invalid-backup')
      if (!Number.isSafeInteger(item.createdAt) || item.createdAt < 0) throw invalidBackup('invalid-backup')
      if (typeof item.userText !== 'string' || typeof item.replyText !== 'string') throw invalidBackup('invalid-backup')
      for (const opt of ['weather', 'term', 'source']) {
        if (item[opt] !== undefined && typeof item[opt] !== 'string') throw invalidBackup('invalid-backup')
      }
      const user = cleanText(item.userText, 500)
      const reply = cleanText(item.replyText, 500)
      if (!user || !reply) throw invalidBackup('invalid-backup')
      parsedEntries.push({
        createdAt: item.createdAt,
        weather: cleanText(item.weather ?? '', 32),
        term: cleanText(item.term ?? '', 32),
        source: cleanText(item.source ?? 'local', 32) || 'local',
        userText: user,
        replyText: reply,
      })
    }

    const refAllowed = ['createdAt', 'summary']
    const parsedReflections = []
    for (const item of rawReflections) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw invalidBackup('invalid-backup')
      if (!Object.keys(item).every(k => refAllowed.includes(k))) throw invalidBackup('invalid-backup')
      if (!Number.isSafeInteger(item.createdAt) || item.createdAt < 0) throw invalidBackup('invalid-backup')
      if (typeof item.summary !== 'string') throw invalidBackup('invalid-backup')
      const summary = cleanText(item.summary, MAX_REFLECTION_CHARS)
      if (!summary) throw invalidBackup('invalid-backup')
      parsedReflections.push({ createdAt: item.createdAt, summary })
    }

    ensureOpen()
    let importedEntries = 0
    let importedReflections = 0
    let skipped = 0

    db.exec('BEGIN IMMEDIATE')
    try {
      const existingEntries = new Set(
        stmts.allEntriesAsc
          .all()
          .map(r => `${r.created_at}\u0000${r.user_text}\u0000${r.reply_text}`)
      )
      for (const e of parsedEntries) {
        const key = `${e.createdAt}\u0000${e.userText}\u0000${e.replyText}`
        if (existingEntries.has(key)) {
          skipped++
          continue
        }
        const tokens = tokenizeText([e.userText, e.replyText, e.weather, e.term].filter(Boolean).join(' '))
        const info = stmts.insertEntry.run(
          e.createdAt,
          e.weather,
          e.term,
          e.source,
          e.userText,
          e.replyText,
          tokens
        )
        stmts.insertFts.run(Number(info.lastInsertRowid), tokens)
        existingEntries.add(key)
        importedEntries++
      }
      const extraEntries = stmts.overflowEntries.all(MAX_CORRESPONDENCE)
      for (const row of extraEntries) {
        stmts.deleteFts.run(row.id)
        stmts.deleteEntry.run(row.id)
      }

      const existingRefs = new Set(stmts.allReflections.all().map(r => r.summary))
      for (const r of parsedReflections) {
        if (existingRefs.has(r.summary)) {
          skipped++
          continue
        }
        stmts.insertReflection.run(r.createdAt, r.summary, '[]')
        existingRefs.add(r.summary)
        importedReflections++
      }
      const extraRefs = stmts.overflowReflections.all(MAX_REFLECTIONS)
      for (const row of extraRefs) {
        stmts.deleteReflection.run(row.id)
      }

      db.exec('COMMIT')
      return { importedEntries, importedReflections, skipped }
    } catch (err) {
      try { db.exec('ROLLBACK') } catch {}
      throw err
    }
  }

  return {
    record,
    recall,
    recent,
    unreflectedEntries,
    shouldReflect,
    saveReflection,
    exportBackup,
    importBackup,
    clear,
    close,
  }
}
