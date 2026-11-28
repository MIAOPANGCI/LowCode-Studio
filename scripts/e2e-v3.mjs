import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9420
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
const log = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} · ${name}${extra ? ' — ' + extra : ''}`)
}
const login = async (u, p) =>
  (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) })).json()

const admin = await login('admin', 'admin123')

const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-e2e3')}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {} await sleep(300) }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pend = new Map()
const jsErrors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) { const p = pend.get(m.id); if (p) { pend.delete(m.id); m.result ? p.resolve(m.result) : p.reject(new Error(JSON.stringify(m.error))) } }
  else if (m.method === 'Runtime.exceptionThrown') jsErrors.push(m.params.exceptionDetails?.exception?.description)
})
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => {
  const o = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })
  if (o.exceptionDetails) throw new Error(o.exceptionDetails.exception?.description || o.exceptionDetails.text)
  return o.result.value
}
/** 带超时的求值：用于检测页面是否卡死 */
const evWithTimeout = (x, ms = 4000) =>
  Promise.race([
    ev(x),
    new Promise((_, rej) => setTimeout(() => rej(new Error('TIMEOUT')), ms))
  ])
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join('shots', name + '.png'), Buffer.from(data, 'base64'))
}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
const go = async (url, wait = 2600) => { await send('Page.navigate', { url: BASE + url }); await sleep(wait) }

for (let i = 0; i < 40; i++) { if ((await ev('document.querySelectorAll(".login-box input").length')) >= 2) break; await sleep(300) }
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* ---------- A. 联动规则不再卡死 ---------- */
await go('/modeling', 3200)
await ev(`(() => {
  const row = [...document.querySelectorAll('.el-table__body tr')].find(r => r.innerText.includes('联系电话'))
  row.querySelectorAll('button')[2]?.click()
  return true
})()`)
await sleep(1200)
const beforeRules = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  return d ? d.querySelectorAll('.rb-rule').length : -1
})()`)
let clickOk = true
let afterRules = -1
try {
  await evWithTimeout(`(() => {
    const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
    const btn = [...d.querySelectorAll('button')].find(b => b.textContent.includes('添加联动规则'))
    btn.click(); return true
  })()`, 5000)
  await sleep(800)
  afterRules = await evWithTimeout(`(() => {
    const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
    return d.querySelectorAll('.rb-rule').length
  })()`, 5000)
} catch (e) {
  clickOk = false
  afterRules = -1
}
log('添加联动规则不再卡死', clickOk && afterRules === beforeRules + 1, `规则 ${beforeRules} → ${afterRules}`)
await shot('v4-rules')
await ev(`[...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))?.querySelector('.el-drawer__close-btn')?.click()`)
await sleep(500)

/* ---------- B. 设计器夜间模式 ---------- */
await fetch(BASE + '/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin.token }, body: JSON.stringify({ theme: 'dark' }) })
await go('/designer/1', 2800)
const canvasBg = await ev(`(() => { const el = document.querySelector('.canvas'); return el ? getComputedStyle(el).backgroundColor : 'none' })()`)
const panelBg = await ev(`(() => { const el = document.querySelector('.dz-right'); return el ? getComputedStyle(el).backgroundColor : 'none' })()`)
log('设计器深色适配', canvasBg !== 'rgb(238, 241, 247)' && canvasBg !== 'none' && panelBg !== 'rgb(255, 255, 255)', `canvas=${canvasBg} panel=${panelBg}`)
await shot('v4-designer-dark')
await fetch(BASE + '/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin.token }, body: JSON.stringify({ theme: 'auto' }) })

/* ---------- C. 操作按钮预置 ---------- */
await go('/designer/1', 2600)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '添加'); b && b.click(); return !!b })()`)
await sleep(1000)
const presetCount = await ev(`(() => { const d = document.querySelector('.el-dialog'); if(!d) return 0; d.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click',{bubbles:true})); return 1 })()`)
await sleep(600)
const presetOptions = await ev(`[...document.querySelectorAll('.el-select-dropdown__item')].map(x=>x.innerText.split('\\n')[0]).filter(Boolean).length`)
log('操作按钮提供常用预设', presetCount === 1 && presetOptions >= 8, `${presetOptions} 个预设`)
await ev(`(() => { const o = [...document.querySelectorAll('.el-select-dropdown__item')].find(x=>x.innerText.includes('删除')); o && o.click(); return true })()`)
await sleep(500)
const presetTitle = await ev(`(() => { const d = document.querySelector('.el-dialog'); const item = [...d.querySelectorAll('.el-form-item')].find(i=>i.innerText.includes('按钮文字')); return item?.querySelector('input')?.value || '' })()`)
log('预设自动填充按钮配置', presetTitle === '删除', `标题=${presetTitle}`)
await ev(`[...document.querySelectorAll('.el-dialog button')].find(x=>x.textContent.trim()==='取消')?.click()`)
await sleep(400)

/* ---------- D. 设置页结构与更新按钮 ---------- */
await go('/settings', 2800)
const tabs = await ev(`[...document.querySelectorAll('.el-tabs__item')].map(t=>t.innerText.trim())`)
log('分享管理独立成页签', tabs.includes('分享链接') && tabs.includes('备份与恢复'), tabs.join(' / '))
const updateBtn = await ev(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='立即更新')`)
log('无更新时不显示「立即更新」', updateBtn === false)

/* 打开分享页签截图 */
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x=>x.innerText.includes('分享链接')); t && t.click(); return true })()`)
await sleep(1200)
await shot('v4-shares-tab')

/* ---------- E. 自动化动作编辑器 ---------- */
await go('/flows', 2600)
await ev(`(() => {
  const card = [...document.querySelectorAll('.flow-card, .card')].find(c => c.innerText.includes('大额合同自动升级客户'))
  const b = card ? [...card.querySelectorAll('button')].find(x => x.textContent.trim() === '编辑') : null
  if (b) { b.click(); return true }
  const any = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '编辑')
  any && any.click()
  return !!any
})()`)
await sleep(1200)
// 新增一个动作（默认类型为「更新字段」），检查选择式编辑器
await ev(`(() => {
  const d = document.querySelector('.el-dialog')
  const b = d && [...d.querySelectorAll('button')].find(x => x.textContent.includes('添加动作'))
  b && b.click()
  return !!b
})()`)
await sleep(900)
const autoEditor = await ev(`(() => {
  const d = document.querySelector('.el-dialog')
  if (!d) return { ok: false }
  const text = d.innerText
  return {
    ok: text.includes('取触发记录的字段') || text.includes('填入固定值'),
    hint: text.includes('执行时会把该字段的值写入') || text.includes('这里填的值会直接写入')
  }
})()`)
log('自动化动作改为选择式编辑', autoEditor.ok && autoEditor.hint, JSON.stringify(autoEditor))
await shot('v4-flow-editor')
await ev(`[...document.querySelectorAll('.el-dialog button')].find(x=>x.textContent.trim()==='取消')?.click()`)
await sleep(400)

/* ---------- F. 分享删除后实时失效 ---------- */
const share = await (await fetch(BASE + '/api/shares', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin.token },
  body: JSON.stringify({ page_id: 1, hours: 24 })
})).json()
await ev(`localStorage.removeItem('lowcode.auth')`)
await go('/s/' + share.token, 3000)
const shareOk = await ev(`document.body.innerText.includes('客户运营')`)
log('分享页正常打开', shareOk === true)
await fetch(BASE + '/api/shares/' + share.id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + admin.token } })
await sleep(11500)
const invalid = await ev(`document.body.innerText.includes('链接已失效') || document.body.innerText.includes('链接不可用')`)
log('删除分享后已打开页面自动失效', invalid === true)
await shot('v4-share-expired')

log('全程无未捕获 JS 异常', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | ') || '无')

console.log('\n=== 汇总 ===')
const failed = results.filter((x) => !x.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.name).join('、'))
ws.close(); child.kill(); process.exit(failed.length ? 1 : 0)
