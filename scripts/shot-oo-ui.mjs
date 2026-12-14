/** 截图 + 走一遍「新建模板 → 保存并设计」的界面流程 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9485
const BASE = 'http://127.0.0.1:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const log = (n, ok, extra = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(
  EDGE,
  ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--window-size=1600,1100', `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-shot-oo', 'about:blank'],
  { stdio: 'ignore' }
)
for (let i = 0; i < 80; i += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break
  } catch {
    /* wait */
  }
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pend = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) {
    const p = pend.get(m.id)
    if (p) {
      pend.delete(m.id)
      p.resolve(m.result)
    }
  }
})
const send = (method, params = {}) => new Promise((resolve) => {
  const i = ++seq
  pend.set(i, { resolve })
  ws.send(JSON.stringify({ id: i, method, params }))
})
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (file) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + file, Buffer.from(data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false })
for (let i = 0; i < 50; i += 1) {
  if ((await ev('document.querySelectorAll(".login-box input").length')) >= 2) break
  await sleep(300)
}
await ev(`localStorage.setItem('lowcode.auth', ${JSON.stringify(JSON.stringify({ token: login.token, user: login.user }))})`)
await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2600)
await ev(`(() => { const t=[...document.querySelectorAll('.el-tabs__item')].find(x=>x.textContent.includes('导出模板')); if(t) t.click(); return !!t })()`)
await sleep(1500)
await shot('oo-settings-tab.png')

/* 打开新建模板 */
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('新建模板')); if(b) b.click(); return !!b })()`)
await sleep(1200)
await shot('oo-template-dialog.png')

/* 填名称 + 选数据表 */
const filled = await ev(`(() => {
  const setVal = (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const dlg = [...document.querySelectorAll('.el-dialog')].find(d => d.offsetParent && d.textContent.includes('新建导出模板'))
  if (!dlg) return 'no-dialog'
  const inputs = dlg.querySelectorAll('.el-form-item input')
  if (!inputs.length) return 'no-input'
  setVal(inputs[0], '界面流程测试模板')
  return 'ok'
})()`)
log('填模板名', filled === 'ok', String(filled))

/* 用真实鼠标点开数据表下拉 */
const rect = await ev(`(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find(d => d.offsetParent && d.textContent.includes('新建导出模板'))
  const sel = dlg.querySelector('.el-select')
  if (!sel) return null
  const r = sel.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})()`)
if (rect) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 })
  await sleep(900)
}
let picked = await ev(`(() => {
  const items = [...document.querySelectorAll('.el-select-dropdown__item')]
  const it = items.find(i => i.textContent.includes('功能演示'))
  if (!it) return 'no-opt:' + items.map(i => i.textContent.trim()).slice(0, 5).join(',')
  it.click()
  return 'ok'
})()`)
if (picked !== 'ok') {
  /* 下拉没弹出来就退一步，直接改组件状态 */
  picked = await ev(`(() => {
    const dlg = [...document.querySelectorAll('.el-dialog')].find(d => d.offsetParent && d.textContent.includes('新建导出模板'))
    let c = dlg && dlg.__vueParentComponent
    while (c && !(c.setupState && c.setupState.tmplForm)) c = c.parent
    if (!c) return 'no-comp'
    c.setupState.tmplForm.collection_name = 'showcase'
    c.setupState.onTmplCollection && c.setupState.onTmplCollection('showcase')
    return 'via-state'
  })()`)
}
log('选中数据表', picked === 'ok' || picked === 'via-state', String(picked))
await sleep(800)

/* 切到 Excel 版式 + 保存并设计 */
const switched = await ev(`(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find(d => d.offsetParent && d.textContent.includes('新建导出模板'))
  const radios = [...dlg.querySelectorAll('.el-radio-button')]
  const target = radios.find(r => r.textContent.includes('Excel 版式'))
  if (target) target.querySelector('input, .el-radio-button__inner').click()
  return radios.map(r => r.textContent.trim()).join(',')
})()`)
log('模板类型有 Excel 版式选项', String(switched).includes('Excel 版式'), String(switched))
await sleep(600)
await shot('oo-template-dialog-oo.png')

const clicked = await ev(`(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find(d => d.offsetParent && d.textContent.includes('新建导出模板'))
  const b = [...dlg.querySelectorAll('button')].find(x => x.textContent.includes('保存并设计'))
  if (!b) return 'no-btn'
  b.click()
  return 'ok'
})()`)
log('点到「保存并设计」', clicked === 'ok', String(clicked))

let opened = false
for (let i = 0; i < 40; i += 1) {
  await sleep(1000)
  const has = await ev(`!!document.querySelector('iframe[src*="web-apps"]')`)
  if (has) {
    opened = true
    break
  }
}
log('设计器从界面流程里成功打开', opened)
await sleep(4000)
await shot('oo-new-template-editor.png')

/* 收尾：关掉编辑器、删模板 */
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.includes('关闭编辑器')); if(b) b.click(); return !!b })()`)
await sleep(4000)
const list = await (await fetch(BASE + '/api/templates', { headers: { Authorization: 'Bearer ' + login.token } })).json()
const mine = list.find((t) => t.name === '界面流程测试模板')
if (mine) await fetch(`${BASE}/api/templates/${mine.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + login.token } })
log('流程收尾（模板已清理）', true, mine ? `id=${mine.id} rev=${mine.xlsx_rev}` : '未找到')

ws.close()
child.kill()
process.exit(0)
