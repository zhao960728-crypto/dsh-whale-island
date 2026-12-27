import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { createArchive } from '../lib/archive.js'
import { createMcpServer, startStdioMcpServer } from '../lib/mcp.js'

async function tempDir(t, prefix = 'whale-mcp-test-') {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('createMcpServer handles MCP lifecycle and 5 safe tools without exposing apiKey', async t => {
  const home = await tempDir(t)
  const syncDir = await tempDir(t, 'whale-mcp-sync-')
  const now = Date.UTC(2025, 11, 22, 4, 0, 0)
  const prep = createArchive({ home, clock: () => now })
  try {
    prep.update({ type: 'read', base: 0, page: 0, sky: 'rain' })
    prep.update({ type: 'share', base: 1, kind: 'tea', sky: 'rain', from: 0 })
  } finally {
    prep.close()
  }
  const server = createMcpServer({ home, clock: () => now })

  try {
    const init = await server.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })
    assert.equal(init.result.serverInfo.name, 'dsh-whale-island')
    assert.equal(await server.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null)
    assert.deepEqual((await server.handleMessage({ jsonrpc: '2.0', id: 2, method: 'ping' })).result, {})

    const list = await server.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    assert.deepEqual(
      list.result.tools.map(t => t.name),
      ['whale_status', 'whale_letters', 'whale_send_letter', 'whale_export_journal', 'whale_sync_status']
    )

    const status = await server.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'whale_status', arguments: {} },
    })
    assert.equal(status.result.content[0].text.includes('apiKey'), false)

    const send = await server.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'whale_send_letter', arguments: { message: '冬至水院冷吗？' } },
    })
    const sendData = JSON.parse(send.result.content[0].text)
    assert.equal(sendData.ok, true)
    assert.ok(sendData.text.length > 0)

    const letters = await server.handleMessage({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'whale_letters', arguments: { query: '冬至', limit: 3 } },
    })
    const lettersData = JSON.parse(letters.result.content[0].text)
    assert.equal(lettersData.matches.length, 1)

    const journal = await server.handleMessage({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'whale_export_journal', arguments: {} },
    })
    const journalData = JSON.parse(journal.result.content[0].text)
    assert.equal(journalData.ok, true)
    assert.match(journalData.markdown, /# 鲸屿纪念册/)
    assert.match(journalData.markdown, /第 1 页/)
    assert.equal(journalData.markdown.includes('第 0 页'), false)
    assert.match(journalData.markdown, /- 天色：雨/)
    assert.equal(journalData.markdown.includes('- 天色：rain'), false)

    const syncStat = await server.handleMessage({
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: { name: 'whale_sync_status', arguments: {} },
    })
    assert.equal(JSON.parse(syncStat.result.content[0].text).configured, false)

    // With WHALE_SYNC_DIR configured, run: true executes directory sync
    const prevSync = process.env.WHALE_SYNC_DIR
    process.env.WHALE_SYNC_DIR = syncDir
    t.after(() => {
      if (prevSync === undefined) delete process.env.WHALE_SYNC_DIR
      else process.env.WHALE_SYNC_DIR = prevSync
    })
    const syncRun = await server.handleMessage({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'whale_sync_status', arguments: { run: true } },
    })
    assert.equal(JSON.parse(syncRun.result.content[0].text).ok, true)

    const unknownTool = await server.handleMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'nope', arguments: {} },
    })
    assert.equal(unknownTool.error.code, -32602)
  } finally {
    server.close()
  }
})

test('startStdioMcpServer supports both NDJSON and Content-Length framing', async t => {
  const home = await tempDir(t)
  const input = new PassThrough()
  const output = new PassThrough()
  const chunks = []
  output.on('data', c => chunks.push(Buffer.from(c)))

  const srv = startStdioMcpServer({ input, output, home })
  try {
    // 1. NDJSON line
    input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n')
    await new Promise(r => setTimeout(r, 30))
    const ndjsonOut = Buffer.concat(chunks).toString('utf8')
    assert.equal(JSON.parse(ndjsonOut.trim()).id, 1)

    chunks.length = 0
    // 2. Content-Length LSP framing
    const body = JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const framed = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`
    input.write(framed)
    await new Promise(r => setTimeout(r, 30))
    const lspOut = Buffer.concat(chunks).toString('utf8')
    assert.match(lspOut, /^Content-Length: \d+\r\n\r\n/)
    const parsed = JSON.parse(lspOut.split('\r\n\r\n')[1])
    assert.equal(parsed.id, 2)
    assert.equal(parsed.result.tools.length, 5)

    // 3. Oversized Content-Length frame returns -32600 without breaking subsequent requests
    chunks.length = 0
    input.write('Content-Length: 2000000\r\n\r\n{}')
    await new Promise(r => setTimeout(r, 30))
    const errOut = Buffer.concat(chunks).toString('utf8')
    assert.match(errOut, /^Content-Length: \d+\r\n\r\n/)
    const errParsed = JSON.parse(errOut.split('\r\n\r\n')[1])
    assert.equal(errParsed.error.code, -32600)

    chunks.length = 0
    const pingBody = JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' })
    input.write(`Content-Length: ${Buffer.byteLength(pingBody, 'utf8')}\r\n\r\n${pingBody}`)
    await new Promise(r => setTimeout(r, 30))
    const pingOut = Buffer.concat(chunks).toString('utf8')
    const pingParsed = JSON.parse(pingOut.split('\r\n\r\n')[1])
    assert.equal(pingParsed.id, 3)
    assert.deepEqual(pingParsed.result, {})
  } finally {
    srv.close()
  }
})
