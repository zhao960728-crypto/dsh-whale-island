// A double-clickable build of the same room modules used in the DSH frame.
// No profile, sessions, host addresses, model keys or local file paths are embedded.
import {readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const read=path=>readFile(new URL('../'+path,import.meta.url))
const room=name=>read('lib/room/'+name)
const encode=data=>Buffer.from(data).toString('base64')
// Follow only local ES modules referenced by the scene. The renderer and the
// host therefore cannot pick up an unrelated backend module by directory scan.
const imports={}
async function bundle(name){
  const key='whale-'+name
  if(Object.hasOwn(imports,key))return
  const dependencies=new Set()
  const src=String(await room(name+'.js')).replace(/from '\.\/([\w-]+)\.js'/g,(_,dep)=>{
    dependencies.add(dep)
    return "from 'whale-"+dep+"'"
  })
  imports[key]='data:text/javascript;base64,'+encode(src)
  for(const dep of dependencies)await bundle(dep)
}
await bundle('scene')
const assets={}
for(const key of ['floor','floor-n','oak','oak-n','wool','wall','wall-n','fabric-n','pet']){
  const raw=await (key==='pet'?read('lib/ds-hero.webp'):room(key+'.webp'))
  assets[key]='data:image/webp;base64,'+encode(raw)
}
assets.xiaoyuGlb='data:model/gltf-binary;base64,'+encode(await room('xiaoyu.glb'))
const license=`<!--
Three.js MIT License
Copyright 2010-2023 Three.js Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
Surface materials from Poly Haven (CC0) https://polyhaven.com/license
-->`
const style='<style>'+await room('room.css')+'</style>'
const entry=license+'\n<script>window.roomAssets='+JSON.stringify(assets)+'</script>\n'+
  '<script type="importmap">'+JSON.stringify({imports})+'</script>\n'+
  '<script type="module">import "whale-scene"</script>'
const html=String(await room('index.html')).replace('<link rel="stylesheet" href="./room.css">',()=>style)
  .replace('<script type="module" src="./scene.js"></script>',()=>entry)
if(!html.includes('window.roomAssets=')||!html.includes(style))throw Error('房间入口已变更，请同步预览构建脚本。')
const destination=process.argv[2]?resolve(process.argv[2]):new URL('../鲸屿-江南水院-3D.html',import.meta.url)
await writeFile(destination,html)
console.log(String(destination),Buffer.byteLength(html))
