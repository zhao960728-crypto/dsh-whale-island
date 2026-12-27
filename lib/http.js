import { readFile, stat } from 'node:fs/promises'
import { validCommand } from './room/notebook.js'
import { BRIDGE_CLIENT_ERRORS } from './bridge.js'

const roomFile=new URL('../鲸屿-江南水院-3D.html',import.meta.url)
const base={
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin',
}
export async function serveRoom(req,res,{standalone=false,signal}={}){
  if(req.method!=='GET'&&req.method!=='HEAD'){
    res.writeHead(405,{Allow:'GET, HEAD'})
    return res.end()
  }
  try{
    const html=req.method==='GET'?await readFile(roomFile,{signal}):undefined
    const length=html?.length??(await stat(roomFile)).size
    if(res.destroyed||signal?.aborted)return
    const transport=standalone?"connect-src 'self'; frame-ancestors 'none'":"frame-ancestors 'self'"
    res.writeHead(200,{...base,
      'Content-Type':'text/html; charset=utf-8',
      'Content-Length':length,
      'Cache-Control':'no-cache',
      'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'; "+transport,
    })
    res.end(html)
  }catch{
    if(res.destroyed||signal?.aborted)return
    res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'})
    res.end('水院暂时无法打开，请检查房间文件。')
  }
}

function createReply(res,signal){
  return function reply(status,body={}){
    if(res.destroyed||signal?.aborted)return
    res.writeHead(status,{...base,'Content-Type':'application/json; charset=utf-8',
      'Cache-Control':'no-store',...(status===405?{Allow:'POST'}:{}),...(status===413?{Connection:'close'}:{})})
    res.end(JSON.stringify(body))
  }
}

async function readJsonPost(req,reply,maxBytes){
  if(req.method!=='POST'){reply(405);return null}
  const h=req.headers
  if(h['x-whale-island']!=='1'||(h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin')||
    (h.origin&&(!h.host||(h.origin!=='http://'+h.host&&h.origin!=='https://'+h.host)))){
    reply(403)
    return null
  }
  if(h['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json'){reply(415);return null}
  if(Number(h['content-length'])>maxBytes){reply(413);return null}
  try{
    const chunks=[]
    let size=0
    for await(const bytes of req){
      size+=bytes.length
      if(size>maxBytes){reply(413);return null}
      chunks.push(bytes)
    }
    return JSON.parse(Buffer.concat(chunks).toString())
  }catch{
    reply(400)
    return null
  }
}

// Both readers use this bounded protocol, not a generic file or SQL endpoint.
// The DSH parent performs same-origin requests on behalf of its opaque frame.
export async function serveLife(req,res,archive,signal){
  const reply=createReply(res,signal)
  const event=await readJsonPost(req,reply,1024)
  if(event===null)return
  if(!validCommand(event))return reply(400)
  if(signal?.aborted||res.destroyed)return
  try{
    const result=archive.update(event)
    return reply(result.conflict?409:200,result)
  }catch{
    // Report failure without exposing usernames, absolute paths or database details.
    return reply(503)
  }
}

export async function serveBridge(req,res,bridge,signal){
  const reply=createReply(res,signal)
  const payload=await readJsonPost(req,reply,4096)
  if(payload===null)return
  if(signal?.aborted||res.destroyed)return
  try{
    const result=await bridge.handle(payload)
    if(signal?.aborted||res.destroyed)return
    const status=!result.ok&&BRIDGE_CLIENT_ERRORS.has(result.reason)?400:200
    return reply(status,result)
  }catch{
    return reply(503)
  }
}
