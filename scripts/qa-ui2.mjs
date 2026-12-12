/**
 * 前台深度交互走查（第二轮）：表格搜索/排序/导出、表单规则与提交、批量删除、用户、分享页
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9621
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
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-qa-ui2', 'about:blank'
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
const network = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id); return }
  if (m.method === 'Network.responseReceived') {
    const r = m.params.response
    if (r.url.includes('/api/')) network.push({ url: r.url.replace(BASE, ''), status: r.status })
  }
})
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++seq; pending.set(i, { resolve: res }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}
const rowCount = () => ev(`[...document.querySelectorAll('.el-table__body tr')].filter(r => !r.querySelector('.el-table__empty-block')).length`)

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* ------------------------- 1 表格搜索 / 排序 / 导出 ------------------------- */
await send('Page.navigate', { url: BASE + '/app/3' })
await sleep(3000)
const before = await rowCount()
log('功能演示表格加载', before > 0, `${before} 行`)

await ev(`(async () => {
  const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder || '').includes('搜索'))
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'A 型'); inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  await new Promise(r => setTimeout(r, 1200))
  return true
})()`)
const searched = await rowCount()
log('搜索回车生效', searched === 1, `${searched} 行`)

await ev(`(async () => {
  const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder || '').includes('搜索'))
  const clear = document.querySelector('.el-input__clear')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, ''); inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  await new Promise(r => setTimeout(r, 1000))
  return true
})()`)
const cleared = await rowCount()
log('清空搜索恢复全部', cleared === before, `${cleared} 行（原 ${before}）`)

network.length = 0
await ev(`(() => {
  const th = [...document.querySelectorAll('.el-table__header th')].find(t => t.innerText.includes('进度'))
  th && th.click(); return !!th
})()`)
await sleep(1200)
const sortedRows = await rowCount()
log('点击表头排序不报错', sortedRows === before && network.length >= 1, `行数 ${sortedRows} / 网络 ${network.length} 次`)

network.length = 0
await ev(`(() => { window.__open = []; window.__origOpen = window.open; window.open = (u) => { window.__open.push(u); return null }; const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '导出'); b && b.click(); return !!b })()`)
await sleep(900)
await ev(`(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find(x => x.getBoundingClientRect().width > 0)
  if (!dlg) return false
  const row = [...dlg.querySelectorAll('.export-option')].find(x => x.innerText.includes('默认导出'))
  if (!row) return false
  // 现在默认导出行有两个按钮：CSV / Excel，点 CSV
  const btn = [...row.querySelectorAll('button')].find(x => x.innerText.trim() === 'CSV')
  btn && btn.click()
  return !!btn
})()`)
await sleep(1200)
const exportInfo = await ev(`(async () => {
  const url = (window.__open || [])[0] || ''
  window.open = window.__origOpen
  const status = url ? await fetch(url).then(r => r.status).catch(() => 0) : 0
  return { url: url.slice(0, 90), status }
})()`)
log('导出触发下载请求', exportInfo.status === 200, JSON.stringify(exportInfo))

/* --------------------------- 2 表单规则 + 新建/删除 ------------------------- */
network.length = 0
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '新建'); b && b.click(); return !!b })()`)
await sleep(1200)

// 选标签=加急，交付日期应变必填
const rule = await ev(`(async () => {
  const items = [...document.querySelectorAll('.el-dialog .el-form-item')]
  const tagItem = items.find(i => i.querySelector('.el-form-item__label')?.innerText.trim() === '标签')
  tagItem.querySelector('.el-select__wrapper').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  const pops = [...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('加急'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 800))
  const due = items.find(i => i.querySelector('.el-form-item__label')?.innerText.trim() === '交付日期')
  return { picked: !!opt, required: due?.classList.contains('is-required') }
})()`)
log('联动规则：标签=加急 → 交付日期必填', rule.picked && rule.required, JSON.stringify(rule))

// 只填标题就提交 → 应被必填拦住
await ev(`(async () => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.querySelector('.el-form-item__label')?.innerText.trim() === '标题')
  const input = item.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, 'QA 新建验证'); input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise(r => setTimeout(r, 300))
  const btn = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.includes('创建'))
  btn && btn.click()
  await new Promise(r => setTimeout(r, 1200))
  return [...document.querySelectorAll('.el-form-item__error')].map(e => e.innerText.trim())
})()`)
const errs = await ev(`[...document.querySelectorAll('.el-form-item__error')].map(e => e.innerText.trim())`)
log('规则必填拦截提交', errs.some((e) => e.includes('交付日期')), errs.join(' / '))
await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '取消'); b && b.click(); return !!b })()`)
await sleep(600)

// 不选加急，直接建一条（无日期）
const created = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '新建')
  b && b.click()
  await new Promise(r => setTimeout(r, 1000))
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.querySelector('.el-form-item__label')?.innerText.trim() === '标题')
  const input = item.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, 'QA 新建验证'); input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise(r => setTimeout(r, 300))
  const btn = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.includes('创建'))
  btn && btn.click()
  await new Promise(r => setTimeout(r, 1500))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()), rows: [...document.querySelectorAll('.el-table__body tr')].filter(r => !r.querySelector('.el-table__empty-block')).length }
})()`)
log('新建记录成功', created.rows === before + 1 && created.toast.some((t) => t.includes('成功')), JSON.stringify(created))

// 删除刚建的记录
const delRes = await ev(`(async () => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const row = rows.find(r => r.innerText.includes('QA 新建验证'))
  if (!row) return { err: '找不到新行' }
  const btn = [...row.querySelectorAll('button')].find(x => x.textContent.trim() === '删除')
  btn && btn.click()
  await new Promise(r => setTimeout(r, 600))
  const ok = [...document.querySelectorAll('.el-message-box__btns button')].find(x => x.textContent.includes('确定'))
  ok && ok.click()
  await new Promise(r => setTimeout(r, 1500))
  return { rows: [...document.querySelectorAll('.el-table__body tr')].filter(x => !x.querySelector('.el-table__empty-block')).length }
})()`)
log('删除记录成功', delRes.rows === before, JSON.stringify(delRes))

/* --------------------------- 3 批量删除（客户表） -------------------------- */
await send('Page.navigate', { url: BASE + '/app/1' })
await sleep(2800)
const custBefore = await rowCount()
await ev(`(() => {
  const boxes = [...document.querySelectorAll('.el-table__body .el-checkbox')]
  boxes.slice(0, 2).forEach(b => b.click())
  return boxes.length
})()`)
await sleep(500)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '批量删除'); b && b.click(); return !!b })()`)
await sleep(600)
await ev(`(() => { const ok = [...document.querySelectorAll('.el-message-box__btns button')].find(x => x.textContent.includes('确定')); ok && ok.click(); return !!ok })()`)
await sleep(1600)
const custAfter = await rowCount()
log('批量删除两条', custAfter === custBefore - 2, `${custBefore} → ${custAfter}`)

/* ------------------------------ 4 用户新建 ------------------------------ */
await send('Page.navigate', { url: BASE + '/users' })
await sleep(2400)
const userFlow = await ev(`(async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建用户'))
  b && b.click()
  await new Promise(r => setTimeout(r, 900))
  const dlg = document.querySelector('.el-dialog')
  if (!dlg) return { err: '弹窗没打开' }
  const inputs = [...dlg.querySelectorAll('input')]
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  const fill = (el, v) => { setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  fill(inputs[0], 'qa_ui_user')
  fill(inputs[1], 'QA 界面用户')
  if (inputs[2]) fill(inputs[2], 'qa123456')
  const sel = dlg.querySelector('.el-select__wrapper')
  sel && sel.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  const pops = [...document.querySelectorAll('.el-select__popper,.el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('只读'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 400))
  const save = [...document.querySelectorAll('.el-dialog__footer button')].find(x => ['创建', '保存'].includes(x.textContent.trim()))
  save && save.click()
  await new Promise(r => setTimeout(r, 1600))
  return { toast: [...document.querySelectorAll('.el-message')].map(m => m.innerText.trim()), hasRow: document.body.innerText.includes('qa_ui_user') }
})()`)
log('界面新建用户', userFlow.hasRow === true, JSON.stringify(userFlow))

// 清理该用户
const ulist = await (await fetch(BASE + '/api/users', { headers: H })).json()
const qaUser = ulist.find((u) => u.username === 'qa_ui_user')
if (qaUser) await fetch(BASE + '/api/users/' + qaUser.id, { method: 'DELETE', headers: H })

/* ------------------------------ 5 分享页 -------------------------------- */
const share = await (await fetch(BASE + '/api/shares', { method: 'POST', headers: H, body: JSON.stringify({ page_id: 3, hours: 1 }) })).json()
await send('Page.navigate', { url: BASE + '/s/' + share.token })
await sleep(3000)
const sharePage = await ev(`({
  rows: [...document.querySelectorAll('.el-table__body tr')].filter(r => !r.querySelector('.el-table__empty-block')).length,
  hasCreate: [...document.querySelectorAll('button')].some(b => b.textContent.trim() === '新建'),
  text: document.body.innerText.slice(0, 60)
})`)
log('分享页可读且只读', sharePage.rows > 0 && !sharePage.hasCreate, JSON.stringify(sharePage).slice(0, 120))
await shot('qa-share')
await fetch(BASE + '/api/shares/' + share.id, { method: 'DELETE', headers: H })

/* ------------------------------ 6 设计器 -------------------------------- */
await send('Page.navigate', { url: BASE + '/designer' })
await sleep(2400)
const designer = await ev(`({
  cards: document.querySelectorAll('.page-card, .el-table__body tr, .card').length,
  text: document.querySelector('.page-title')?.innerText
})`)
log('页面设计列表渲染', designer.cards > 0, JSON.stringify(designer))

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
ws.close()
child.kill()
process.exit(failed.length ? 1 : 0)
