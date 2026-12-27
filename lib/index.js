import { createArchive } from './archive.js'
import { createBridge } from './bridge.js'
import { serveBridge, serveLife, serveRoom } from './http.js'

export const name = 'dsh-whale-island'
export const inject = ['webServer']

export function apply(ctx) {
  const archive=createArchive()
  const bridge=createBridge({archive})
  ctx.effect(()=>()=>{archive.close();bridge.close?.()})
  function route(path,serve){
    ctx.effect(()=>ctx.webServer.register({
      kind:'exact',path:'/dsh-whale-island/room/'+path,auth:'required',
      handler(req,res,peer){
        if(peer?.signal?.aborted!==false||(path==='life'||path==='bridge')&&peer.principal?.kind!=='owner'){
          res.writeHead(403)
          return res.end()
        }
        return serve(req,res,peer.signal)
      },
    }))
  }
  route('index.html',(req,res,signal)=>serveRoom(req,res,{signal}))
  route('life',(req,res,signal)=>serveLife(req,res,archive,signal))
  route('bridge',(req,res,signal)=>serveBridge(req,res,bridge,signal))
}
