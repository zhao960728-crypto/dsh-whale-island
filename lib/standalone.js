import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createArchive} from './archive.js'
import {createBridge} from './bridge.js'
import {serveRoom,serveLife,serveBridge} from './http.js'

// A private, short-lived origin for the local browser. No DSH process, fixed
// port, installation service or access to any other file is needed.
export async function openIsland({home,clock,idle=15000,initial=120000}={}){
  const archive=createArchive({home,clock})
  const bridge=createBridge({home,clock,archive})
  const prefix='/'+randomUUID()+'/'
  const connected=new Set()
  let authority,timer,stopping
  const server=createServer((req,res)=>{
    const path=req.url
    if(req.headers.host!==authority||!path.startsWith(prefix)){
      res.writeHead(404)
      return res.end()
    }
    if(path===prefix+'index.html'){
      if(!connected.size)defer(initial)
      return serveRoom(req,res,{standalone:true})
    }
    if(path===prefix+'life')return serveLife(req,res,archive)
    if(path===prefix+'bridge')return serveBridge(req,res,bridge)
    if(path===prefix+'present'&&req.method==='GET'&&req.headers.accept==='text/event-stream'){
      clearTimeout(timer)
      connected.add(res)
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'})
      res.write(':here\n\n')
      // A background tab can suspend its timers. Its open stream still
      // distinguishes it from the last closed window.
      res.on('close',()=>{
        connected.delete(res)
        if(!connected.size&&!stopping)defer(idle)
      })
      return
    }
    res.writeHead(404)
    res.end()
  })
  function defer(ms){
    clearTimeout(timer)
    timer=setTimeout(close,ms)
  }
  function close(){
    if(!stopping){
      clearTimeout(timer)
      stopping=new Promise(resolve=>server.close(()=>{archive.close();bridge.close?.();resolve()}))
      for(const res of connected)res.end()
      server.closeIdleConnections()
    }
    return stopping
  }
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',resolve)
  })
  authority='127.0.0.1:'+server.address().port
  defer(initial)
  return {url:'http://'+authority+prefix+'index.html',close}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const island=await openIsland()
  console.log(island.url)
  if(!process.argv.includes('--no-open')){
    const system=join(process.env.SystemRoot||'C:\\Windows','System32')
    const [cmd,...args]=process.platform==='win32'?[join(system,'rundll32.exe'),join(system,'url.dll')+',FileProtocolHandler']:
      process.platform==='darwin'?['open']:['xdg-open']
    const child=spawn(cmd,[...args,island.url],{stdio:'ignore',windowsHide:true})
    child.on('error',()=>console.error('请在浏览器打开上方的本机地址。'))
    child.unref()
  }
  process.once('SIGINT',island.close)
  process.once('SIGTERM',island.close)
}
