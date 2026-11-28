/** 验证自动化条件：关联表能选中、关联字段可选、无关联字段时给出提示 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9551
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-e2e10', 'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id) }
})
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++seq; pending.set(i, { resolve: res }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
const visibleOptions = () => ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => {
    const cs = getComputedStyle(p); return cs.display !== 'none' && p.getBoundingClientRect().width > 0
  })
  const box = pops[pops.length - 1]
  return box ? [...box.querySelectorAll('.el-select-dropdown__item')].map(o => o.innerText.trim()) : []
})()`)
const clickSelect = (idx) => ev(`(() => {
  const box = document.querySelector('.el-dialog .cond-box')
  const sels = [...box.querySelectorAll('.el-select__wrapper')]
  sels[${idx}]?.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true
})()`)
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}

await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1000, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)
await send('Page.navigate', { url: BASE + '/flows' }); await sleep(2500)

// 新建流程（默认绑定第一张表：客户档案，没有关联字段）
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('新建流程')); b && b.click(); return !!b })()`)
await sleep(1200)
await ev(`(() => { const b = document.querySelector('.el-dialog'); const t = b && [...b.querySelectorAll('button')].find(x => x.textContent.includes('添加条件')); t && t.click(); return !!t })()`)
await sleep(800)
await clickSelect(0)
await sleep(600)
await ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const o = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.trim() === '关联表')
  o && o.click(); return !!o
})()`)
await sleep(900)
const afterNoRel = await ev(`(() => {
  const box = document.querySelector('.el-dialog .cond-box')
  const sels = [...box.querySelectorAll('.el-select__wrapper')]
  const msg = [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim())
  return { source: sels[0]?.innerText.trim(), viaShown: sels.length >= 2 && sels[1].innerText.includes('经哪个'), msg }
})()`)
log('无关联字段时提示并保持本表', afterNoRel.source === '本表' && afterNoRel.msg.some((m) => m.includes('关联字段')), JSON.stringify(afterNoRel))

// 切到销售合同（有 customer_id）——按「绑定数据表」那一项定位
await ev(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.innerText.includes('绑定数据表'))
  item?.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return !!item
})()`)
await sleep(700)
await ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const o = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('销售合同'))
  o && o.click(); return !!o
})()`)
await sleep(1200)

// 重新离开「本表」→ 关联表
await clickSelect(0)
await sleep(600)
await ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const o = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.trim() === '关联表')
  o && o.click(); return !!o
})()`)
await sleep(800)
const afterRel = await ev(`(() => {
  const box = document.querySelector('.el-dialog .cond-box')
  const sels = [...box.querySelectorAll('.el-select__wrapper')]
  return { source: sels[0]?.innerText.trim(), viaPlaceholder: sels[1]?.innerText.trim() }
})()`)
log('选择关联表后状态保持', afterRel.source === '关联表', JSON.stringify(afterRel))

await clickSelect(1)
await sleep(700)
const viaOpts = await visibleOptions()
log('关联字段下拉有内容', viaOpts.some((t) => t.includes('客户')), viaOpts.join(' / '))
await ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const o = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('客户'))
  o && o.click(); return !!o
})()`)
await sleep(800)
await clickSelect(2)
await sleep(700)
const fieldOpts = await visibleOptions()
log('选完关联字段后能挑字段', fieldOpts.length > 1, fieldOpts.slice(0, 6).join(' / '))
await shot('v13-flow-related-fix')

ws.close(); child.kill()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
