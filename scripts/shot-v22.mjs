import { spawn } from 'node:child_process'
import fs from 'node:fs'
const EDGE='C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE='http://127.0.0.1:3001', PORT=9911
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const lg=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin123'})})).json()
const child=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--user-data-dir=./.tmp-v22','about:blank'],{stdio:'ignore'})
for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)break}catch{}await sleep(300)}
const tab=await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE+'/login')}`,{method:'PUT'})).json()
const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r,{once:true}))
let seq=0; const pend=new Map()
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id).resolve(m.result);pend.delete(m.id)}})
const send=(method,params={})=>new Promise(res=>{const i=++seq;pend.set(i,{resolve:res});ws.send(JSON.stringify({id:i,method,params}))})
const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value
const shot=async n=>{const {data}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('shots/'+n+'.png',Buffer.from(data,'base64'))}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false})
await sleep(1000)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({token:lg.token,user:lg.user})}))`)

// 1) 功能演示：新建弹窗（标签页）
await send('Page.navigate',{url:BASE+'/app/3'}); await sleep(3200)
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='新建'); b&&b.click(); return !!b })()`)
await sleep(1600)
await shot('v22-form-tabs')
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)
await sleep(700)

// 2) 快速登记：分组平铺
await ev(`(() => { const el=[...document.querySelectorAll('.block-card, section, div')].find(x=>x.innerText.trim().startsWith('快速登记') && x.querySelector('.el-form')) ; if(el) el.scrollIntoView({block:'center'}); return !!el })()`)
await sleep(900)
await shot('v22-form-grid')

// 3) 角色页
await send('Page.navigate',{url:BASE+'/users'}); await sleep(2600)
await ev(`(() => { const t=[...document.querySelectorAll('.el-tabs__item')].find(x=>x.innerText.includes('角色')); t&&t.click(); return !!t })()`)
await sleep(1200)
await shot('v22-roles')
await ev(`(() => { const c=[...document.querySelectorAll('.role-card')].find(x=>x.innerText.includes('销售专员')); const b=c&&[...c.querySelectorAll('button')].find(x=>x.innerText.trim()==='编辑权限'); b&&b.click(); return !!b })()`)
await sleep(1400)
await shot('v22-role-drawer')
ws.close(); child.kill(); process.exit(0)
