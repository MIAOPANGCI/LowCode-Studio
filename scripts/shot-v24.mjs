import { spawn } from 'node:child_process'
import fs from 'node:fs'
const EDGE='C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE='http://127.0.0.1:3001', PORT=9971
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const lg=await (await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin123'})})).json()
const child=spawn(EDGE,['--headless=new','--disable-gpu','--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${PORT}`,'--user-data-dir=./.tmp-v24','about:blank'],{stdio:'ignore'})
for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)break}catch{}await sleep(300)}
const tab=await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE+'/login')}`,{method:'PUT'})).json()
const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r,{once:true}))
let seq=0; const pend=new Map()
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){pend.get(m.id).resolve(m.result);pend.delete(m.id)}})
const send=(method,params={})=>new Promise(res=>{const i=++seq;pend.set(i,{resolve:res});ws.send(JSON.stringify({id:i,method,params}))})
const ev=async x=>(await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true})).result?.value
const shot=async n=>{const {data}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync('shots/'+n+'.png',Buffer.from(data,'base64'))}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1050,deviceScaleFactor:1,mobile:false})
await sleep(1000)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({token:lg.token,user:lg.user})}))`)

// 1) 设计器：列顺序 + 表单分组
await send('Page.navigate',{url:BASE+'/designer/4'}); await sleep(3000)
await ev(`(() => { const b=[...document.querySelectorAll('.canvas-block')].find(x=>x.innerText.includes('经验教训台账')); b&&b.dispatchEvent(new MouseEvent('click',{bubbles:true})); return !!b })()`)
await sleep(1400)
await ev(`(() => { const sec=[...document.querySelectorAll('.dz-right .panel-section')].find(x=>x.innerText.includes('列顺序')); sec&&sec.scrollIntoView({block:'start'}); return !!sec })()`)
await sleep(800)
await shot('v24-1-col-order')
await ev(`(() => { const sec=[...document.querySelectorAll('.dz-right .panel-section')].find(x=>x.innerText.includes('新建表单布局')); sec&&sec.scrollIntoView({block:'start'}); return !!sec })()`)
await sleep(800)
await shot('v24-2-groups')

// 2) 必填定位（经验教训新建，切到别的 tab 再点创建）
await send('Page.navigate',{url:BASE+'/app/4'}); await sleep(3000)
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='新建'); b&&b.click(); return !!b })()`)
await sleep(1500)
await ev(`(() => { const t=[...document.querySelectorAll('.form-tab')][1]; t&&t.click(); return !!t })()`)
await sleep(700)
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='创建'); b&&b.click(); return !!b })()`)
await sleep(900)
await shot('v24-3-required-jump')
console.log('定位结果:', await ev(`({tab: document.querySelector('.form-tab.active')?.innerText.replace(/\\s+/g,' ').trim(), errs:[...document.querySelectorAll('.el-form-item__error')].map(e=>e.innerText.trim()), flash: document.querySelector('.field-flash')?.dataset.field})`))
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)
await sleep(600)

// 3) 流程：时间触发配置 + 通知插入字段
await send('Page.navigate',{url:BASE+'/flows'}); await sleep(2800)
await ev(`(() => { const c=[...document.querySelectorAll('.flow-card')].find(x=>x.innerText.includes('交付到期提醒')); const b=c&&[...c.querySelectorAll('button')].find(x=>x.textContent.trim()==='编辑'); b&&b.click(); return !!b })()`)
await sleep(1600)
await ev(`(() => { const d=document.querySelector('.el-dialog'); const t=[...d.querySelectorAll('textarea, input')].find(x=>(x.value||'').includes('交付日期')); t&&t.scrollIntoView({block:'center'}); return !!t })()`)
await sleep(600)
await shot('v24-4-notify-insert')
console.log('通知区:', await ev(`(() => { const d=document.querySelector('.el-dialog'); const s=[...d.querySelectorAll('.el-select')].find(x=>x.innerText.includes('插入字段')); return {hasInsert: !!s, trigger: [...d.querySelectorAll('.el-form-item')].find(i=>i.innerText.includes('触发时机'))?.querySelector('.el-select')?.innerText.trim()} })()`))
// 4) 新建流程：时间字段触发
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)
await sleep(600)
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.innerText.includes('新建流程')); b&&b.click(); return !!b })()`)
await sleep(1400)
await ev(`(() => {
  const item=[...document.querySelectorAll('.el-dialog .el-form-item')].find(i=>i.innerText.includes('触发时机'))
  item?.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))
  return true
})()`)
await sleep(700)
await ev(`(() => {
  const pops=[...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p=>getComputedStyle(p).display!=='none'&&p.getBoundingClientRect().width>0)
  const box=pops[pops.length-1]
  const o=box&&[...box.querySelectorAll('.el-select-dropdown__item')].find(x=>x.innerText.includes('时间字段到达'))
  o&&o.click(); return !!o
})()`)
await sleep(900)
await shot('v24-5-time-trigger')
console.log('时间触发面板:', await ev(`(() => { const d=document.querySelector('.el-dialog'); return d?d.innerText.replace(/\s+/g,' ').slice(0,180):'no-dialog' })()`))
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)
await sleep(500)

// 5) 分享页
await send('Page.navigate',{url:BASE+'/s/'+process.argv[2]}); await sleep(3200)
await shot('v24-6-share')
ws.close(); child.kill(); process.exit(0)
