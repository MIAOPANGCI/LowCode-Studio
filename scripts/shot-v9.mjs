import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9488
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=./.tmp-shot4',
  'about:blank'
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
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
await ev(`localStorage.clear()`)
await send('Page.navigate', { url: BASE + '/login?preview=1' })
await sleep(1600)
for (let i = 0; i < 40; i++) {
  if ((await ev('document.querySelectorAll(".login-box input").length')) >= 2) break
  await sleep(300)
}
await shot('v9-login')

await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)
await send('Page.navigate', { url: BASE + '/app/2' })
await sleep(2600)
await shot('v9-contract-auto')

await send('Page.navigate', { url: BASE + '/app/1' })
await sleep(2600)
await shot('v9-customer-auto')

await send('Page.navigate', { url: BASE + '/flows' })
await sleep(2200)
await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('新建流程') || x.textContent.includes('编辑'))
  return true
})()`)
await shot('v9-flows')

ws.close()
child.kill()
process.exit(0)
