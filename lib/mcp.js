#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { createArchive } from './archive.js'
import { createBridge } from './bridge.js'
import { createLetterMemory } from './memory.js'
import { solarTerm } from './room/almanac.js'
import { conditions } from './room/climate.js'
import { bookTitle } from './room/life.js'
import { replyFallback } from './room/voice.js'

const PROTOCOL_VERSION = '2024-11-05'
const MAX_MCP_MESSAGE_BYTES = 1024 * 1024

const TOOLS = [
  {
    name: 'whale_status',
    description: '获取鲸屿当前运行状态、脱敏接口配置与同步目录状态（绝不暴露密钥）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'whale_letters',
    description: '查询或检索小屿与主人的往来短笺与长期印象。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '可选检索关键词（留空返回最近短笺）' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: '返回条数' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'whale_send_letter',
    description: '向江南水院的小屿递出一封短笺（1..160 字），结合时令与历史记忆返回回语。',
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', minLength: 1, maxLength: 160 },
      },
      required: ['message'],
      additionalProperties: false,
    },
  },
  {
    name: 'whale_export_journal',
    description: '导出脱敏的纯中文 Markdown 鲸屿纪念册。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'whale_sync_status',
    description: '查看本机同步目录状态，或传入 run: true 执行一次双向同步。',
    inputSchema: {
      type: 'object',
      properties: {
        run: { type: 'boolean', description: '是否立即执行一次同步目录双向同步' },
      },
      additionalProperties: false,
    },
  },
]

function toolResult(data, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  }
}

/**
 * Create an in-process MCP JSON-RPC 2.0 server for Whale Island.
 */
export function createMcpServer({ home, clock = Date.now, fetchImpl = globalThis.fetch } = {}) {
  const archive = createArchive({ home, clock })
  const memory = createLetterMemory({ home, clock })
  const bridge = createBridge({ home, fetchImpl, clock, archive, memory })
  let closed = false

  function close() {
    if (closed) return
    closed = true
    bridge.close()
    memory.close()
    archive.close()
  }

  async function callTool(name, args = {}) {
    if (name === 'whale_status') {
      const status = bridge.status()
      const snap = archive.snapshot()
      return toolResult({
        ...status,
        garden: snap.state.days.length,
        bookPage: snap.state.book?.page ?? null,
        almanac: solarTerm(clock()).note,
      })
    }
    if (name === 'whale_letters') {
      const limit = Number.isSafeInteger(args?.limit) ? Math.max(1, Math.min(50, args.limit)) : 6
      const query = typeof args?.query === 'string' ? args.query.trim() : ''
      if (query) {
        return toolResult(memory.recall(query, { limit }))
      }
      return toolResult(memory.recent(limit))
    }
    if (name === 'whale_send_letter') {
      const msg = typeof args?.message === 'string' ? args.message.trim() : ''
      if (!msg || [...msg].length > 160) {
        return toolResult({ ok: false, error: 'message must be 1..160 characters' }, true)
      }
      const almanac = solarTerm(clock())
      const snap = archive.snapshot()
      const sky = snap.state.last?.sky || snap.state.own?.sky || 'sun'
      const res = await bridge.handle({
        action: 'reply',
        message: msg,
        context: { term: almanac.term, pentad: almanac.pentad, weather: sky },
      })
      if (res.ok) {
        return toolResult({ ok: true, text: res.text, recalled: res.recalled, source: 'bridge' })
      }
      const localText = replyFallback(msg, null, sky, almanac, res.recalled || null)
      await bridge.handle({
        action: 'record_letter',
        userText: msg,
        replyText: localText,
        weather: sky,
        term: almanac.term,
        source: 'mcp',
      })
      return toolResult({ ok: true, text: localText, recalled: res.recalled ?? null, source: 'local' })
    }
    if (name === 'whale_export_journal') {
      const almanac = solarTerm(clock())
      const snap = archive.snapshot()
      const sky = snap.state.last?.sky || snap.state.own?.sky || ''
      const weatherLabel = Object.hasOwn(conditions, sky) ? conditions[sky] : sky
      const bookPage = Number.isInteger(snap.state.book?.page) ? snap.state.book.page + 1 : undefined
      const res = await bridge.handle({
        action: 'export_journal',
        snapshot: {
          term: almanac.term,
          pentad: almanac.pentad,
          weather: weatherLabel,
          bookTitle,
          ...(bookPage !== undefined ? { bookPage } : {}),
        },
      })
      return toolResult(res, !res.ok)
    }
    if (name === 'whale_sync_status') {
      const st = bridge.status()
      if (args?.run === true) {
        if (!st.syncDir) {
          return toolResult({ ok: false, configured: false, reason: 'sync-dir-not-configured' }, true)
        }
        const res = await bridge.handle({ action: 'sync_dir' })
        return toolResult(res, !res.ok)
      }
      return toolResult({ ok: true, configured: Boolean(st.syncDir), syncDir: st.syncDir })
    }
    return null
  }

  async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return {
        jsonrpc: '2.0',
        id: msg?.id ?? null,
        error: { code: -32600, message: 'Invalid Request' },
      }
    }
    const hasId = Object.hasOwn(msg, 'id') && msg.id !== undefined
    if (msg.method === 'notifications/initialized') {
      return null
    }
    if (msg.method === 'initialize') {
      return hasId
        ? {
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: { tools: {} },
              serverInfo: { name: 'dsh-whale-island', version: '1.16.0' },
            },
          }
        : null
    }
    if (msg.method === 'ping') {
      return hasId ? { jsonrpc: '2.0', id: msg.id, result: {} } : null
    }
    if (msg.method === 'tools/list') {
      return hasId ? { jsonrpc: '2.0', id: msg.id, result: { tools: TOOLS } } : null
    }
    if (msg.method === 'tools/call') {
      const name = msg.params?.name
      const args = msg.params?.arguments ?? {}
      const result = await callTool(name, args)
      if (!hasId) return null
      if (!result) {
        return {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32602, message: `Unknown tool: ${String(name)}` },
        }
      }
      return { jsonrpc: '2.0', id: msg.id, result }
    }
    return hasId
      ? {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32601, message: `Method not found: ${msg.method}` },
        }
      : null
  }

  return { handleMessage, close }
}

/**
 * Attach the MCP server to stdio streams, supporting both Content-Length framing and NDJSON lines.
 */
export function startStdioMcpServer({
  input = process.stdin,
  output = process.stdout,
  home,
  clock = Date.now,
  fetchImpl = globalThis.fetch,
} = {}) {
  const server = createMcpServer({ home, clock, fetchImpl })
  let buffer = Buffer.alloc(0)
  let framing = 'ndjson'
  let chain = Promise.resolve()

  function sendResponse(obj) {
    if (!obj) return
    const json = JSON.stringify(obj)
    if (framing === 'lsp') {
      const len = Buffer.byteLength(json, 'utf8')
      output.write(`Content-Length: ${len}\r\n\r\n${json}`)
    } else {
      output.write(json + '\n')
    }
  }

  function processNext() {
    while (buffer.length > 0) {
      // Trim leading CR/LF/whitespace between messages
      let start = 0
      while (start < buffer.length && (buffer[start] === 0x0d || buffer[start] === 0x0a || buffer[start] === 0x20 || buffer[start] === 0x09)) {
        start++
      }
      if (start > 0) buffer = buffer.subarray(start)
      if (!buffer.length) break

      const headSlice = buffer.subarray(0, Math.min(buffer.length, 64)).toString('ascii')
      if (/^content-length\s*:/i.test(headSlice)) {
        let sepIdx = buffer.indexOf('\r\n\r\n')
        let sepLen = 4
        if (sepIdx < 0) {
          sepIdx = buffer.indexOf('\n\n')
          sepLen = 2
        }
        if (sepIdx < 0) break
        const header = buffer.subarray(0, sepIdx).toString('ascii')
        const lenMatch = header.match(/content-length\s*:\s*(\d+)/i)
        if (!lenMatch) {
          buffer = buffer.subarray(sepIdx + sepLen)
          sendResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
          continue
        }
        framing = 'lsp'
        const contentLen = Number(lenMatch[1])
        if (!Number.isSafeInteger(contentLen) || contentLen < 0 || contentLen > MAX_MCP_MESSAGE_BYTES) {
          buffer = Buffer.alloc(0)
          sendResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } })
          break
        }
        const bodyStart = sepIdx + sepLen
        if (buffer.length < bodyStart + contentLen) break
        const bodyStr = buffer.subarray(bodyStart, bodyStart + contentLen).toString('utf8')
        buffer = buffer.subarray(bodyStart + contentLen)
        enqueueJson(bodyStr)
      } else {
        const nlIdx = buffer.indexOf(0x0a)
        if (nlIdx < 0) break
        const line = buffer.subarray(0, nlIdx).toString('utf8').trim()
        buffer = buffer.subarray(nlIdx + 1)
        if (!line) continue
        framing = 'ndjson'
        enqueueJson(line)
      }
    }
  }

  function enqueueJson(raw) {
    chain = chain.then(async () => {
      let msg
      try {
        msg = JSON.parse(raw)
      } catch {
        sendResponse({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
        return
      }
      try {
        const res = await server.handleMessage(msg)
        if (res) sendResponse(res)
      } catch {
        if (msg && Object.hasOwn(msg, 'id') && msg.id !== undefined) {
          sendResponse({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error' } })
        }
      }
    })
  }

  const onData = chunk => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)])
    const headSlice = buffer.subarray(0, Math.min(buffer.length, 64)).toString('ascii')
    if (!/^content-length\s*:/i.test(headSlice) && buffer.length > MAX_MCP_MESSAGE_BYTES && buffer.indexOf(0x0a) < 0) {
      buffer = Buffer.alloc(0)
      framing = 'ndjson'
      sendResponse({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Message too large' } })
      return
    }
    processNext()
  }
  const onEnd = () => {
    chain.finally(() => server.close())
  }
  input.on('data', onData)
  input.on('end', onEnd)

  return {
    close() {
      input.off('data', onData)
      input.off('end', onEnd)
      server.close()
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startStdioMcpServer()
}
