window.__ModuleLoader__.load({
  id: 'dsh-whale-island',
  factory(require) {
    const { createElement, useMemo } = require('react')
    function roomFrame() {
      let active
      function connect(event){
        const frame=event.currentTarget
        const channel=new MessageChannel()
        active?.close()
        active=channel.port1
        const port=active
        port.onmessage=async ({data})=>{
          if(!data||!Number.isSafeInteger(data.id)||!data.event)return
          if(data.channel!==undefined&&data.channel!=='life'&&data.channel!=='bridge')return
          const bridge=data.channel==='bridge'
          const endpoint=bridge?'/dsh-whale-island/room/bridge':'/dsh-whale-island/room/life'
          let result=null
          try{
            const response=await fetch(endpoint,{
              method:'POST',headers:{'Content-Type':'application/json','X-Whale-Island':'1'},
              body:JSON.stringify(data.event),credentials:'same-origin',redirect:'error',
              signal:AbortSignal.timeout(bridge?(data.event?.action==='speak'?10000:6500):5500),
            })
            if(response.ok||response.status===409||(bridge&&response.status===400))result=await response.json()
          }catch{}
          port.postMessage({id:data.id,result})
        }
        // A sandboxed frame has an opaque origin. Only this frame gets the port.
        frame.contentWindow.postMessage('whale-life-v1','*',[channel.port2])
      }
      return createElement('iframe', {
        title: '小屿的江南水院',
        src: '/dsh-whale-island/room/index.html',
        onLoad:connect,
        ref:node=>{if(!node)active?.close()},
        allowFullScreen: true,
        sandbox: 'allow-scripts',
        referrerPolicy: 'no-referrer',
        style: {
          width: '100%', height: 'clamp(360px, 100dvh - 158px, 1080px)',
          display: 'block', border: 0, borderRadius: 16, background: '#172e30',
        },
      })
    }
    function Courtyard() {
      return useMemo(roomFrame,[])
    }
    function apply(ctx) {
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section', id: 'dsh-whale-island', order: 8, label: () => '鲸屿',
      }, Courtyard))
    }
    return { apply, inject: ['slots'] }
  },
})
