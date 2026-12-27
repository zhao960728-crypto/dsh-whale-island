import {bookTitle,pages,activitiesToRemember,dayAt,habits,habitLine,recall,rainy} from './life.js'
import {connectLife} from './link.js'
import {activeIdea,latest,motifFor,plantSubject,practiced,profile} from './interests.js'
import {discovery,reflection,remark,routineLine,wondering,thought} from './wishes.js'
import {cardFor,clearWater,pairedWith} from './notebook.js'
import {emptyCharacter,original} from './character.js'
import {paintCourtyard} from './sketch.js'
import {practiceLength} from './leisure.js'
import {inkReply,origin,recollection,replyFallback,reunionLine,seasonalAside,thread} from './voice.js'
import {resumePlan} from './plans.js'
import {deriveKeepsakes} from './keepsakes.js'
import {createInkPad} from './inkpad.js'
import {formatLocalJournal} from './focus.js'
import {conditions} from './climate.js'
import {buildGallery,chunkBackupForImport} from './gallery.js'

const $=id=>document.getElementById(id)
const names={tea:'喝茶',window:'看窗外',read:'读书',watch:'看水院',water:'浇花',rest:'歇一会儿'}
const thoughts={
  read:'有一句话，合上书还在心里念。',tea:'刚才的茶，凉一点更香。',
  window:'我喜欢月洞门框住的那一小片天。',water:'刚才去照看了窗边的花。',
  watch:'池子里有两片云，一碰就散了。',sleep:'刚刚睡了一觉。',rest:'刚刚靠着坐榻歇了一会儿。',
  work:'我在书案前理了理思路。',think:'刚才走了会儿神。屋里真静。'
}

export function companion({send,act,motion,ui,sky,display,bridge,almanac,onKeepsakes,audio}){
  const leaf=$('memory'),actions=$('paperActions')
  let view='',intent,automatic='',returnAfter='',ready=false,lastEdit=-1,warning='',timer=0
  let lastHint=0,focusId='',noticed,recorded,paintKey='',gardenStage=-1
  let quietUntil=0,seconds=0,finishSpeaking=0
  let keepsakes=[],activeKeepsake=''
  let bridgeStatus=null,bridgeChecked=false,bridgeBusy=false,bridgeNotice=''
  let replyDraft='',replySent='',replyAnswer='',replySource='',replyBusy=false
  let letterMemory={entries:[],reflections:[]},memoryFetched=false,reflectAttempted=false
  let inkPad=null,inkTone='dark',inkAnswer='',inkSource='',inkSummary='',inkBusy=false
  let speakBusy=false,exportBusy=false,backupBusy=false
  let bridgeTicket=0,memoryTicket=0,speakTicket=0,correspondenceTicket=0
  const polishCache=new Map(),polishInflight=new Set()
  const heard=[]
  const link=connectLife(send,changed)
  const callBridge=typeof bridge==='function'?bridge:typeof bridge?.handle==='function'?payload=>bridge.handle(payload):null
  const currentAlmanac=()=>typeof almanac==='function'?almanac():(almanac||null)
  const hasRemoteTts=()=>Boolean(callBridge&&link.status!=='preview'&&bridgeStatus?.enabled&&bridgeStatus?.ttsEnabled&&bridgeStatus?.configured&&audio?.speakAudio)
  const hasLocalTts=()=>Boolean(audio?.speakLocal&&(typeof audio.canSpeakLocal!=='function'||audio.canSpeakLocal()))
  const canSpeak=()=>hasRemoteTts()||hasLocalTts()
  function syncKeepsakes(){
    keepsakes=deriveKeepsakes({
      state:link.state,
      mind:link.mind,
      notebook:link.notebook,
      leisure:link.leisure,
      hope:link.hope,
      letters:letterMemory.entries.length?letterMemory:null,
    })
    onKeepsakes?.(keepsakes)
  }
  function bridgeContext(me,info){
    return {
      weather:weather(),
      season:info?.season,
      term:info?.term,
      pentad:info?.pentad||info?.houLabel,
      motif:me?.idea?.motif??me?.last?.motif,
      pose:link.state.own?.kind??link.state.last?.kind,
    }
  }
  async function maybeReflect(){
    if(!callBridge||link.status==='preview'||reflectAttempted)return
    if(!bridgeStatus?.enabled||!bridgeStatus?.configured||letterMemory.entries.length<2)return
    reflectAttempted=true
    try{
      const res=await callBridge({action:'reflect'})
      if(res?.ok)await refreshMemory()
    }catch{}
  }
  async function refreshMemory(limit=6){
    if(!callBridge||link.status==='preview')return
    memoryFetched=true
    const ticket=++memoryTicket
    try{
      const res=await callBridge({action:'memory',limit})
      if(ticket!==memoryTicket)return
      if(res?.ok){
        letterMemory={
          entries:Array.isArray(res.entries)?res.entries:[],
          reflections:Array.isArray(res.reflections)?res.reflections:[],
        }
        syncKeepsakes()
        if(view==='letter'||view==='reply'||view==='ink')draw()
        maybeReflect()
      }
    }catch{}
  }
  async function ensureBridgeStatus(){
    if(!callBridge||link.status==='preview'||bridgeChecked)return
    bridgeChecked=true
    const ticket=++bridgeTicket
    try{
      const res=await callBridge({action:'status'})
      if(ticket!==bridgeTicket)return
      if(res?.ok){
        bridgeStatus=res
        if(view==='letter'||view==='bridge'||view==='reply'||view==='ink')draw()
        maybeReflect()
      }
    }catch{}
  }
  function speak(line,duration){
    if(!line||seconds<finishSpeaking||heard.includes(line)||document.hidden||view)return
    heard.push(line)
    if(heard.length>16)heard.shift()
    finishSpeaking=seconds+Math.max(6,(duration||5000)/1000+.6)
    quietUntil=Math.max(quietUntil,link.now()+26000)
    ui.hint(line,duration)
  }
  const personal=()=>link.mind&&profile(link.mind,link.state,link.now(),link.notebook,link.character,link.leisure,link.hope,link.draft)
  const preferences=()=>({...habits(link.state,link.now()),personal:available()?personal():null})
  const available=()=>['ready','preview'].includes(link.status)
  const weather=()=>sky().weather
  let pair=null,showEarlier=false,gallery=[],galleryPos=0,paintedGalleryPos=0,latestPainting=null
  function formatCstIso(ts){
    const d=new Date((Number.isFinite(ts)?ts:Date.now())+8*3600000)
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`
  }
  function paintGallerySlot(){
    const canvas=$('postcard')
    if(!canvas)return
    const info=currentAlmanac()
    if(galleryPos>0&&gallery[galleryPos]){
      const item=gallery[galleryPos]
      paintCourtyard(canvas,item.motif,item.card.level,item.card.seed,item.card,info)
    }else if(latestPainting){
      const {painting,howMany,card}=latestPainting
      paintCourtyard(canvas,painting.motif,howMany,painting.observed,card,info)
    }else if(gallery[0]){
      const item=gallery[0]
      paintCourtyard(canvas,item.motif,item.card.level,item.card.seed,item.card,info)
    }
    paintedGalleryPos=galleryPos
  }
  function showStudy(){
    const show=view==='letter'&&available()&&(!!paintKey||gallery.length>0)
    if(!show||!pair||galleryPos>0)showEarlier=false
    $('studies').hidden=!show
    $('postcard').hidden=!show||showEarlier
    $('earlier').hidden=!show||!showEarlier
    const hasGallery=show&&gallery.length>=2
    if($('galleryNav'))$('galleryNav').hidden=!hasGallery
    if(hasGallery&&$('galleryIndex'))$('galleryIndex').textContent=(galleryPos+1)+'/'+gallery.length
    if($('saveStudy'))$('saveStudy').hidden=!show
    const compare=$('compare')
    compare.hidden=!show||!pair||galleryPos>0
    compare.textContent=showEarlier?'看新画':({sprout:'看新芽',bud:'看花苞',rain:'看雨时'})[pair?.motif]||'看原画'
  }
  $('compare').onclick=()=>{
    if(!pair||view!=='letter'||galleryPos>0)return
    if(!showEarlier)paintCourtyard($('earlier'),pair.motif,pair.level,pair.observed,pair,currentAlmanac())
    showEarlier=!showEarlier
    showStudy()
  }
  function stepGallery(delta){
    if(gallery.length<2||view!=='letter')return
    galleryPos=(galleryPos+delta+gallery.length)%gallery.length
    showEarlier=false
    paintGallerySlot()
    showStudy()
  }
  if($('galleryPrev'))$('galleryPrev').onclick=()=>stepGallery(-1)
  if($('galleryNext'))$('galleryNext').onclick=()=>stepGallery(1)
  if($('saveStudy')){
    $('saveStudy').onclick=()=>{
      if(view!=='letter')return
      const canvas=showEarlier&&$('earlier')&&!$('earlier').hidden?$('earlier'):$('postcard')
      if(!canvas||typeof canvas.toBlob!=='function')return
      const item=gallery[galleryPos]
      const ts=item?.at||latestPainting?.painting?.at||link.now()
      const motifPart=item?.motifName?'-'+item.motifName:''
      const filename='鲸屿写生-'+formatCstIso(ts)+motifPart+'.png'
      canvas.toBlob(blob=>{
        if(!blob)return
        if(triggerBlobDownload(filename,blob))ui.hint('已保存画笺《'+filename+'》',3600)
      },'image/png')
    }
  }
  function updated(){
    const {state,status}=link
    document.documentElement.dataset.save=status
    const pos=state.book?.page
    const reading=document.querySelector('#actions [data-pose=read]')
    reading.textContent=pos!=null?'续读':'阅读'
    reading.title=pos!=null?'《'+bookTitle+'》第 '+(pos+1)+' 页':'和小屿一起读书'
    syncKeepsakes()
    if(link.mind){
      gallery=buildGallery(link.notebook,link.mind)
      if(galleryPos>=gallery.length)galleryPos=0
      const painting=latest(link.mind,'paint')
      const howMany=practiced(link.mind,'paint')
      const card=cardFor(link.notebook,painting)
      const partner=pairedWith(link.notebook,card)||original(link.character,link.notebook,card)
      const info=currentAlmanac()
      const key=painting?JSON.stringify([card||[painting.at,painting.observed,painting.motif,howMany],partner?.at,info?.note||'']):''
      const growth=practiced(link.mind,'garden')
      if(key!==paintKey||growth!==gardenStage){
        const canvas=$('postcard')
        if(key!==paintKey){
          showEarlier=false
          galleryPos=0
          paintedGalleryPos=0
          pair=partner
          latestPainting=painting?{painting,howMany,card}:null
          const earlier=$('earlier')
          earlier.getContext('2d').clearRect(0,0,earlier.width,earlier.height)
          if(painting)paintCourtyard(canvas,painting.motif,howMany,painting.observed,card,info)
          else canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height)
        }
        display(growth,painting?canvas:null)
        paintKey=key
        gardenStage=growth
        showStudy()
      }
    }
  }
  function firstVisit(){
    if(!available()||ready)return
    ready=true
    quietUntil=link.now()+30000
    const {own,last}=link.state
    const p=personal()
    const practicedAt=p?.leisure?.days.at(-1)?.at??0
    const known=!!(p?.idea||p?.last||own||last||link.state.book)
    if(known)motion.restore(own,link.now(),own&&!p?.idea&&own.at>=practicedAt&&(!last||own.at>last.at)?sky():null,true)
    if(link.status==='preview')ui.hint('单页预览 · 启动独立版可与 DSH 共用存档',8000)
    else if(!p)ui.hint('重启 DSH NEXT 后，小屿就能接着做自己的事。')
    else if(p.idea)speak(reflection(p),6800)
    else{
      // Leave older questions in the letter. Only a fresh, still relevant
      // discovery can carry a conversation over a short change of room.
      const fresh=t=>t&&p.now>=t&&p.now-t<300000&&(!own||t>=own.at)
      if(practicedAt>p.last?.at&&fresh(practicedAt)&&!p.hope?.answer)speak(recollection(p))
      else if(fresh(p.last?.at)&&p.intention?.source.at===p.last.at)speak(thought(p))
      else if(!p.last&&last&&fresh(last.at))speak('上次我们一起'+names[last.kind]+'，今天呢？')
      else{
        const lastTouch=Math.max(own?.at??0,last?.at??0,link.state.book?.at??0)
        const awayMs=lastTouch>0&&link.now()>lastTouch?link.now()-lastTouch:0
        if(awayMs>=2*3600000)speak(reunionLine(awayMs,currentAlmanac()||{},weather(),link.now()),6400)
      }
    }
    if(link.status!=='preview'){
      if(!bridgeChecked)ensureBridgeStatus()
      if(!memoryFetched)refreshMemory()
    }
    if(view==='book')openBook()
  }
  function changed({type,problem,success,previous}){
    const {state}=link
    const background=type==='own'||type==='pursuit'||type==='practice'
    const remote=(type==='sync'||background)&&ready&&state.edit!==lastEdit
    lastEdit=state.edit
    if(problem||remote){
      warning=problem?'另一边已更新，请再选一次':previous==='offline'?'':'另一边已更新'
      intent=null
      if(view==='reset'||view==='forget'||view==='book'&&!state.book)view='letter'
      if(!view&&problem)ui.hint('书签已更新，点书卷看看吧。')
    }
    if(type==='reset'&&success||(remote||problem)&&!state.book&&!state.last&&!state.own)motion.restore(null,link.now())
    updated()
    if(link.status==='offline'&&previous!=='offline'){
      ui.hint('暂时无法保存 · 正在重连',9500)
    }else if(previous==='offline'&&available()){
      ui.hint('已重新连接本机存档')
      if(ready&&view==='book'&&!state.book)view='letter'
    }
    firstVisit()
    if(view&&(!background||view==='letter'||remote||previous!==link.status))draw()
  }
  function button(label,handler,kind='',id=''){
    const b=document.createElement('button')
    b.type='button'
    if(id)b.id=id
    b.className=kind
    b.textContent=label
    b.onclick=handler
    b.disabled=link.busy
    actions.append(b)
  }
  function write(event){
    warning=''
    const result=link.request(event)
    if(view)draw()
    return result
  }
  function hide(){
    if(!view)return false
    view=''
    focusId=''
    const needReset=galleryPos!==0||paintedGalleryPos!==0
    galleryPos=0
    showEarlier=false
    if(needReset)paintGallerySlot()
    leaf.hidden=true
    audio?.stopSpeech?.()
    if($('replyForm'))$('replyForm').hidden=true
    if($('inkForm'))$('inkForm').hidden=true
    if($('bridgeForm'))$('bridgeForm').hidden=true
    if($('letterMemory'))$('letterMemory').hidden=true
    showStudy()
    ui.dismissHint()
    return true
  }
  function fold(){
    if(!hide())return false
    motion.release()
    return true
  }
  function openBook(){
    if(!available()||link.busy)return
    write({type:'read',page:link.state.book?.page??0,sky:weather()})
  }
  function open(next){
    warning=''
    view=next
    draw()
  }
  function openKeepsake(id){
    if(!available())return false
    const item=keepsakes.find(k=>k.id===id)
    if(!item)return false
    activeKeepsake=id
    open('keepsake')
    return true
  }
  function syncBridgeInputs(){
    if($('bridgeUrl'))$('bridgeUrl').value=bridgeStatus?.baseUrl||''
    if($('bridgeModel'))$('bridgeModel').value=bridgeStatus?.model||''
    if($('bridgeKey'))$('bridgeKey').value=''
    if($('bridgeEnabled'))$('bridgeEnabled').checked=Boolean(bridgeStatus?.enabled)
    if($('bridgeWeatherLive'))$('bridgeWeatherLive').checked=bridgeStatus?.weatherLive??true
    if($('bridgeTtsEnabled'))$('bridgeTtsEnabled').checked=Boolean(bridgeStatus?.ttsEnabled)
    if($('bridgeTtsModel'))$('bridgeTtsModel').value=bridgeStatus?.ttsModel||'tts-1'
    if($('bridgeTtsVoice'))$('bridgeTtsVoice').value=bridgeStatus?.ttsVoice||'nova'
    if($('bridgeSyncDir'))$('bridgeSyncDir').value=bridgeStatus?.syncDir||''
  }
  async function openBridge(){
    if(!callBridge||link.status==='preview')return
    const ticket=++bridgeTicket
    bridgeNotice=''
    open('bridge')
    syncBridgeInputs()
    bridgeBusy=true
    draw()
    try{
      const res=await callBridge({action:'status'})
      if(ticket!==bridgeTicket)return
      if(res?.ok){
        bridgeStatus=res
        bridgeChecked=true
        syncBridgeInputs()
      }else{
        bridgeNotice='暂时无法读取接口配置'
      }
    }catch{
      if(ticket===bridgeTicket)bridgeNotice='暂时无法读取接口配置'
    }finally{
      if(ticket===bridgeTicket){
        bridgeBusy=false
        if(view==='bridge')draw()
      }
    }
  }
  async function saveBridge(){
    if(!callBridge||bridgeBusy)return
    const ticket=++bridgeTicket
    const baseUrl=$('bridgeUrl')?.value.trim()||''
    const model=$('bridgeModel')?.value.trim()||''
    const apiKey=$('bridgeKey')?.value.trim()||''
    const enabled=Boolean($('bridgeEnabled')?.checked)
    const weatherLive=$('bridgeWeatherLive')?.checked??true
    const ttsEnabled=Boolean($('bridgeTtsEnabled')?.checked)
    const ttsModel=$('bridgeTtsModel')?.value.trim()||'tts-1'
    const ttsVoice=$('bridgeTtsVoice')?.value.trim()||'nova'
    const syncDir=$('bridgeSyncDir')?.value.trim()||''
    const payload={action:'configure',enabled,baseUrl,model,weatherLive,ttsEnabled,ttsModel,ttsVoice,syncDir}
    if(apiKey)payload.apiKey=apiKey
    bridgeBusy=true
    bridgeNotice=''
    warning=''
    draw()
    try{
      const res=await callBridge(payload)
      if(ticket!==bridgeTicket)return
      if(res?.ok){
        bridgeStatus=res
        bridgeChecked=true
        polishCache.clear()
        syncBridgeInputs()
        bridgeNotice='已保存本机接口配置'
      }else{
        const reasons={
          'invalid-base-url':'接口地址仅支持 https:// 或本机 localhost / 127.0.0.1',
          'invalid-model':'模型名称格式无效',
          'invalid-api-key':'密钥格式无效',
          'invalid-tts-model':'语音模型名称格式无效',
          'invalid-tts-voice':'音色名称格式无效',
          'invalid-sync-dir':'同步目录需为本机绝对路径，不能含 ..',
        }
        warning=reasons[res?.reason]||'保存未成功（'+(res?.reason||'请稍后再试')+'）'
      }
    }catch{
      if(ticket===bridgeTicket)warning='本机接口暂未响应'
    }finally{
      if(ticket===bridgeTicket){
        bridgeBusy=false
        if(view==='bridge')draw()
      }
    }
  }
  async function clearBridgeKey(){
    if(!callBridge||bridgeBusy)return
    const ticket=++bridgeTicket
    bridgeBusy=true
    bridgeNotice=''
    warning=''
    draw()
    try{
      const res=await callBridge({action:'configure',apiKey:null})
      if(ticket!==bridgeTicket)return
      if(res?.ok){
        bridgeStatus=res
        polishCache.clear()
        syncBridgeInputs()
        bridgeNotice='已清除已存密钥'
      }else{
        warning='未能清除密钥'
      }
    }catch{
      if(ticket===bridgeTicket)warning='本机接口暂未响应'
    }finally{
      if(ticket===bridgeTicket){
        bridgeBusy=false
        if(view==='bridge')draw()
      }
    }
  }
  async function clearLettersMemory(){
    if(!callBridge||bridgeBusy)return
    const ticket=++bridgeTicket
    ++memoryTicket
    bridgeBusy=true
    bridgeNotice=''
    warning=''
    draw()
    try{
      const res=await callBridge({action:'memory_clear'})
      if(ticket!==bridgeTicket)return
      if(res?.ok){
        letterMemory={entries:[],reflections:[]}
        replySent='';replyAnswer='';replySource=''
        inkAnswer='';inkSource='';inkSummary=''
        reflectAttempted=false
        syncKeepsakes()
        bridgeNotice='已清空往来短笺与长期印象'
        open('bridge')
      }else{
        warning='未能清空长信记忆'
      }
    }catch{
      if(ticket===bridgeTicket)warning='本机接口暂未响应'
    }finally{
      if(ticket===bridgeTicket){
        bridgeBusy=false
        if(view==='clearLetters'||view==='bridge')draw()
      }
    }
  }
  function triggerBlobDownload(filename,blob){
    if(!blob||typeof URL?.createObjectURL!=='function')return false
    const url=URL.createObjectURL(blob)
    try{
      const a=document.createElement('a')
      a.href=url
      a.download=filename
      a.hidden=true
      document.body?.appendChild?.(a)
      a.click?.()
      a.remove?.()
      setTimeout(()=>URL.revokeObjectURL?.(url),1500)
      return true
    }catch(err){
      URL.revokeObjectURL?.(url)
      throw err
    }
  }
  function triggerMarkdownDownload(filename,markdown){
    if(typeof Blob!=='function')return false
    return triggerBlobDownload(filename,new Blob([markdown],{type:'text/markdown;charset=utf-8'}))
  }
  async function exportBackup(){
    if(!callBridge||bridgeBusy||backupBusy)return null
    backupBusy=true
    bridgeNotice=''
    warning=''
    draw()
    try{
      const res=await callBridge({action:'export_backup'})
      if(res?.ok&&res.backup){
        const filename=res.filename||'鲸屿长信备份-'+formatCstIso(link.now())+'.json'
        if(typeof Blob==='function'){
          triggerBlobDownload(filename,new Blob([JSON.stringify(res.backup,null,2)],{type:'application/json;charset=utf-8'}))
        }
        bridgeNotice='已导出长信备份《'+filename+'》'
        return res
      }
      warning='未能导出长信备份'
      return null
    }catch{
      warning='本机接口暂未响应'
      return null
    }finally{
      backupBusy=false
      if(view==='bridge')draw()
    }
  }
  async function importBackupObject(parsed){
    if(!callBridge||backupBusy)return null
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||parsed.schema!==1){
      warning='备份文件格式无效'
      if(view==='bridge')draw()
      return null
    }
    const chunks=chunkBackupForImport(parsed,2800)
    if(!chunks.length){
      bridgeNotice='备份中没有可恢复的短笺记录'
      if(view==='bridge')draw()
      return {importedEntries:0,importedReflections:0,skipped:0}
    }
    backupBusy=true
    bridgeNotice=''
    warning=''
    draw()
    let importedEntries=0,importedReflections=0,skipped=0
    try{
      for(const chunk of chunks){
        const res=await callBridge({action:'import_backup',backup:chunk})
        if(!res?.ok){
          warning='恢复未全部完成（'+(res?.reason||'格式校验未通过')+'）'
          return null
        }
        importedEntries+=res.importedEntries||0
        importedReflections+=res.importedReflections||0
        skipped+=res.skipped||0
      }
      await refreshMemory()
      syncKeepsakes()
      bridgeNotice='已恢复 '+importedEntries+' 条短笺、'+importedReflections+' 条印象'+(skipped?'（跳过重复 '+skipped+' 条）':'')
      return {importedEntries,importedReflections,skipped}
    }catch{
      warning='本机接口暂未响应'
      return null
    }finally{
      backupBusy=false
      if(view==='bridge')draw()
    }
  }
  function triggerBackupImport(){
    const input=$('backupFile')
    if(!input||bridgeBusy||backupBusy)return
    input.value=''
    input.click?.()
  }
  const utf8Bytes=typeof TextEncoder==='function'
    ? (()=>{const enc=new TextEncoder();return s=>enc.encode(s).length})()
    : s=>s.length*3
  function chunkSyncBundleClient(parsed,maxBytes=2800){
    const chunks=[]
    const fits=obj=>utf8Bytes(JSON.stringify({action:'sync_import',bundle:obj}))<=maxBytes
    if(fits(parsed))return [parsed]
    if(parsed.room&&typeof parsed.room==='object'){
      const wholeRoom={schema:1,kind:'whale-sync',room:parsed.room}
      if(fits(wholeRoom)){
        chunks.push(wholeRoom)
      }else{
        const r=parsed.room
        const since=r.mind?.since??0
        const baseRoom=(first=false)=>({
          state:{...r.state,days:[]},
          mind:{...r.mind,journal:[],idea:first?r.mind.idea:null},
          notebook:{schema:1,sightings:[],cards:[]},
          character:emptyCharacter(since),
          leisure:{schema:1,since,days:[]},
        })
        let cur=baseRoom(true)
        let hasItems=false
        let emittedRoom=false
        const flushRoom=()=>{
          chunks.push({schema:1,kind:'whale-sync',room:cur})
          emittedRoom=true
          cur=baseRoom(false)
          hasItems=false
        }
        const sources=[
          [()=>cur.state.days,r.state?.days||[]],
          [()=>cur.mind.journal,r.mind?.journal||[]],
          [()=>cur.notebook.sightings,r.notebook?.sightings||[]],
          [()=>cur.notebook.cards,r.notebook?.cards||[]],
          [()=>cur.leisure.days,r.leisure?.days||[]],
        ]
        for(const [getArr,items] of sources){
          for(const item of items){
            const arr=getArr()
            arr.push(item)
            if(fits({schema:1,kind:'whale-sync',room:cur})){
              hasItems=true
              continue
            }
            arr.pop()
            if(hasItems||!emittedRoom)flushRoom()
            const nextArr=getArr()
            nextArr.push(item)
            if(fits({schema:1,kind:'whale-sync',room:cur})){
              hasItems=true
            }else{
              nextArr.pop()
            }
          }
        }
        if(hasItems||!emittedRoom){
          chunks.push({schema:1,kind:'whale-sync',room:cur})
        }
      }
    }
    if(parsed.letters&&typeof parsed.letters==='object'){
      const letterChunks=chunkBackupForImport(parsed.letters,Math.max(400,maxBytes-160))
      for(const lc of letterChunks){
        chunks.push({schema:1,kind:'whale-sync',letters:lc})
      }
    }
    return chunks
  }
  async function syncDirectory(){
    if(!callBridge||bridgeBusy||backupBusy)return null
    backupBusy=true
    bridgeNotice=''
    warning=''
    draw()
    try{
      const res=await callBridge({action:'sync_dir'})
      if(res?.ok){
        await link.sync()
        await refreshMemory()
        syncKeepsakes()
        bridgeNotice='目录同步完成：'+(res.roomChanged?'水院记忆已合并，':'')+'新增短笺 '+(res.importedEntries||0)+' 条、印象 '+(res.importedReflections||0)+' 条'
        return res
      }
      warning=res?.reason==='invalid-sync-dir'?'请先填写并保存有效的本机同步目录绝对路径':'目录同步未完成（'+(res?.reason||'请稍后再试')+'）'
      return null
    }catch{
      warning='本机接口暂未响应'
      return null
    }finally{
      backupBusy=false
      if(view==='bridge')draw()
    }
  }
  async function exportSync(){
    if(!callBridge||bridgeBusy||backupBusy)return null
    backupBusy=true
    bridgeNotice=''
    warning=''
    draw()
    try{
      const res=await callBridge({action:'sync_export'})
      if(res?.ok&&res.bundle){
        const filename=res.filename||'whale-sync-'+formatCstIso(link.now())+'.json'
        if(typeof Blob==='function'){
          triggerBlobDownload(filename,new Blob([JSON.stringify(res.bundle,null,2)],{type:'application/json;charset=utf-8'}))
        }
        bridgeNotice='已导出同步包《'+filename+'》'
        return res
      }
      warning='未能导出同步包'
      return null
    }catch{
      warning='本机接口暂未响应'
      return null
    }finally{
      backupBusy=false
      if(view==='bridge')draw()
    }
  }
  async function importSyncObject(parsed){
    if(!callBridge||backupBusy)return null
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||parsed.schema!==1||parsed.kind!=='whale-sync'){
      warning='同步包格式无效'
      if(view==='bridge')draw()
      return null
    }
    const chunks=chunkSyncBundleClient(parsed,2800)
    if(!chunks.length){
      bridgeNotice='同步包中没有可合并的内容'
      if(view==='bridge')draw()
      return {roomChanged:false,importedEntries:0,importedReflections:0,skipped:0}
    }
    backupBusy=true
    bridgeNotice=''
    warning=''
    draw()
    let roomChanged=false,importedEntries=0,importedReflections=0,skipped=0
    try{
      for(const chunk of chunks){
        const res=await callBridge({action:'sync_import',bundle:chunk})
        if(!res?.ok){
          warning='同步合并未完成（'+(res?.reason||'校验未通过')+'）'
          return null
        }
        roomChanged=roomChanged||Boolean(res.roomChanged)
        importedEntries+=res.importedEntries||0
        importedReflections+=res.importedReflections||0
        skipped+=res.skipped||0
      }
      await link.sync()
      await refreshMemory()
      syncKeepsakes()
      bridgeNotice='同步合并完成：'+(roomChanged?'水院记忆已更新，':'')+'新增短笺 '+importedEntries+' 条、印象 '+importedReflections+' 条'+(skipped?'（跳过重复 '+skipped+' 条）':'')
      return {roomChanged,importedEntries,importedReflections,skipped}
    }catch{
      warning='本机接口暂未响应'
      return null
    }finally{
      backupBusy=false
      if(view==='bridge')draw()
    }
  }
  function triggerSyncImport(){
    const input=$('syncFile')
    if(!input||bridgeBusy||backupBusy)return
    input.value=''
    input.click?.()
  }
  async function exportJournal(){
    if(exportBusy||!available())return null
    exportBusy=true
    draw()
    try{
      const me=personal(),info=currentAlmanac()||{},s=link.state
      const bookPage=Number.isInteger(s.book?.page)?s.book.page:null
      const growth=link.mind?practiced(link.mind,'garden'):0
      const stageLabels=['静静立在窗边','新梢已抽嫩叶','枝头含着花苞','山茶正值花开']
      const painting=link.mind?latest(link.mind,'paint'):null
      const personalNote=(me?reflection(me):'')||memoryText()
      const weatherKey=weather()
      const weatherLabel=conditions[weatherKey]||weatherKey
      let result=null
      if(callBridge&&link.status!=='preview'){
        try{
          const snapshot={
            term:info.term||'',
            pentad:info.pentad||info.houLabel||'',
            weather:weatherLabel,
            bookTitle,
            ...(bookPage!==null?{bookPage:bookPage+1}:{}),
            gardenStage:stageLabels[Math.max(0,Math.min(3,growth))]||'',
            ...(painting?.motif?{latestMotif:painting.motif}:{}),
            ...(personalNote?{personalNote:String(personalNote).slice(0,160)}:{}),
            keepsakes:keepsakes.map(k=>({name:k.name,spot:k.spot,summary:k.summary})).slice(0,12),
          }
          const res=await callBridge({action:'export_journal',snapshot})
          if(res?.ok&&typeof res.markdown==='string'){
            result={filename:res.filename||'鲸屿纪念册.md',markdown:res.markdown}
          }
        }catch{}
      }
      if(!result){
        result=formatLocalJournal({
          now:link.now(),
          almanac:info,
          weather:weatherKey,
          bookTitle,
          bookPage,
          gardenStage:growth,
          personalNote,
          keepsakes,
          entries:letterMemory.entries,
          reflections:letterMemory.reflections,
        })
      }
      triggerMarkdownDownload(result.filename,result.markdown)
      ui.hint('已导出《'+result.filename+'》',4200)
      return result
    }finally{
      exportBusy=false
      if(view)draw()
    }
  }
  async function speakText(text){
    const line=String(text||'').trim()
    if(!line||!canSpeak()||speakBusy)return
    const trimmed=[...line].slice(0,120).join('')
    const ticket=++speakTicket
    let played=false
    if(hasRemoteTts()){
      speakBusy=true
      draw()
      try{
        const res=await callBridge({action:'speak',text:trimmed})
        if(!view||ticket!==speakTicket)return
        if(res?.ok&&res.audioBase64){
          played=await audio.speakAudio(res.audioBase64)
        }
      }catch{}finally{
        if(ticket===speakTicket){
          speakBusy=false
          if(view)draw()
        }
      }
    }
    if(!played&&view&&ticket===speakTicket&&hasLocalTts()){
      played=Boolean(audio.speakLocal(trimmed))
    }
    if(!played&&view&&ticket===speakTicket){
      ui.hint('暂时无法轻声朗读')
    }
  }
  function renderLetterMemory(){
    const box=$('letterMemory')
    if(!box)return
    if(view!=='letter'&&view!=='reply'){
      box.hidden=true
      box.replaceChildren()
      return
    }
    const items=[]
    const refs=(letterMemory.reflections||[]).slice(-2).reverse()
    for(const ref of refs){
      const text=ref?.summary||ref
      if(text)items.push('长情印象：'+text)
    }
    if(!items.length&&(letterMemory.entries||[]).length){
      const latest=letterMemory.entries.at(-1)
      const u=latest?.userText||latest?.user_text
      if(u)items.push('前次短笺：「'+(u.length>22?u.slice(0,22)+'…':u)+'」')
    }
    if(!items.length){
      box.hidden=true
      box.replaceChildren()
      return
    }
    box.replaceChildren(...items.map(text=>{
      const row=document.createElement('div')
      row.className='mem-item'
      row.textContent=text
      return row
    }))
    box.hidden=false
  }
  async function submitCorrespondence({message,context,fallback,localSource,onSuccess}){
    const ticket=++correspondenceTicket
    const info=currentAlmanac()||{}
    let answer='',sourceTag='',recalled=null,recordedOnline=false
    if(callBridge&&link.status!=='preview'){
      try{
        const res=await callBridge({action:'reply',message,context})
        recalled=res?.recalled??null
        if(res?.ok&&typeof res.text==='string'&&res.text.trim()){
          answer=res.text.trim()
          sourceTag='小屿回语'
          recordedOnline=true
        }
      }catch{}
    }
    if(ticket!==correspondenceTicket)return null
    if(!answer){
      answer=fallback(recalled)
      sourceTag='本地回语'
      if(callBridge&&link.status!=='preview'){
        try{
          await callBridge({action:'record_letter',userText:message,replyText:answer,weather:weather(),term:info?.term||'',source:localSource})
        }catch{}
      }else{
        const entry={userText:message,replyText:answer,source:localSource,createdAt:link.now()}
        letterMemory={
          ...letterMemory,
          ...(localSource==='ink'?{hasInk:true,inkCount:(letterMemory.inkCount||0)+1}:{}),
          entries:[...letterMemory.entries,entry].slice(-12),
        }
        syncKeepsakes()
      }
    }
    if(ticket!==correspondenceTicket)return null
    if(callBridge&&link.status!=='preview'&&(recordedOnline||answer))refreshMemory()
    onSuccess?.({answer,sourceTag,recalled})
    return {answer,sourceTag,recalled}
  }
  function openReply(){
    warning=''
    view='reply'
    draw()
    if(callBridge&&link.status!=='preview'&&!memoryFetched)refreshMemory()
    if($('replyInput')){
      $('replyInput').value=replyDraft
      $('replyInput').focus({preventScroll:true})
    }
  }
  async function sendReply(){
    if(replyBusy)return
    const raw=$('replyInput')?$('replyInput').value:replyDraft
    const message=raw.trim()
    if(!message){
      warning='先写几个字再递给小屿吧'
      draw()
      $('replyInput')?.focus({preventScroll:true})
      return
    }
    const trimmed=[...message].slice(0,160).join('')
    replyDraft=trimmed
    replyBusy=true
    warning=''
    draw()
    const me=personal(),info=currentAlmanac()||{}
    try{
      await submitCorrespondence({
        message:trimmed,
        context:bridgeContext(me,info),
        fallback:recalled=>replyFallback(trimmed,me,sky(),info,recalled),
        localSource:'local',
        onSuccess({answer,sourceTag}){
          replySent=trimmed
          replyAnswer=answer
          replySource=sourceTag
          replyDraft=''
          if($('replyInput'))$('replyInput').value=''
        },
      })
    }finally{
      replyBusy=false
      if(view==='reply')draw()
    }
  }
  function ensureInkPad(){
    if(inkPad)return inkPad
    const canvas=$('inkCanvas')
    if(!canvas)return null
    inkPad=createInkPad(canvas)
    inkPad.setInk(inkTone)
    return inkPad
  }
  function openInk(){
    warning=''
    view='ink'
    draw()
    ensureInkPad()
  }
  async function sendInk(){
    if(inkBusy)return
    const pad=ensureInkPad()
    if(!pad?.hasInk()){
      warning='先在宣纸上落几笔墨吧'
      draw()
      return
    }
    const summary=pad.summarize()
    const promptMsg='【宣纸落墨】'+summary.summary
    inkBusy=true
    warning=''
    draw()
    const me=personal(),info=currentAlmanac()||{}
    try{
      await submitCorrespondence({
        message:promptMsg,
        context:{...bridgeContext(me,info),ink:summary.tone},
        fallback:()=>inkReply(summary,info,weather(),link.now()),
        localSource:'ink',
        onSuccess({answer,sourceTag}){
          audio?.playChime?.('ink')
          inkAnswer=answer
          inkSource=sourceTag
          inkSummary=summary.summary
        },
      })
    }finally{
      inkBusy=false
      if(view==='ink')draw()
    }
  }
  function requestPolish(baseNote,me,info){
    if(!callBridge||link.status==='preview'||!baseNote)return baseNote
    if(!bridgeChecked)ensureBridgeStatus()
    if(!bridgeStatus?.enabled||!bridgeStatus?.configured)return baseNote
    const key=baseNote+'|'+(info?.term||'')+'|'+weather()
    if(polishCache.has(key))return polishCache.get(key)
    if(!polishInflight.has(key)){
      polishInflight.add(key)
      callBridge({action:'polish',line:baseNote,context:bridgeContext(me,info)}).then(res=>{
        const polished=res?.ok&&typeof res.text==='string'?res.text.trim():''
        if(!polished)return
        if(polishCache.size>=32)polishCache.delete(polishCache.keys().next().value)
        polishCache.set(key,polished)
        if(view==='letter'&&polished!==baseNote&&$('personalLine').textContent===baseNote){
          $('personalLine').textContent=polished
        }
      }).catch(()=>{
      }).finally(()=>{
        polishInflight.delete(key)
      })
    }
    return baseNote
  }
  function memoryText(){
    const s=link.state,now=link.now()
    const line=habitLine(habits(s,now))
    if(line)return line
    if(s.own&&now>=s.own.at&&(!s.last||s.own.at>s.last.at)){
      if(now-s.own.at>=60*60000){
        const before={read:'在书架旁翻书',tea:'在茶案前喝茶',window:'在窗边看天',water:'在给花浇水',
          watch:'在水院散步',sleep:'已经睡下了',rest:'在榻上休息',work:'在看平板',think:'在想事情'}
        return '上次，我'+before[s.own.kind]+'。'
      }
      if(s.own.kind==='window'&&rainy(s.own.sky))return '我刚去听了雨。落在瓦上和落在水里，声音不一样。'
      return thoughts[s.own.kind]
    }
    if(s.last&&s.last.kind!=='read'&&s.last.kind!==s.book?.stop){
      const days=dayAt(now)-dayAt(s.last.at)
      return (days===0?'今天':days===1?'昨天':'上次')+'我们一起'+names[s.last.kind]+'。'
    }
    if(s.book?.page===pages.length-1)return '故事读完了。想从头再读一次也好。'
    return s.book?'书墙那边，给你留着位置。':rainy(weather())?'雨落在池子里，会有多少圈？':'想看看窗边的山茶，枝头是不是又冒了芽。'
  }
  function draw(){
    if(!view)return
    if(view==='keepsake'&&!keepsakes.some(k=>k.id===activeKeepsake))view='letter'
    leaf.hidden=false
    leaf.dataset.view=view
    leaf.dataset.warning=String(link.status==='offline'||!!warning)
    $('saveState').textContent=link.status==='offline'?'未保存 · 正在重连':link.status==='loading'?'找书签…':
      link.busy?'保存中…':warning||(link.status==='preview'?'预览 · 仅本次':'本机共用')
    if(actions.contains(document.activeElement))focusId=document.activeElement.id
    else if(document.activeElement!==document.body)focusId=''
    actions.replaceChildren()
    const title=$('leafTitle'),line=$('passage'),aside=$('aside')
    const s=link.state,p=s.book?.page??0
    const note=$('personalLine')
    note.textContent=''
    if($('replyForm'))$('replyForm').hidden=view!=='reply'
    if($('inkForm'))$('inkForm').hidden=view!=='ink'
    if($('bridgeForm'))$('bridgeForm').hidden=view!=='bridge'
    showStudy()
    aside.textContent=''
    renderLetterMemory()
    const info=currentAlmanac()
    if(!available()){
      if($('replyForm'))$('replyForm').hidden=true
      if($('inkForm'))$('inkForm').hidden=true
      if($('bridgeForm'))$('bridgeForm').hidden=true
      if($('letterMemory'))$('letterMemory').hidden=true
      title.textContent='小屿'
      line.textContent=link.status==='loading'?'让我找找上次的书签。':'暂时无法确认书签。连接恢复后再看看吧。'
      if(link.status==='offline')button('重新连接',link.sync,'primary')
    }else if(view==='book'){
      title.textContent=bookTitle+' · '+(p+1)+' / '+pages.length
      line.textContent=pages[p]
      const learned=preferences()?.preferred
      aside.textContent=learned==='tea'?'照旧，歇下来喝口茶？':learned==='window'?
        '要不要一起去窗边看看？':s.book?.stop?'书签还夹在这一页。':p===pages.length-1?'故事读完了。':''
      button('喝杯茶',()=>act('tea','story'),'','withTea')
      button(rainy(weather())?'听会儿雨':'去窗边',()=>act('window','story'),'','byWindow')
      if(p+1<pages.length){
        button('下一页',()=>write({type:'next',page:p,sky:weather()}),'primary','nextPage')
      }else button('从头读',()=>write({type:'reread',page:p,sky:weather()}),'primary','reread')
    }else if(view==='letter'){
      title.textContent='小屿的信'
      const me=personal(),own=reflection(me)
      const memory=!me?.idea&&recollection(me)
      const newest=memory&&me.leisure.days.at(-1).at>me.last?.at
      const answer=me?.character?.wish
      const paired=answer&&(answer.finished===me.last?.at||answer.from===me.last?.at||answer.changed===me.last?.at)
      const baseNote=newest?memory:own||memoryText()
      const displayNote=requestPolish(baseNote,me,info)
      note.textContent=displayNote
      line.textContent=s.book?recall(s):''
      const recent=me?.hope?.answer?.at??me?.hope?.changed?.at
      const related=newest&&recent===me.leisure.days.at(-1).at
      const freshPair=paired&&me.last&&dayAt(me.last.at)===dayAt(me.now)
      const thoughtOfIt=(related||!freshPair&&!newest)&&thread(me,related)
      const existingAside=thoughtOfIt||(newest?origin(me):!paired&&memory||wondering(me)||routineLine(me)||(own?habitLine(habits(s,link.now())):''))
      aside.textContent=existingAside||seasonalAside(me,{...(info||{}),weather:weather(),avoid:heard})
      if(s.book||s.last||s.own||me?.idea||me?.last)button('整理记忆',()=>open('manage'),'','manageLife')
      button(exportBusy?'整理中…':'导出纪念册',exportJournal,'','exportJournal')
      if($('exportJournal')&&exportBusy)$('exportJournal').disabled=true
      if(callBridge&&link.status!=='preview')button('接口',openBridge,'','bridgeSettings')
      button('寄一语',openReply,'','openReply')
      button('落墨',openInk,'','openInk')
      if(canSpeak()&&displayNote)button(speakBusy?'朗读中…':'轻声听',()=>speakText(note.textContent),'','speakLine')
      if(s.book)button('接着读',()=>act('read'),'primary','readAgain')
      else button('随心去吧',fold,'primary','letGo')
    }else if(view==='keepsake'){
      const item=keepsakes.find(k=>k.id===activeKeepsake)
      title.textContent=item.name
      note.textContent=item.spot+(item.dateText?' · '+item.dateText:'')
      line.textContent=item.detail
      aside.textContent=item.summary
      button('看看信笺',()=>open('letter'),'','backLetter')
      button('合上',fold,'primary','closeKeepsake')
    }else if(view==='reply'){
      title.textContent='寄一语'
      if(replyAnswer){
        note.textContent=replyAnswer
        aside.textContent=[replySent?'你：「'+replySent+'」':'',replySource].filter(Boolean).join(' · ')
      }else{
        aside.textContent=info?.note?info.note+'，想对小屿说什么？':'写一句近况或问候，小屿会回你。'
      }
      button('返回',()=>open('letter'),'','replyBack')
      if(canSpeak()&&replyAnswer)button(speakBusy?'朗读中…':'轻声听',()=>speakText(replyAnswer),'','speakReply')
      button(replyBusy?'小屿在看…':'递给小屿',sendReply,'primary','sendReply')
      if(replyBusy&&$('sendReply'))$('sendReply').disabled=true
    }else if(view==='ink'){
      title.textContent='宣纸落墨'
      if(inkAnswer){
        note.textContent=inkAnswer
        aside.textContent=[inkSummary,inkSource].filter(Boolean).join(' · ')
      }else{
        aside.textContent=info?.note?info.note+'，在宣纸上写几笔或画一笔，小屿能看出来。':'在宣纸上随手落墨，写字或画一小枝花都好。'
      }
      button('返回',()=>open('letter'),'','inkBack')
      if(canSpeak()&&inkAnswer)button(speakBusy?'朗读中…':'轻声听',()=>speakText(inkAnswer),'','speakInk')
      button(inkBusy?'小屿在看…':'递给小屿',sendInk,'primary','sendInk')
      if(inkBusy&&$('sendInk'))$('sendInk').disabled=true
    }else if(view==='bridge'){
      title.textContent='本机接口'
      if($('bridgeKeyHint'))$('bridgeKeyHint').textContent=bridgeStatus?.maskedKey?'已存 '+bridgeStatus.maskedKey:'未设置'
      aside.textContent=bridgeNotice||'仅保存在本机存档目录，密钥不回显、不上传他处。'
      button('返回',()=>open('letter'),'','bridgeBack')
      if(bridgeStatus?.configured||bridgeStatus?.maskedKey){
        button('清除密钥',clearBridgeKey,'danger','clearBridgeKey')
      }
      button(exportBusy?'整理中…':'导出纪念册',exportJournal,'','exportJournalBridge')
      button(backupBusy?'处理中…':'立即同步目录',syncDirectory,'','syncDirBtn')
      button(backupBusy?'处理中…':'导出同步包',exportSync,'','exportSyncBtn')
      button(backupBusy?'处理中…':'合并同步包',triggerSyncImport,'','importSyncBtn')
      button(backupBusy?'备份中…':'备份长信',exportBackup,'','exportBackupBtn')
      button(backupBusy?'恢复中…':'恢复长信',triggerBackupImport,'','importBackupBtn')
      button('清空长信记忆',()=>open('clearLetters'),'danger','clearLettersBtn')
      button(bridgeBusy?'保存中…':'保存',saveBridge,'primary','saveBridge')
      if(exportBusy&&$('exportJournalBridge'))$('exportJournalBridge').disabled=true
      if(bridgeBusy||backupBusy){
        if($('saveBridge'))$('saveBridge').disabled=true
        if($('clearBridgeKey'))$('clearBridgeKey').disabled=true
        if($('clearLettersBtn'))$('clearLettersBtn').disabled=true
        if($('exportBackupBtn'))$('exportBackupBtn').disabled=true
        if($('importBackupBtn'))$('importBackupBtn').disabled=true
        if($('syncDirBtn'))$('syncDirBtn').disabled=true
        if($('exportSyncBtn'))$('exportSyncBtn').disabled=true
        if($('importSyncBtn'))$('importSyncBtn').disabled=true
      }
    }else if(view==='clearLetters'){
      title.textContent='清空长信记忆？'
      line.textContent='将抹去所有往来短笺、宣纸留墨记录与长期印象；书签、画作与山茶经历不受影响。此操作无法撤销。'
      button('取消',()=>open('bridge'),'','cancelClearLetters')
      button('确认清空',clearLettersMemory,'danger','confirmClearLetters')
    }else if(view==='manage'){
      title.textContent='我们的记忆'
      const routine=routineLine(personal())
      line.textContent=[routine,habitLine(habits(s,link.now()))].filter(Boolean).join('')||'一点一点熟悉就好。'
      const me=personal()
      if(s.days.length||me?.mind.journal.some(x=>x.at>=me.mind.since)||
          me?.notebook?.sightings.some(x=>x.at>=me.mind.since))button('放下习惯',()=>open('forget'),'','dropHabit')
      button('清空记忆',()=>open('reset'),'danger','clearLife')
      button('返回',()=>open('letter'),'primary')
    }else{
      const reset=view==='reset'
      title.textContent=reset?'清空记忆？':'放下习惯？'
      line.textContent=reset?'书签、相处记录、画作、山茶新枝和小屿的观察都会清空。此操作无法撤销。':
        '保留书签、画作、山茶和手头的事。放下彼此的习惯、小屿积累的偏好、练过的动作、短句和以后的打算。'
      button('取消',()=>open('letter'))
      button(reset?'确认清空':'确认放下',async()=>{
        if(await write({type:reset?'reset':'forget'})){
          intent=null
          open('letter')
        }
      },'danger','confirmLife')
    }
    if(!link.busy&&focusId){
      const target=$(focusId)
      if(target&&actions.contains(target))target.focus({preventScroll:true})
      focusId=''
    }
  }
  function select(key,source){
    if(key==='pause')return
    noticed=null
    const book=link.state.book
    const together=(key==='tea'||key==='window')&&view==='book'&&book
    const page=together?book.page:null
    hide()
    intent=null
    returnAfter=source==='object'&&['tea','water','work'].includes(key)?key:''
    automatic=''
    if(key==='read'){
      open('book')
      openBook()
    }else if(key==='letter'){
      const needReset=galleryPos!==0||paintedGalleryPos!==0
      galleryPos=0
      showEarlier=false
      if(needReset)paintGallerySlot()
      open('letter')
      link.sync()
    }else if(activitiesToRemember.includes(key)){
      const event={type:'share',kind:key,sky:weather(),from:page}
      if(source==='story'||together){
        returnAfter=key
        write(event).then(ok=>{
          if(ok&&key===returnAfter)ui.hint(key==='tea'?'书签夹好了，陪你喝杯茶。':rainy(event.sky)?'书签夹好了，一起听雨吧。':'书签夹好了，去窗边看看。')
        })
      }else if(link.status==='offline'){
        ui.hint('暂时无法保存，这次先陪你坐坐。')
      }else intent={event,edit:link.state.edit}
    }
  }
  function see(s){
    if(s.mode!=='pause'&&!document.hidden)seconds=s.elapsed??link.now()/1000
    const wish=s.wish
    // A performance already under way when the link went down must not
    // become a new finish as a side effect of reconnecting to the archive.
    if(s.mode==='auto'&&(s.practice||wish)&&!available()){
      recorded=s.practice||wish
      return
    }
    if(s.later&&s.mode==='auto'&&!s.leaving&&s.pose===s.goal&&s.settle===1&&noticed!==s.later){
      noticed=s.later
      // She may have been on her way when the other entrance took over.
      if(available()&&!resumePlan(personal(),s.later,s.goal)){
        motion.release()
        return
      }
      if(available())speak(s.reason,5400)
    }
    if(s.practice&&s.mode==='auto'&&!s.leaving){
      const piece=s.practice
      if(noticed!==piece&&s.pose===s.goal&&recorded!==piece){
        noticed=piece
        if(s.age<.5&&!view&&available()&&!document.hidden&&(piece.level<2||link.now()>=quietUntil))speak(s.reason,5200)
      }
      if(recorded===piece||s.pose!==s.goal||s.settle<1||s.age<practiceLength(piece)||
          view||document.hidden||link.busy||!link.leisure||!available())return
      recorded=piece
      const current=personal()?.spark
      if(!current||current.from!==piece.from||current.kind!==piece.kind||
         current.cue!==piece.cue||current.form!==piece.form||current.level!==piece.level||current.draft!==piece.draft)return
      link.request({type:'practice',kind:piece.kind,from:piece.from,...piece.draft!=null&&{draft:piece.draft}}).then(ok=>{
        if(!ok||view||noticed!==piece||document.hidden)return
        const p=personal(),done=p?.leisure?.days.at(-1)
        if(done?.from!==piece.from)return
        const related=done.at===(p.hope?.answer?.at??p.hope?.changed?.at)
        speak(related?thread(p):recollection(p),related?8000:6500)
      })
      return
    }
    if(wish&&wish!==noticed&&s.mode==='auto'&&!s.leaving){
      noticed=wish
      if(!wish.quiet&&available()&&(wish.began===null||link.now()-wish.began>60000))speak(s.reason,5800)
    }
    if(s.mode==='pause'||s.leaving||s.pose!==s.goal||s.settle<1)return
    if(intent&&s.mode===intent.event.kind){
      const {event,edit}=intent
      intent=null
      if(edit===link.state.edit&&available())write(event)
    }
    if(returnAfter===s.mode&&s.age>=13){
      returnAfter=''
      motion.select('auto')
    }
    if(wish&&s.mode==='auto'&&link.mind){
      const start=wish.began===null
      if(wish===recorded||s.age<(start?3.7:6.2)||document.hidden||link.busy||!available())return
      recorded=wish
      const info=sky()
      const active=activeIdea(link.mind,link.now())
      if(start?active:active?.at!==wish.began)return
      if(start&&wish.topic==='paint'&&s.pose==='inspect'&&plantSubject(link.mind,link.now())!==wish.motif)return
      const motif=start&&s.pose!=='inspect'?motifFor(info):wish.motif
      const fish=s.pose==='watch'&&link.notebook&&clearWater(info)&&s.fish
      link.request({type:'pursuit',topic:wish.topic,began:wish.began,motif,
        kind:s.pose,sky:info.weather,night:!!info.night,needs:motion.needs(),...fish?{fish,bank:s.x<0?'west':'east'}:{}}).then(ok=>{
        if(ok&&!view&&noticed===wish&&!document.hidden){
          const p=personal()
          const missed=wish.guess&&s.pose==='watch'&&!fish&&clearWater(info)
          const formed=!start&&p?.intention&&(p.intention.changed??p.intention.source.at)===p.last?.at
          const line=missed?'这回没认清。先不猜了，等下次再看。':
            start?(fish&&p?.idea?discovery(p,p.idea.at):''):formed?thought(p):
              p?.hope&&(p.hope.began===p.last?.at||p.draft?.at===p.last?.at||
                p.rethink?.at===p.last?.at&&p.rethink.justPaused)?thread(p):remark(p)
          speak(line,6400)
        }
      })
      return
    }
    if(s.mode!=='auto'||s.age<3.8||!Object.hasOwn(thoughts,s.pose)||automatic===s.pose||
       document.hidden||link.busy||!available())return
    automatic=s.pose
    link.request({type:'own',kind:s.pose,sky:weather(),needs:motion.needs()})
    if(view)return
    if(link.now()-lastHint>60000&&
       (s.reason.includes('陪你')||s.reason.includes('给你留')||s.reason.includes('我们常'))){
      lastHint=link.now()
      speak(s.reason)
    }else if(s.aside&&link.now()>=quietUntil){
      // A passing thought can surface in a lull. Most remain in the pose
      // panel, with no extra message or entry in her journal.
      quietUntil=link.now()+120000
      speak(s.reason,5200)
    }
  }
  function refresh(){
    if(send&&!document.hidden)link.sync()
  }
  function watch(){
    clearInterval(timer)
    if(send&&!document.hidden){
      refresh()
      timer=setInterval(refresh,5000)
    }
  }
  $('fold').onclick=fold
  const replyInput=$('replyInput')
  if(replyInput){
    replyInput.oninput=e=>{replyDraft=e.target.value}
    replyInput.onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
        e.preventDefault()
        sendReply()
      }
    }
  }
  const inkClear=$('inkClear')
  if(inkClear){
    if(!$('inkUndo')&&inkClear.parentNode?.insertBefore){
      const undoBtn=document.createElement('button')
      undoBtn.type='button'
      undoBtn.id='inkUndo'
      undoBtn.textContent='退一笔'
      if(undoBtn.style)undoBtn.style.marginLeft='auto'
      if(inkClear.style)inkClear.style.marginLeft='0'
      undoBtn.onclick=()=>{
        ensureInkPad()?.undo?.()
        inkAnswer='';inkSource='';inkSummary=''
        warning=''
        if(view==='ink')draw()
      }
      inkClear.parentNode.insertBefore(undoBtn,inkClear)
    }
    inkClear.onclick=()=>{
      ensureInkPad()?.clear()
      inkAnswer='';inkSource='';inkSummary=''
      warning=''
      if(view==='ink')draw()
    }
  }
  for(const swatch of document.querySelectorAll?.('.ink-swatch')||[]){
    swatch.onclick=()=>{
      inkTone=swatch.dataset.ink||'dark'
      ensureInkPad()?.setInk(inkTone)
      for(const b of document.querySelectorAll?.('.ink-swatch')||[]){
        b.setAttribute('aria-pressed',String(b===swatch))
      }
    }
  }
  function bindJsonUpload(input,handler,tooLargeMsg,readErrMsg){
    if(!input)return
    input.onchange=async e=>{
      const file=e.target?.files?.[0]
      if(!file)return
      if(file.size>2*1024*1024){
        warning=tooLargeMsg
        if(view==='bridge')draw()
        return
      }
      try{
        await handler(JSON.parse(await file.text()))
      }catch{
        warning=readErrMsg
        if(view==='bridge')draw()
      }
    }
  }
  bindJsonUpload($('backupFile'),importBackupObject,'备份文件过大','无法读取该备份文件')
  bindJsonUpload($('syncFile'),importSyncObject,'同步包过大','无法读取该同步包')
  document.addEventListener('visibilitychange',watch)
  window.addEventListener('focus',refresh)
  window.addEventListener('pagehide',()=>clearInterval(timer))
  window.addEventListener('pageshow',watch)
  updated()
  firstVisit()
  watch()
  return {select,see,preferences,fold,openKeepsake,exportJournal,exportBackup,importBackupObject,syncDirectory,exportSync,importSyncObject,refresh:()=>{if(view)draw()}}
}
