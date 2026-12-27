import { emptyLife, validLife } from './life.js'
import { emptyInterests, validInterests } from './interests.js'
import { advanceRoom, emptyNotebook, validNotebook } from './notebook.js'
import { emptyCharacter, validCharacter } from './character.js'
import { emptyLeisure, validLeisure } from './leisure.js'
import { consistentDraft, validHope } from './hope.js'

// The DSH room has no access to cookies, sibling frames or the host's storage.
// The parent transfers one purpose-specific MessagePort on iframe load.
let sharedFrame=null
function ensureFrameChannel(){
  if(sharedFrame)return sharedFrame
  let port,sequence=0
  const pending=new Map()
  const ready=new Promise(resolve=>{
    function receive(event){
      if(event.source!==parent||event.origin!==location.origin||
        event.data!=='whale-life-v1'||event.ports.length!==1)return
      port=event.ports[0]
      port.onmessage=({data})=>pending.get(data?.id)?.(data.result)
      window.removeEventListener('message',receive)
      resolve()
    }
    window.addEventListener('message',receive)
  })
  sharedFrame=async (channel,event,timeoutMs=7000)=>{
    const id=++sequence
    const timeout=AbortSignal.timeout(timeoutMs)
    const fail=new Promise((_,reject)=>timeout.onabort=()=>reject(Error('连接超时')))
    try{
      await Promise.race([ready,fail])
      const response=new Promise(resolve=>pending.set(id,resolve))
      port.postMessage(channel==='life'?{id,event}:{id,channel,event})
      return await Promise.race([response,fail])
    }finally{
      timeout.onabort=null
      pending.delete(id)
    }
  }
  return sharedFrame
}

function localTransport(){
  let presence
  function attach(){presence??=new EventSource('./present')}
  window.addEventListener('pagehide',()=>{presence?.close();presence=null})
  window.addEventListener('pageshow',attach)
  attach()
  return async event=>{
    const response=await fetch('./life',{
      method:'POST',headers:{'Content-Type':'application/json','X-Whale-Island':'1'},
      body:JSON.stringify(event),redirect:'error',signal:AbortSignal.timeout(5500),
    })
    if(response.ok||response.status===409)return response.json()
    throw Error('无法连接本机存档')
  }
}

function localBridgeTransport(){
  return async event=>{
    const ms=event?.action==='speak'?10000:6500
    const response=await fetch('./bridge',{
      method:'POST',headers:{'Content-Type':'application/json','X-Whale-Island':'1'},
      body:JSON.stringify(event),redirect:'error',signal:AbortSignal.timeout(ms),
    })
    if(response.ok||response.status===400)return response.json()
    throw Error('无法连接本机网桥')
  }
}

const isLocal=()=>location.hostname==='127.0.0.1'&&/^\/[a-f0-9-]{36}\/index\.html$/.test(location.pathname)

export function roomTransport(){
  if(location.protocol==='file:')return null
  if(window.parent!==window){
    const send=ensureFrameChannel()
    return event=>send('life',event)
  }
  if(isLocal())return localTransport()
  return null
}

export function bridgeTransport(){
  if(location.protocol==='file:')return null
  if(window.parent!==window){
    const send=ensureFrameChannel()
    return event=>send('bridge',event,event?.action==='speak'?11000:7500)
  }
  if(isLocal())return localBridgeTransport()
  return null
}

export function connectLife(send,changed,localTime=Date.now){
  const preview=!send
  let state=emptyLife(),status=preview?'preview':'loading'
  let mind=preview?emptyInterests():null
  let notebook=preview?emptyNotebook():null
  let character=preview?emptyCharacter():null
  let leisure=preview?emptyLeisure():null
  let hope=null,draft=null
  let busy=false,offset=0,flight=0,lastResponse=0,reading=false
  const now=()=>localTime()+offset
  async function request(event){
    const sync=event.type==='sync',own=event.type==='own'||event.type==='pursuit'||event.type==='practice'
    if(sync&&(reading||busy)||!sync&&(busy||status==='loading'||status==='offline'))return false
    if(sync)reading=true
    if(!sync&&!own)busy=true
    const ticket=++flight
    const base=own?state.version:state.edit
    const command=sync?event:{...event,base}
    const previous=status
    let problem=false,updated=false,success=false
    try{
      const result=preview?advanceRoom(state,mind,notebook,command,localTime(),character,leisure,hope,draft):await send(command)
      if(!result||!validLife(result.state)||!Number.isSafeInteger(result.now)||
        result.mind!==undefined&&!validInterests(result.mind)||
        result.notebook!==undefined&&!validNotebook(result.notebook)||
        result.character!==undefined&&(!validCharacter(result.character)||!result.notebook||result.character.since!==result.mind?.since)||
        result.leisure!==undefined&&(!validLeisure(result.leisure)||!result.character||result.leisure.since!==result.mind.since)||
        result.hope!=null&&(!result.leisure||!validHope(result.hope,result.leisure))||
        result.draft!=null&&!consistentDraft(result.draft,result.hope,result.leisure,result.mind)||
        typeof result.conflict!=='boolean')throw Error('未收到可用的存档')
      if(result.state.version>=state.version){
        updated=state.version!==result.state.version||Boolean(mind)!==Boolean(result.mind)||
          Boolean(notebook)!==Boolean(result.notebook)||Boolean(character)!==Boolean(result.character)||
          Boolean(leisure)!==Boolean(result.leisure)||Boolean(hope)!==Boolean(result.hope)||draft?.at!==result.draft?.at
        state=result.state
        mind=result.mind??null
        notebook=result.notebook??null
        character=result.character??null
        leisure=result.leisure??null
        hope=result.hope??null
        draft=result.draft??null
        offset=result.now-localTime()
      }
      if(ticket>=lastResponse)status=preview?'preview':'ready'
      problem=result.conflict&&!own
      success=!result.conflict
    }catch{
      if(ticket>=lastResponse)status='offline'
    }finally{
      lastResponse=Math.max(lastResponse,ticket)
      if(sync)reading=false
      if(!sync&&!own)busy=false
    }
    if(updated||problem||previous!==status||!sync&&!own)changed({type:event.type,problem,success,previous})
    return success
  }
  return {
    get state(){return state},get mind(){return mind},get notebook(){return notebook},
    get character(){return character},get leisure(){return leisure},get hope(){return hope},
    get draft(){return draft},
    get status(){return status},get busy(){return busy},
    now,request,sync:()=>request({type:'sync'}),
  }
}
