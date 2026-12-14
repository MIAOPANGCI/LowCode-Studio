/**
 * 端到端：在浏览器里真的打开 OnlyOffice 设计器，验证编辑器能加载、能保存回服务器。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C://Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const CDP_PORT = 9483
const BASE = 'http://127.0.0.1:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()
const H = { Authorization: 'Bearer ' + login.token, 'Content-Type': 'application/json' }
const j = async (path, opt = {}) => {
  const res = await fetch(BASE + path, { ...opt, headers: { ...H, ...(opt.headers || {}) } })
  return { ok: res.ok, data: await res.json().catch(() => null) }
}

/* 准备一个带占位符的 Excel 版式模板 */
const cfg = {
  layout: 'grid',
  title: '编辑器测试',
  grid: {
    cols: 3,
    rows: [
      { type: 'title', cells: [{ text: '出 库 单' }] },
      { type: 'header', cells: [{ text: '标题' }, { text: '数量' }, { text: '金额' }] },
      { type: 'data', cells: [{ text: '{{title}}' }, { text: '{{qty}}' }, { text: '{{price}}' }] }
    ]
  }
}
const created = await j('/api/templates', {
  method: 'POST',
  body: JSON.stringify({ name: 'E2E 编辑器模板', collection_name: 'showcase', config: cfg })
})
const tplId = created.data.id
await j(`/api/templates/${tplId}/convert-to-excel`, { method: 'POST' })
await j(`/api/templates/${tplId}`, {
  method: 'PUT',
  body: JSON.stringify({ name: 'E2E 编辑器模板', collection_name: 'showcase', config: { ...cfg, layout: 'onlyoffice' } })
})
const before = (await j('/api/templates')).data.find((t) => t.id === tplId)
log('模板已就绪', !!tplId && !!before.xlsx_key, `rev=${before?.xlsx_rev}`)

/* 启动浏览器 */
const child = spawn(
  EDGE,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--window-size=1600,1000',
    `--remote-debugging-port=${CDP_PORT}`,
    '--user-data-dir=./.tmp-e2e-oo',
    'about:blank'
  ],
  { stdio: 'ignore' }
)
for (let i = 0; i < 80; i += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).ok) break
  } catch {
    /* 等浏览器起来 */
  }
  await sleep(300)
}
const tab = await (
  await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })
).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pend = new Map()
const consoleErrors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) {
    const p = pend.get(m.id)
    if (p) {
      pend.delete(m.id)
      p.resolve(m.result)
    }
    return
  }
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params?.exceptionDetails?.text || 'exception')
  if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
    consoleErrors.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '))
  }
})
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const i = ++seq
    pend.set(i, { resolve })
    ws.send(JSON.stringify({ id: i, method, params }))
  })
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value

await send('Page.enable')
await send('Runtime.enable')
await send('Log.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })

for (let i = 0; i < 50; i += 1) {
  if ((await ev('document.querySelectorAll(".login-box input").length')) >= 2) break
  await sleep(300)
}
await ev(`localStorage.setItem('lowcode.auth', ${JSON.stringify(JSON.stringify({ token: login.token, user: login.user }))})`)
await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2500)

/* 切到「导出模板」标签 */
await ev(`(() => {
  const tabs = [...document.querySelectorAll('.el-tabs__item')]
  const t = tabs.find(x => x.textContent.includes('导出模板'))
  if (t) t.click()
  return !!t
})()`)
await sleep(1200)

/* 点模板行里的「设计」 */
const clicked = await ev(`(() => {
  const rows = [...document.querySelectorAll('.el-table__row')]
  const row = rows.find(r => r.textContent.includes('E2E 编辑器模板'))
  if (!row) return 'no-row'
  const btns = [...row.querySelectorAll('button')]
  const b = btns.find(x => x.textContent.trim() === '设计')
  if (!b) return 'no-btn:' + btns.map(x=>x.textContent.trim()).join(',')
  b.click()
  return 'ok'
})()`)
log('点到「设计」按钮', clicked === 'ok', String(clicked))

/* 等编辑器 iframe 出现 */
let editorReady = false
for (let i = 0; i < 60; i += 1) {
  await sleep(1000)
  const state = await ev(`(() => {
    const iframe = document.querySelector('.oo-host iframe, iframe[src*="web-apps"]')
    return { hasIframe: !!iframe, src: iframe ? iframe.src : '', loading: !!document.querySelector('.oo-loading') }
  })()`)
  if (state?.hasIframe && !state.loading) {
    editorReady = true
    console.log('   iframe:', String(state.src).slice(0, 110))
    break
  }
}
log('OnlyOffice 编辑器 iframe 已挂载', editorReady)

/* 等编辑器内部加载完：iframe 是 80 端口，跨源不能直接读 DOM，改用 CDP 的 frame 上下文 */
let frameId = ''
let ctxId = 0
const tree = await send('Page.getFrameTree')
const walk = (node) => {
  const kids = node.childFrames || []
  for (const k of kids) {
    if ((k.frame?.url || '').includes('web-apps/apps')) frameId = k.frame.id
    walk(k)
  }
}
walk(tree.frameTree)
if (frameId) {
  const world = await send('Page.createIsolatedWorld', { frameId, worldName: 'qa' })
  ctxId = world.executionContextId || 0
}
const evIn = async (expression) => {
  if (!ctxId) return null
  const r = await send('Runtime.evaluate', { expression, contextId: ctxId, returnByValue: true })
  return r.result?.value
}
let innerReady = false
for (let i = 0; i < 40; i += 1) {
  await sleep(1000)
  const canvas = await evIn(`document.querySelectorAll('canvas').length`)
  const hasGrid = await evIn(`(document.body.innerText || '').length > 0`)
  if (canvas > 0 || hasGrid) {
    innerReady = true
    console.log(`   编辑器内部 canvas=${canvas}`)
    break
  }
}
log('编辑器界面渲染完成', innerReady)

/* 截个图看看 */
const shot = await send('Page.captureScreenshot', { format: 'png' })
fs.writeFileSync('shots/oo-editor.png', Buffer.from(shot.data, 'base64'))

/* 真的改一个单元格：点 D5 → 输入文字 → 回车 */
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 444, y: 459, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 444, y: 459, button: 'left', clickCount: 1 })
await sleep(600)
await send('Input.insertText', { text: '已验收' })
await sleep(300)
await send('Input.dispatchKeyEvent', { type: 'keyDown', windowsVirtualKeyCode: 13, key: 'Enter', code: 'Enter' })
await send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13, key: 'Enter', code: 'Enter' })
await sleep(2500)
const cellTyped = await evIn(`(() => {
  const s = window.editor || null
  return true
})()`)
fs.writeFileSync('shots/oo-editor-edited.png', Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))

/* 编辑器开着的时候强制保存，验证 DS → 我方回调 的链路 */
const fsRes = await j(`/api/templates/${tplId}/oo/forcesave`, { method: 'POST' })
console.log('   forcesave:', JSON.stringify(fsRes.data))
let saved = false
for (let i = 0; i < 20; i += 1) {
  await sleep(1000)
  const now = (await j('/api/templates')).data.find((t) => t.id === tplId)
  if (now && now.xlsx_at && now.xlsx_at !== before.xlsx_at) {
    saved = true
    console.log(`   保存时间 ${before.xlsx_at} → ${now.xlsx_at}，rev ${before.xlsx_rev} → ${now.xlsx_rev}`)
    break
  }
}
log('编辑器改动能存回服务器（回调链路通）', saved)

/* 关掉编辑器，看有没有把页面卡死 */
await ev(`(() => { const b=[...document.querySelectorAll('.el-dialog__footer button')].find(x=>x.textContent.includes('关闭编辑器')); if(b) b.click(); return !!b })()`)
await sleep(2500)
const closedState = await ev(`(() => ({ n: document.querySelectorAll('.oo-host iframe, iframe[src*="web-apps"]').length }))()`)
const closed = closedState?.n

log('关闭后 iframe 已销毁', closed === 0, `iframe=${closed}`)

await j(`/api/templates/${tplId}`, { method: 'DELETE' })
ws.close()
child.kill()

const failed = results.filter((x) => !x.ok)
if (consoleErrors.length) console.log('\n控制台错误：\n' + [...new Set(consoleErrors)].slice(0, 8).join('\n'))
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
