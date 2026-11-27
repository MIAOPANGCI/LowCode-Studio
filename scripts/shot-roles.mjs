import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const EDGE='C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT=9440, BASE='http://localhost:3001'
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const admin=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin123'})})).json()
const child=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--user-data-dir=./.tmp-shot2','about:blank'],{stdio:'ignore'})
for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)break}catch{}await sleep(300)}
const t=await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE+'/login')}`,{method:'PUT'})).json()
const ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r,{once:true}))
let id=0; const pend=new Map()
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id){const p=pend.get(m.id); if(p){pend.delete(m.id); p.resolve(m.result)}}})
const send=(method,params={})=>new Promise(res=>{const i=++id;pend.set(i,{resolve:res});ws.send(JSON.stringify({id:i,method,params}))})
const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result.value
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false})
const shot=async n=>{const {data}=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(path.join('shots',n+'.png'),Buffer.from(data,'base64'))}
for(let i=0;i<40;i++){ if((await ev('document.querySelectorAll(".login-box input").length'))>=2) break; await sleep(300) }
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({token:admin.token,user:admin.user})}))`)
await send('Page.navigate',{url:BASE+'/users'}); await sleep(3000)
await ev(`(()=>{const t=[...document.querySelectorAll('.el-tabs__item')].find(x=>x.innerText.includes('角色')); t&&t.click(); return true})()`)
await sleep(1200)
await shot('v5-roles')
await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新建角色')); b&&b.click(); return true})()`)
await sleep(1200)
await shot('v5-role-editor')
await ev(`document.querySelector('.el-drawer__close-btn')?.click()`)
await sleep(600)
await send('Page.navigate',{url:BASE+'/settings'}); await sleep(2600)
await ev(`(()=>{const t=[...document.querySelectorAll('.el-tabs__item')].find(x=>x.innerText.includes('分享链接')); t&&t.click(); return true})()`)
await sleep(1000)
await shot('v5-share-tab')
ws.close(); child.kill(); process.exit(0)
