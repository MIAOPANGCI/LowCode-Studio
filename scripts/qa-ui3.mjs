/** 前台深度走查（第三轮）：设计器、流程保存、外观生效、模板编辑器、数据源与分享弹窗 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9631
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
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-qa-ui3', 'about:blank'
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
const errors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id); return }
  if (m.method === 'Runtime.exceptionThrown') errors.push('异常: ' + (m.params.exceptionDetails?.exception?.description || '').slice(0, 160))
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 160))
})
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++seq; pending.set(i, { resolve: res }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}

await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1020, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* ------------------------------ 1 设计器加区块 ---------------------------- */
await send('Page.navigate', { url: BASE + '/designer/3' })
await sleep(3000)
const before = await ev(`document.querySelectorAll('.canvas-block').length`)
const design = await ev(`(async () => {
  const item = [...document.querySelectorAll('.palette-item')].find(x => x.innerText.includes('说明区块'))
  item && item.click()
  await new Promise(r => setTimeout(r, 1800))
  return { blocks: document.querySelectorAll('.canvas-block').length, toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()) }
})()`)
log('设计器添加说明区块', design.blocks === before + 1, `${before} → ${design.blocks}`)
await sleep(1500)
const pageNow = await (await fetch(BASE + '/api/pages/3', { headers: H })).json()
log('区块已持久化', (pageNow.blocks || []).length === before + 1, `${(pageNow.blocks || []).length} 个区块`)

// 删除刚加的区块
const removed = await ev(`(async () => {
  const rows = [...document.querySelectorAll('.block-row')]
  const last = rows[rows.length - 1]
  const btn = last && [...last.querySelectorAll('button')].find(x => x.textContent.trim() === '')
  const del = last && last.querySelector('.el-icon') && [...last.querySelectorAll('button')].pop()
  del && del.click()
  await new Promise(r => setTimeout(r, 900))
  const ok = [...document.querySelectorAll('.el-message-box__btns button')].find(x => x.textContent.includes('确定'))
  ok && ok.click()
  await new Promise(r => setTimeout(r, 1500))
  return document.querySelectorAll('.canvas-block').length
})()`)
log('设计器删除区块', removed === before, `剩余 ${removed}`)
if (errors.length) log('设计器无控制台报错', false, errors.slice(0, 2).join(' | '))
else log('设计器无控制台报错', true)

/* ------------------------------ 2 流程保存 ------------------------------- */
await send('Page.navigate', { url: BASE + '/flows' })
await sleep(2600)
const flow = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建流程'))
  b && b.click()
  await new Promise(r => setTimeout(r, 1000))
  const dlg = document.querySelector('.el-dialog')
  if (!dlg) return { err: '弹窗未打开' }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const nameInput = dlg.querySelector('input')
  setter.call(nameInput, 'QA 界面流程'); nameInput.dispatchEvent(new Event('input', { bubbles: true }))
  // 绑定数据表 = 功能演示
  const items = [...dlg.querySelectorAll('.el-form-item')]
  const tblItem = items.find(i => i.innerText.includes('绑定数据表'))
  tblItem.querySelector('.el-select__wrapper').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  let pops = [...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  let box = pops[pops.length - 1]
  let opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('功能演示'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 1200))
  const save = [...dlg.querySelectorAll('.el-dialog__footer button, button')].find(x => x.textContent.includes('保存流程'))
  save && save.click()
  await new Promise(r => setTimeout(r, 1800))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()), cards: document.querySelectorAll('.flow-card').length }
})()`)
log('界面新建流程并保存', (flow.cards || 0) > 3 && flow.toast.some((t) => t.includes('成功') || t.includes('已保存')), JSON.stringify(flow))
await shot('qa-flow-saved')

/* ------------------------------ 3 外观生效 ------------------------------- */
await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2600)
const appear = await ev(`(async () => {
  const item = [...document.querySelectorAll('.el-form-item')].find(i => i.innerText.includes('登录页副标题'))
  if (!item) return { err: '找不到副标题输入' }
  const input = item.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, 'QA 外观生效验证'); input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise(r => setTimeout(r, 400))
  const save = [...document.querySelectorAll('button')].find(x => x.textContent.includes('保存设置') || x.textContent.includes('保存外观'))
  save && save.click()
  await new Promise(r => setTimeout(r, 1500))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()) }
})()`)
const savedTitle = (await (await fetch(BASE + '/api/public/settings')).json()).loginSubtitle
log('外观保存到服务端', savedTitle === 'QA 外观生效验证', savedTitle)
await ev(`localStorage.removeItem('lowcode.auth')`)
await send('Page.navigate', { url: BASE + '/login' })
await sleep(2600)
const loginText = await ev(`document.body.innerText`)
log('登录页显示新副标题', loginText.includes('QA 外观生效验证'))

// 还原主题文案并重新登录
await (async () => {
  const cur = await (await fetch(BASE + '/api/public/settings')).json()
  await fetch(BASE + '/api/settings', { method: 'PUT', headers: H, body: JSON.stringify({ loginSubtitle: '元数据驱动低代码平台' }) })
})()
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* ---------------------------- 4 模板编辑器 ------------------------------- */
await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2600)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('导出模板')); t && t.click(); return !!t })()`)
await sleep(900)
const tpl = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建模板'))
  b && b.click()
  await new Promise(r => setTimeout(r, 900))
  const dlg = document.querySelector('.el-dialog')
  if (!dlg) return { err: '模板弹窗没打开' }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const items = [...dlg.querySelectorAll('.el-form-item')]
  const nameItem = items.find(i => i.innerText.includes('模板名称'))
  const input = nameItem.querySelector('input')
  setter.call(input, 'QA 版式模板'); input.dispatchEvent(new Event('input', { bubbles: true }))
  const tblItem = items.find(i => i.innerText.includes('数据表'))
  tblItem.querySelector('.el-select__wrapper').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  const pops = [...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('功能演示'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 1200))
  const radio = [...dlg.querySelectorAll('.el-radio-button')].find(x => x.innerText.includes('版式'))
  radio && radio.click()
  await new Promise(r => setTimeout(r, 700))
  const fill = [...dlg.querySelectorAll('button')].find(x => x.innerText.trim() === '按字段自动填充')
  fill && fill.click()
  await new Promise(r => setTimeout(r, 700))
  const save = [...dlg.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '保存')
  save && save.click()
  await new Promise(r => setTimeout(r, 1800))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()), listed: document.body.innerText.includes('QA 版式模板') }
})()`)
log('界面创建版式模板', tpl.listed === true, JSON.stringify(tpl).slice(0, 120))

// 预览 + 删除
const previewOk = await ev(`(async () => {
  const row = [...document.querySelectorAll('.el-table__body tr')].find(r => r.innerText.includes('QA 版式模板'))
  if (!row) return { err: '列表找不到模板' }
  const b = [...row.querySelectorAll('button')].find(x => x.textContent.trim() === '预览')
  b && b.click()
  await new Promise(r => setTimeout(r, 2200))
  const f = document.querySelector('.preview-frame')
  const ok = !!(f && f.contentDocument && f.contentDocument.querySelector('table'))
  const closeBtn = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '关闭')
  closeBtn && closeBtn.click()
  await new Promise(r => setTimeout(r, 600))
  return { ok }
})()`)
log('模板预览渲染表格', previewOk.ok === true, JSON.stringify(previewOk))

await ev(`(async () => {
  const row = [...document.querySelectorAll('.el-table__body tr')].find(r => r.innerText.includes('QA 版式模板'))
  const b = row && [...row.querySelectorAll('button')].find(x => x.textContent.trim() === '删除')
  b && b.click()
  await new Promise(r => setTimeout(r, 700))
  const ok = [...document.querySelectorAll('.el-message-box__btns button')].find(x => x.textContent.includes('确定'))
  ok && ok.click()
  await new Promise(r => setTimeout(r, 1200))
  return true
})()`)
const tplGone = !(await (await fetch(BASE + '/api/templates', { headers: H })).json()).some((t) => t.name === 'QA 版式模板')
log('界面删除模板', tplGone)

/* ---------------------------- 5 数据源弹窗 ------------------------------- */
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('数据源')); t && t.click(); return !!t })()`)
await sleep(1000)
const ds = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建数据源'))
  b && b.click()
  await new Promise(r => setTimeout(r, 800))
  return { dlg: !!document.querySelector('.el-dialog') }
})()`)
log('数据源弹窗可打开', ds.dlg === true)
await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '取消'); b && b.click(); return !!b })()`)

/* ---------------------------- 6 分享弹窗 -------------------------------- */
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('分享链接')); t && t.click(); return !!t })()`)
await sleep(1000)
const shareDlgOk = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建分享'))
  b && b.click()
  await new Promise(r => setTimeout(r, 800))
  return !!document.querySelector('.el-dialog')
})()`)
log('分享弹窗可打开', shareDlgOk === true)
await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '取消'); b && b.click(); return !!b })()`)

/* ---------------------------- 7 日志筛选 -------------------------------- */
await send('Page.navigate', { url: BASE + '/logs' })
await sleep(2600)
const logFilter = await ev(`(async () => {
  const inp = document.querySelector('.filters input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'admin'); inp.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise(r => setTimeout(r, 300))
  const btn = [...document.querySelectorAll('.filters button')].find(x => x.textContent.includes('查询'))
  btn && btn.click()
  await new Promise(r => setTimeout(r, 1500))
  return { rows: [...document.querySelectorAll('.el-table__body tr')].filter(r => !r.querySelector('.el-table__empty-block')).length }
})()`)
log('日志按账户筛选', logFilter.rows > 0, `${logFilter.rows} 行`)

console.log('\n控制台报错：', errors.length ? errors.slice(0, 4).join(' | ') : '无')
await shot('qa-final')

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
ws.close()
child.kill()
process.exit(failed.length ? 1 : 0)
