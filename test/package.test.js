import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { posix } from 'node:path'

const root = new URL('../', import.meta.url)
const readText = rel => readFile(new URL(rel, root), 'utf8')

async function collectEsmClosure(entryRel) {
  const visited = new Set()
  const queue = [entryRel]
  const importRe = /(?:^|\n)\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]/g

  while (queue.length) {
    const current = queue.shift()
    if (visited.has(current)) continue
    visited.add(current)
    const src = await readText(current)
    const dir = posix.dirname(current)
    for (const match of src.matchAll(importRe)) {
      const target = posix.normalize(posix.join(dir, match[1]))
      if (!visited.has(target)) queue.push(target)
    }
  }
  return visited
}

test('package.json files covers the full ESM runtime closure of lib/index.js, lib/standalone.js, and lib/mcp.js', async () => {
  const pkg = JSON.parse(await readText('package.json'))
  const listed = new Set(pkg.files)
  const indexClosure = await collectEsmClosure('lib/index.js')
  const standaloneClosure = await collectEsmClosure('lib/standalone.js')
  const mcpClosure = await collectEsmClosure('lib/mcp.js')
  const fullClosure = new Set([...indexClosure, ...standaloneClosure, ...mcpClosure])

  for (const dep of fullClosure) {
    assert.ok(listed.has(dep), `package.json files missing runtime dependency: ${dep}`)
  }

  const mcpSrc = await readText('lib/mcp.js')
  assert.ok(mcpSrc.startsWith('#!/usr/bin/env node\n'), 'lib/mcp.js missing node shebang for npm bin')
})

test('tools/package-windows.ps1 $files covers standalone runtime closure and assets', async () => {
  const ps1 = await readText('tools/package-windows.ps1')
  const match = ps1.match(/\$files=@\(([^)]+)\)/)
  assert.ok(match, 'missing $files array in tools/package-windows.ps1')
  const psFiles = new Set(Array.from(match[1].matchAll(/'([^']+)'/g), m => m[1]))

  const standaloneClosure = await collectEsmClosure('lib/standalone.js')
  for (const dep of standaloneClosure) {
    assert.ok(psFiles.has(dep), `package-windows.ps1 $files missing dependency: ${dep}`)
  }
  assert.ok(psFiles.has('鲸屿-江南水院-3D.html'))
  assert.ok(psFiles.has('NOTICE.md'))
})

test('tools/Launcher.cs AssemblyVersion matches package.json version', async () => {
  const pkg = JSON.parse(await readText('package.json'))
  const cs = await readText('tools/Launcher.cs')
  const verMatch = cs.match(/\[assembly:\s*AssemblyVersion\("([^"]+)"\)\]/)
  assert.ok(verMatch, 'missing AssemblyVersion in tools/Launcher.cs')
  assert.equal(verMatch[1], `${pkg.version}.0`)
})
