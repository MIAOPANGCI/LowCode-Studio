import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9450
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => { results.push({ n, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} · ${n}${extra ? ' — ' + extra : ''}`) }

const login = async (u, p) => (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) })).json()
const admin = await login('admin', 'admin123')
const clerk = await login('clerk01', 'clerk123')

const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-e2e5')}`, 'about:blank'], { stdio: 'ignore' })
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
const setAuth = (l) => ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: l?.token, user: l?.user })}))`)
const go = async (u, w = 2800) => { await send('Page.navigate', { url: BASE + u }); await sleep(w) }

for (let i = 0; i < 40; i++) { if ((await ev('document.querySelectorAll(".login-box input").length')) >= 2) break; await sleep(300) }

/* A. 受限角色在界面上只能看到合同页，且只能编辑 */
await ev('localStorage.clear()')
await setAuth(clerk)
await go('/app/2', 3000)
const navPages = await ev(`[...document.querySelectorAll('.nav-item')].map(n => n.innerText.trim()).filter(Boolean)`)
log('受限角色只看到授权页面', navPages.some((t) => t.includes('合同管理')) && !navPages.some((t) => t.includes('客户运营')), navPages.join(' / '))

const buttons = await ev(`[...document.querySelectorAll('.schema-table .card-head button')].map(b => b.textContent.trim())`)
const rowBtns = await ev(`[...document.querySelectorAll('.el-table__body button')].map(b => b.textContent.trim()).filter(Boolean)`)
log('未授权操作不渲染', !buttons.includes('新建') && !buttons.includes('批量删除') && rowBtns.every((b) => b === '编辑'), `工具栏=${buttons.join('/')} 行内=${[...new Set(rowBtns)].join('/')}`)

/* B. 通过界面编辑（验证 X-LC-Context 端到端） */
await ev(`(() => { const b = [...document.querySelectorAll('.el-table__body button')].find(x => x.textContent.trim() === '编辑'); b && b.click(); return !!b })()`)
await sleep(1000)
await ev(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.querySelector('.el-form-item__label')?.textContent.includes('负责人'))
  const el = item?.querySelector('input')
  if (!el) return false
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '界面鉴权测试')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return true
})()`)
await sleep(300)
await ev(`[...document.querySelectorAll('.el-dialog button')].find(b => b.textContent.trim() === '保存')?.click()`)
await sleep(1500)
const savedMsg = await ev(`[...document.querySelectorAll('.el-message')].map(m => m.innerText).join(' | ')`)
const allContracts = await fetch(BASE + '/api/data/contract?pageSize=50', { headers: { Authorization: 'Bearer ' + admin.token } }).then((r) => r.json())
const hit = allContracts.rows.find((r) => r.owner === '界面鉴权测试')
log('界面写操作携带上下文并通过鉴权', /保存成功/.test(savedMsg) && !!hit, `${savedMsg} / 命中记录 #${hit?.id || '无'}`)
await shot('v6-restricted-role')

/* C. 管理员不能停用自己 */
await setAuth(admin)
await go('/users', 2800)
await ev(`(() => {
  const row = [...document.querySelectorAll('.el-table__body tr')].find(r => r.innerText.includes('admin'))
  const b = [...row.querySelectorAll('button')].find(x => x.textContent.trim() === '编辑')
  b && b.click(); return !!b
})()`)
await sleep(1000)
const switchDisabled = await ev(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.innerText.includes('账号状态'))
  const sw = item?.querySelector('.el-switch')
  return sw ? sw.classList.contains('is-disabled') : null
})()`)
const hint = await ev(`document.querySelector('.el-dialog')?.innerText.includes('不能停用自己')`)
log('管理员账号状态开关被禁用', switchDisabled === true && hint === true, `disabled=${switchDisabled} hint=${hint}`)

/* D. 管理员角色不可编辑（菜单项禁用） */
await ev(`[...document.querySelectorAll('.el-dialog button')].find(b => b.textContent.trim() === '取消')?.click()`)
await sleep(500)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('角色')); t && t.click(); return true })()`)
await sleep(900)
const adminCardMenu = await ev(`(() => {
  const card = [...document.querySelectorAll('.role-card')].find(c => c.innerText.includes('管理员'))
  card?.querySelector('.el-dropdown button')?.click()
  return true
})()`)
await sleep(600)
const editDisabled = await ev(`(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item')]
  const it = items.find(i => i.textContent.includes('编辑权限'))
  return it ? it.classList.contains('is-disabled') || it.getAttribute('aria-disabled') === 'true' : null
})()`)
log('管理员角色「编辑权限」禁用', adminCardMenu && editDisabled === true, `disabled=${editDisabled}`)
await shot('v6-roles-guard')

log('无未捕获 JS 异常', errors.length === 0, errors.slice(0, 2).join(' | ') || '无')
console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.n).join('、'))
ws.close(); child.kill(); process.exit(failed.length ? 1 : 0)
