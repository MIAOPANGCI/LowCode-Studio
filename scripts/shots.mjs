import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9401
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const login = await (
  await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  })
).json()

const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-shot')}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {}
  await sleep(300)
}
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pending = new Map()
const errors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.result ? p.resolve(m.result) : p.reject(new Error(JSON.stringify(m.error))) } }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description)
})
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })

const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join('shots', name + '.png'), Buffer.from(data, 'base64'))
}
const go = async (url, wait = 2500) => { await send('Page.navigate', { url }); await sleep(wait) }

// 登录页
await sleep(1800)
await shot('v2-login')

// 注入 token
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: login.token, user: login.user })}))`)

const pages = [
  ['v2-dashboard', '/'],
  ['v2-modeling', '/modeling'],
  ['v2-designer', '/designer/1'],
  ['v2-runtime', '/app/1'],
  ['v2-flows', '/flows'],
  ['v2-users', '/users'],
  ['v2-settings', '/settings']
]
for (const [name, url] of pages) {
  await go(BASE + url, 2800)
  await shot(name)
}

// 分享页（匿名：清掉 token）
const share = await (
  await fetch(BASE + '/api/shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.token },
    body: JSON.stringify({ page_id: 1, hours: 24 })
  })
).json()
await ev(`localStorage.removeItem('lowcode.auth')`)
await go(`${BASE}/s/${share.token}`, 3000)
await shot('v2-share')

// 浅色
await fetch(BASE + '/api/settings', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.token },
  body: JSON.stringify({ theme: 'light' })
})
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: login.token, user: login.user })}))`)
await go(BASE + '/', 2600)
await shot('v3-light-dashboard')
await go(BASE + '/modeling', 2800)
await shot('v3-light-modeling')
await go(BASE + '/app/1', 2800)
await shot('v3-light-runtime')
await go(BASE + '/settings', 2600)
await shot('v3-light-settings')
console.log('NAV BG:', await ev(`[...document.querySelectorAll('.nav-item')].map(n=>({t:n.innerText.trim().slice(0,6), cls:n.className, bg:getComputedStyle(n).backgroundColor}))`))

// 夜间模式
await fetch(BASE + '/api/settings', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.token },
  body: JSON.stringify({ theme: 'dark' })
})
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: login.token, user: login.user })}))`)
await go(BASE + '/', 2600)
await shot('v2-dark-dashboard')
await go(BASE + '/app/1', 2800)
await shot('v2-dark-runtime')

// 恢复
await fetch(BASE + '/api/settings', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + login.token },
  body: JSON.stringify({ theme: 'auto' })
})
console.log('JS errors:', errors.length ? errors.slice(0, 3) : 'none')
ws.close(); child.kill(); process.exit(0)
