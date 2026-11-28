import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9541
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-shot12', 'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break
  } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id).resolve(m.result)
    pending.delete(m.id)
  }
})
const send = (method, params = {}) =>
  new Promise((res) => {
    const i = ++seq
    pending.set(i, { resolve: res })
    ws.send(JSON.stringify({ id: i, method, params }))
  })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1700, height: 1000, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

await send('Page.navigate', { url: BASE + '/app/2' })
await sleep(2800)
await shot('v12-contract-types')

await send('Page.navigate', { url: BASE + '/modeling?c=contract' })
await sleep(2500)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('添加字段')); b && b.click(); return !!b })()`)
await sleep(1000)
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('添加字段'))
  const target = d && [...d.querySelectorAll('.type-card')].find(c => c.innerText.trim() === '自动编号')
  target && target.click()
  return !!target
})()`)
await sleep(700)
await shot('v12-field-types')

ws.close()
child.kill()
process.exit(0)
