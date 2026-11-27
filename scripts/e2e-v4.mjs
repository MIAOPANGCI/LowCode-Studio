import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9430
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => { results.push({ n, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} · ${n}${extra ? ' — ' + extra : ''}`) }

const admin = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) })).json()
const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-e2e4')}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {} await sleep(300) }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pend = new Map()
const errors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) { const p = pend.get(m.id); if (p) { pend.delete(m.id); m.result ? p.resolve(m.result) : p.reject(new Error(JSON.stringify(m.error))) } }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description)
})
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => {
  const o = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })
  if (o.exceptionDetails) throw new Error(o.exceptionDetails.exception?.description || o.exceptionDetails.text)
  return o.result.value
}
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join('shots', n + '.png'), Buffer.from(data, 'base64'))
}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
const go = async (u, w = 2800) => { await send('Page.navigate', { url: BASE + u }); await sleep(w) }

for (let i = 0; i < 40; i++) { if ((await ev('document.querySelectorAll(".login-box input").length')) >= 2) break; await sleep(300) }
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* 1. 联动规则里的日期条件 */
await go('/modeling', 3200)
await ev(`(() => { const row = [...document.querySelectorAll('.el-table__body tr')].find(r => r.innerText.includes('备注')); row.querySelectorAll('button')[2]?.click(); return true })()`)
await sleep(1200)
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  ;[...d.querySelectorAll('button')].find(b => b.textContent.includes('添加联动规则'))?.click()
  return true
})()`)
await sleep(900)
// 选条件字段 = 首次签约（日期）
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  const rule = d.querySelector('.rb-rule')
  rule.querySelectorAll('.el-select__wrapper')[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
await ev(`(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find(o => o.textContent.includes('首次签约'))
  if (opt) opt.click()
  return !!opt
})()`)
await sleep(800)
// 打开“固定日期/动态时间”切换器
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  const rule = d.querySelector('.rb-rule')
  const sels = [...rule.querySelectorAll('.el-select__wrapper')]
  sels[sels.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const modeOpts = await ev(`[...document.querySelectorAll('.el-select-dropdown__item')].map(o=>o.innerText.trim())`)
log('联动规则日期字段可选动态时间', modeOpts.includes('固定日期') && modeOpts.includes('动态时间'), modeOpts.join(' / '))

// 切到动态时间
await ev(`(() => { const o = [...document.querySelectorAll('.el-select-dropdown__item')].find(x=>x.innerText.trim()==='动态时间'); o && o.click(); return !!o })()`)
await sleep(800)
const dynamicOpts = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  const rule = d.querySelector('.rb-rule')
  const sels = [...rule.querySelectorAll('.el-select__wrapper')]
  sels[sels.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const dynOptions = await ev(`[...document.querySelectorAll('.el-select-dropdown__item')].map(o=>o.innerText.trim()).filter(t=>/今天|7 天前|30 天后|此刻/.test(t))`)
log('动态时间提供常用选项', dynOptions.length >= 4, dynOptions.join(' / '))
await ev(`(() => { const o = [...document.querySelectorAll('.el-select-dropdown__item')].find(x=>x.innerText.trim()==='7 天前'); o && o.click(); return true })()`)
await sleep(600)
const picked = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  return d.querySelector('.rb-rule')?.innerText.includes('7 天前')
})()`)
log('选择后回显为「7 天前」', picked === true)
await shot('v5-rule-dynamic-date')
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  ;[...d.querySelectorAll('button')].find(b => b.textContent.trim() === '取消')?.click()
  return true
})()`)
await sleep(500)

/* 2. 自动化条件里的日期 */
await go('/flows', 2800)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='编辑'); b && b.click(); return true })()`)
await sleep(1300)
await ev(`(() => {
  const b = [...document.querySelectorAll('.el-dialog button')].find(x=>x.textContent.includes('添加条件'))
  b && b.click(); return true
})()`)
await sleep(700)
await ev(`(() => {
  const rows = [...document.querySelectorAll('.el-dialog .cond-box .row')]
  const last = rows[rows.length - 1]
  last?.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
await ev(`(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find(o => o.textContent.includes('签订日期'))
  if (opt) opt.click()
  return !!opt
})()`)
await sleep(800)
// 打开条件里的日期值切换器
await ev(`(() => {
  const rows = [...document.querySelectorAll('.el-dialog .cond-box .row')]
  const last = rows[rows.length - 1]
  const sels = [...(last?.querySelectorAll('.el-select__wrapper') || [])]
  sels[sels.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const condModeOpts = await ev(`[...document.querySelectorAll('.el-select-dropdown__item')].map(o=>o.innerText.trim())`)
log('自动化条件日期可选动态时间', condModeOpts.includes('固定日期') && condModeOpts.includes('动态时间'), condModeOpts.join(' / '))
await shot('v5-flow-dynamic-date')
await ev(`[...document.querySelectorAll('.el-dialog button')].find(x=>x.textContent.trim()==='取消')?.click()`)
await sleep(400)

log('无未捕获 JS 异常', errors.length === 0, errors.slice(0, 2).join(' | ') || '无')
console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.n).join('、'))
ws.close(); child.kill(); process.exit(failed.length ? 1 : 0)
