import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9571
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-shot13', 'about:blank'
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
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}

await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1660, height: 1500, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

await send('Page.navigate', { url: BASE + '/app/3' }); await sleep(3000)
await shot('v14-showcase')

// 打开打印模板预览
await send('Page.navigate', { url: BASE + '/settings' }); await sleep(2600)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('导出模板')); t && t.click(); return !!t })()`)
await sleep(900)
await ev(`(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const row = rows.find(r => r.innerText.includes('工单打印模板'))
  const b = row && [...row.querySelectorAll('button')].find(x => x.innerText.trim() === '预览')
  b && b.click(); return !!b
})()`)
await sleep(2600)
await shot('v14-template-print')

ws.close(); child.kill()
process.exit(0)
