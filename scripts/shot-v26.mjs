import { spawn } from 'node:child_process'
import fs from 'node:fs'
const EDGE='C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE='http://127.0.0.1:3001', PORT=10011
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const lg=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin123'})})).json()
const child=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--user-data-dir=./.tmp-v26','about:blank'],{stdio:'ignore'})
for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)break}catch{}await sleep(300)}
const tab=await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE+'/login')}`,{method:'PUT'})).json()
const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r,{once:true}))
let seq=0; const pend=new Map()
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id).resolve(m.result);pend.delete(m.id)}})
const send=(method,params={})=>new Promise(res=>{const i=++seq;pend.set(i,{resolve:res});ws.send(JSON.stringify({id:i,method,params}))})
const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value
const shot=async n=>{const {data}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('shots/'+n+'.png',Buffer.from(data,'base64'))}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1080,deviceScaleFactor:1,mobile:false})
await sleep(1000)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({token:lg.token,user:lg.user})}))`)

// 1) 版式模板编辑（12 列）
await send('Page.navigate',{url:BASE+'/settings'}); await sleep(3000)
await ev(`(() => { const t=[...document.querySelectorAll('.el-tabs__item')].find(x=>x.innerText.includes('导出模板')); t&&t.click(); return !!t })()`)
await sleep(1500)
await ev(`(() => {
  const cell=[...document.querySelectorAll('td')].find(td=>td.innerText.includes('经验教训单'))
  const row=cell&&cell.closest('tr')
  const b=row&&[...row.querySelectorAll('button')].find(x=>x.innerText.trim()==='编辑')
  b&&b.click(); return !!b
})()`)
await sleep(2200)
console.log('列数:', await ev(`(() => { const d=[...document.querySelectorAll('.el-dialog')].find(x=>x.getBoundingClientRect().width>0); const n=[...d.querySelectorAll('.el-input-number input')][0]; return { colInput: n?.value, rows: d.querySelectorAll('.grid-row').length } })()`))
await shot('v26-1-template-grid')
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)
await sleep(700)

// 2) 图片多张（经验教训新建）
await send('Page.navigate',{url:BASE+'/app/4'}); await sleep(3000)
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='新建'); b&&b.click(); return !!b })()`)
await sleep(1800)
await ev(`(() => { const t=[...document.querySelectorAll('.form-tab')].find(x=>x.innerText.includes('对比图片')); t&&t.click(); return !!t })()`)
await sleep(800)
console.log('图片提示:', await ev(`(() => { const d=document.querySelector('.el-dialog'); return [...d.querySelectorAll('.tiny.muted')].map(x=>x.innerText.trim()).filter(t=>t.includes('张')).slice(0,2) })()`))
await shot('v26-2-image-multi')

// 3) 导出弹窗（CSV / Excel）
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)
await sleep(700)
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='导出'); b&&b.click(); return !!b })()`)
await sleep(1300)
await shot('v26-3-export')
await ev(`(() => { document.querySelectorAll('.el-dialog__headerbtn').forEach(b=>b.click()); return true })()`)
await sleep(600)

// 4) 流程：时间触发 + 测试运行
await send('Page.navigate',{url:BASE+'/flows'}); await sleep(2800)
await ev(`(() => { const c=[...document.querySelectorAll('.flow-card')].find(x=>x.innerText.includes('交付到期提醒')); const b=c&&[...c.querySelectorAll('button')].find(x=>x.textContent.trim()==='编辑'); b&&b.click(); return !!b })()`)
await sleep(1800)
await shot('v26-4-time-trigger')
console.log('时间触发:', await ev(`(() => { const d=document.querySelector('.el-dialog'); return [...d.querySelectorAll('.el-select')].map(s=>s.innerText.replace(/\\s+/g,' ').trim()).slice(0,5) })()`))
ws.close(); child.kill(); process.exit(0)
