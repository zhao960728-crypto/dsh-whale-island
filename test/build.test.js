import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, readdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const room = join(root, 'lib', 'room')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const decode = url => Buffer.from(url.split(',')[1], 'base64')
const preview = join(root, '鲸屿-江南水院-3D.html')

test('the checked-in offline page is reproducible from the source alone', async t => {
  const target = join(tmpdir(), '鲸屿-' + randomUUID() + '.html')
  execFileSync(process.execPath, [join(root, 'tools', 'build-room-preview.mjs'), target],
    {cwd:tmpdir(), windowsHide:true})
  t.after(() => unlink(target))
  const built = await readFile(target)
  assert.ok(built.equals(await readFile(preview)), 'rebuild the room with npm run build')
})

test('the page embeds only room modules, original model, portrait, textures and renderer', async () => {
  const html = await readFile(preview, 'utf8')
  assert.ok(html.includes('Three.js MIT License'))
  assert.ok(html.includes(await readFile(join(room,'room.css'), 'utf8')))
  assert.ok(!/<(?:script|link|img)\b[^>]+\b(?:src|href)="(?!data:)/.test(html))
  const assets = JSON.parse(html.match(/window\.roomAssets=(\{[^\n]+\})<\/script>/)[1])
  const {imports} = JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1])
  const files = await readdir(room)
  const scripts = files.filter(name => name.endsWith('.js'))
  const webps = files.filter(name => name.endsWith('.webp'))
  assert.deepEqual(Object.keys(imports).sort(), scripts.map(name => 'whale-'+name.slice(0,-3)).sort())
  assert.deepEqual(Object.keys(assets).sort(), ['xiaoyuGlb','pet',...webps.map(s=>s.slice(0,-5))].sort())
  const originals = {
    xiaoyuGlb: 'de34a81d3042fad9f32d08a1903d22ff92285bdd9fb106cfe8f057ecbd32f2ca',
    pet: 'ea1034219ce4f46718aca0507bbb59fe04cc672ffc40d186965123855e3dd953',
  }
  for (const [name, asset] of Object.entries(assets)) {
    const bytes = decode(asset)
    const path = name === 'pet' ? '../ds-hero.webp' : name === 'xiaoyuGlb' ? 'xiaoyu.glb' : name+'.webp'
    assert.ok(bytes.equals(await readFile(join(room,path))),path)
    if (originals[name]) assert.equal(sha(bytes), originals[name])
  }
  for (const [name, url] of Object.entries(imports)) {
    assert.ok(url.startsWith('data:text/javascript;base64,'))
    const body = decode(url).toString('utf8')
    const source = await readFile(join(room,name.slice(6)+'.js'), 'utf8')
    assert.ok(body.replace(/from 'whale-([\w-]+)'/g,"from './$1.js'") === source,name)
    if (name === 'whale-three') continue
    assert.ok(!/\b(?:WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|sendBeacon)\b|document\.cookie/.test(body),name)
    if(name==='whale-link'){
      const endpoints=Array.from(body.matchAll(/\b(?:fetch|EventSource)\(([^,)]+)/g),m=>m[1])
      assert.deepEqual(endpoints,["'./present'","'./life'","'./bridge'"])
      assert.equal((body.match(/\.postMessage\(/g)||[]).length,1)
      assert.ok(body.includes('port.postMessage('))
      assert.ok(body.includes("location.protocol==='file:'"))
    }else assert.ok(!/\b(?:fetch|EventSource|postMessage)\b/.test(body),name)
    for (const match of body.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      assert.ok(Object.hasOwn(imports,match[1]),name+' imports '+match[1])
    }
  }
})
