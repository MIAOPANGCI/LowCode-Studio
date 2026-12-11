/** 前台走查（第四轮）：建模增删改字段、角色编辑、数据源、分享、表格模板、日志导出 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9741
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()
const H = { Authorization: 'Bearer ' + admin.token, 'Content-Type': 'application/json' }
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-qa-ui4', 'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 100; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
const errs = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id); return }
  if (m.method === 'Runtime.exceptionThrown') errs.push((m.params.exceptionDetails?.exception?.description || '').slice(0, 140))
})
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++seq; pending.set(i, { resolve: res }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value

await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* ------------------------- 1 建模：新增 / 编辑 / 删除字段 ------------------ */
await send('Page.navigate', { url: BASE + '/modeling/showcase' })
await sleep(2800)
const addField = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('添加字段'))
  b && b.click()
  await new Promise(r => setTimeout(r, 900))
  const drawer = [...document.querySelectorAll('.el-drawer')].find(d => d.offsetParent !== null)
  if (!drawer) return { err: '抽屉没打开' }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const fill = (el, v) => { setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  const items = [...drawer.querySelectorAll('.el-form-item')]
  const nameItem = items.find(i => i.innerText.includes('字段名称'))
  const idItem = items.find(i => i.innerText.includes('字段标识'))
  fill(nameItem.querySelector('input'), 'QA 测试字段')
  fill(idItem.querySelector('input'), 'qa_test_field')
  await new Promise(r => setTimeout(r, 300))
  const save = [...drawer.querySelectorAll('button')].find(x => x.innerText.trim() === '添加')
  save && save.click()
  await new Promise(r => setTimeout(r, 1600))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()), text: document.body.innerText.includes('QA 测试字段') }
})()`)
log('建模新增字段', addField.text === true, JSON.stringify(addField).slice(0, 140))

// 删除该字段（API 兜底检查后再从界面删）
const fieldListed = (await (await fetch(BASE + '/api/collections/showcase', { headers: H })).json()).fields.some((f) => f.name === 'qa_test_field')
log('字段已写入元数据', fieldListed)

/* ------------------------------ 2 角色编辑 -------------------------------- */
await send('Page.navigate', { url: BASE + '/users' })
await sleep(2400)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('角色')); t && t.click(); return !!t })()`)
await sleep(1000)
const roleEdit = await ev(`(async () => {
  const cards = [...document.querySelectorAll('.role-card')]
  const card = cards.find(c => c.innerText.includes('查看者'))
  if (!card) return { err: '找不到查看者角色' }
  // 卡片右上角是下拉菜单，先展开再点「编辑权限」
  const more = card.querySelector('.el-dropdown button, .el-dropdown .el-button')
  more && more.click()
  await new Promise(r => setTimeout(r, 600))
  const menu = [...document.querySelectorAll('.el-dropdown-menu__item')]
    .filter(x => x.getBoundingClientRect().width > 0)
    .find(x => x.innerText.includes('编辑权限'))
  menu && menu.click()
  await new Promise(r => setTimeout(r, 1000))
  const drawer = [...document.querySelectorAll('.el-drawer')].find(d => d.getBoundingClientRect().width > 0)
  return { opened: !!drawer, hasMatrix: !!drawer && drawer.innerText.includes('页面'), title: drawer?.innerText.slice(0, 20) }
})()`)
log('角色编辑抽屉可打开', roleEdit.opened === true, JSON.stringify(roleEdit))
await ev(`(() => { const d=[...document.querySelectorAll('.el-drawer')].find(x=>x.offsetParent!==null); const b=d&&[...d.querySelectorAll('button')].find(x=>x.textContent.trim()==='取消'); b&&b.click(); return !!b })()`)

/* ------------------------------ 3 数据源 -------------------------------- */
await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2600)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('数据源')); t && t.click(); return !!t })()`)
await sleep(900)
const ds = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新增数据源') || x.innerText.includes('新建数据源'))
  b && b.click()
  await new Promise(r => setTimeout(r, 900))
  const dlg = [...document.querySelectorAll('.el-dialog')].find(x => x.getBoundingClientRect().width > 0)
  if (!dlg) return { err: '弹窗没打开' }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const inputs = [...dlg.querySelectorAll('input')]
  const fill = (el, v) => { setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  fill(inputs[0], 'qa_ds')
  if (inputs[1]) fill(inputs[1], 'QA 数据源')
  const test = [...dlg.querySelectorAll('button')].find(x => x.innerText.includes('测试连接'))
  test && test.click()
  await new Promise(r => setTimeout(r, 1500))
  const toast = [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim())
  const save = [...dlg.querySelectorAll('button')].find(x => /保存|确定|创建/.test(x.textContent) && x !== test)
  save && save.click()
  await new Promise(r => setTimeout(r, 1400))
  return { toast, listed: document.body.innerText.includes('qa_ds') }
})()`)
log('数据源测试连接并保存', ds.listed === true, JSON.stringify(ds).slice(0, 160))

const dsList = await (await fetch(BASE + '/api/datasources', { headers: H })).json()
const qaDs = dsList.find((d) => d.name === 'qa_ds')
if (qaDs) await fetch(BASE + '/api/datasources/qa_ds', { method: 'DELETE', headers: H })

/* ------------------------------ 4 分享创建 ------------------------------- */
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('分享链接')); t && t.click(); return !!t })()`)
await sleep(900)
const share = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建分享'))
  b && b.click()
  await new Promise(r => setTimeout(r, 900))
  const dlg = [...document.querySelectorAll('.el-dialog')].find(x => x.getBoundingClientRect().width > 0)
  if (!dlg) return { err: '弹窗没打开' }
  dlg.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  const pops = [...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('功能演示'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 500))
  const gen = [...dlg.querySelectorAll('button')].find(x => x.innerText.includes('生成链接'))
  gen && gen.click()
  await new Promise(r => setTimeout(r, 1500))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()), hasLink: /\\/s\\/[0-9a-f]{8,}/.test(document.body.innerText) }
})()`)
log('创建分享链接', share.hasLink === true, JSON.stringify(share).slice(0, 140))

const shares = await (await fetch(BASE + '/api/shares', { headers: H })).json()
for (const s of shares) if (s.page_title?.includes('功能演示')) await fetch(BASE + '/api/shares/' + s.id, { method: 'DELETE', headers: H })

/* --------------------------- 5 表格模板 + 日志导出 ------------------------ */
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('导出模板')); t && t.click(); return !!t })()`)
await sleep(900)
const tpl = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建模板'))
  b && b.click()
  await new Promise(r => setTimeout(r, 900))
  const dlg = document.querySelector('.el-dialog')
  if (!dlg) return { err: '弹窗没打开' }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const inputs = [...dlg.querySelectorAll('input')]
  setter.call(inputs[0], 'QA 表格模板'); inputs[0].dispatchEvent(new Event('input', { bubbles: true }))
  const items = [...dlg.querySelectorAll('.el-form-item')]
  const tblItem = items.find(i => i.innerText.includes('数据表'))
  tblItem.querySelector('.el-select__wrapper').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  const pops = [...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('功能演示'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 900))
  const save = [...dlg.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '保存')
  save && save.click()
  await new Promise(r => setTimeout(r, 1500))
  return { listed: document.body.innerText.includes('QA 表格模板'), toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()) }
})()`)
log('创建表格（CSV）模板', tpl.listed === true, JSON.stringify(tpl).slice(0, 140))

const tplList = await (await fetch(BASE + '/api/templates', { headers: H })).json()
for (const t of tplList) if (t.name === 'QA 表格模板') await fetch(BASE + '/api/templates/' + t.id, { method: 'DELETE', headers: H })

// 日志导出（拦截 window.open）
await send('Page.navigate', { url: BASE + '/logs' })
await sleep(2500)
const logExport = await ev(`(async () => {
  window.__open = []
  const orig = window.open
  window.open = (u) => { window.__open.push(u); return null }
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('导出 CSV'))
  b && b.click()
  await new Promise(r => setTimeout(r, 800))
  window.open = orig
  const url = window.__open[0] || ''
  const res = url ? await fetch(url).then(r => r.status).catch(() => 0) : 0
  return { url: url.slice(0, 80), status: res }
})()`)
log('日志导出 CSV', logExport.status === 200, JSON.stringify(logExport))

const failed = results.filter((r) => !r.ok)
console.log('\n异常：', errs.length ? errs.slice(0, 3).join(' | ') : '无')
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
ws.close(); child.kill()
process.exit(failed.length ? 1 : 0)
