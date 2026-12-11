import { spawn } from 'node:child_process'
import fs from 'node:fs'
const EDGE='C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE='http://127.0.0.1:3001', PORT=9581
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const admin=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin123'})})).json()
const child=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--user-data-dir=./.tmp-shot15','about:blank'],{stdio:'ignore'})
for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)break}catch{}await sleep(300)}
const tab=await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE+'/login')}`,{method:'PUT'})).json()
const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r,{once:true}))
let seq=0; const pend=new Map()
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id).resolve(m.result);pend.delete(m.id)}})
const send=(method,params={})=>new Promise(res=>{const i=++seq;pend.set(i,{resolve:res});ws.send(JSON.stringify({id:i,method,params}))})
const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride',{width:1560,height:1180,deviceScaleFactor:1,mobile:false})
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({token:admin.token,user:admin.user})}))`)
await send('Page.navigate',{url:BASE+'/settings'}); await sleep(2600)
await ev(`(() => { const t=[...document.querySelectorAll('.el-tabs__item')].find(x=>x.innerText.includes('导出模板')); t&&t.click(); return !!t })()`)
await sleep(900)
await ev(`(() => {
  const row=[...document.querySelectorAll('.el-table__body tr')].find(r=>r.innerText.includes('经验教训'))
  const b=row&&[...row.querySelectorAll('button')].find(x=>x.innerText.trim()==='预览')
  b&&b.click(); return !!b
})()`)
await sleep(2800)
const {data}=await send('Page.captureScreenshot',{format:'png'})
fs.writeFileSync('shots/v15-lesson-app.png',Buffer.from(data,'base64'))
ws.close(); child.kill(); process.exit(0)
