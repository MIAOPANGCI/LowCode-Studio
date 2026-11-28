/**
 * 截图：首次启动向导 / 操作日志 / 服务地址设置
 * 运行前请保证服务处于「首次启动」状态（data/server.json 不存在，监听 3001）
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9501
const BASE = 'http://127.0.0.1:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const child = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=./.tmp-shot10',
  'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break
  } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/setup')}`, { method: 'PUT' })).json()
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
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1, mobile: false })
await sleep(1800)
await shot('v10-setup')

// 用页面上的表单完成初始化（点「保存并启动服务」）
await ev(`(() => { const b = document.getElementById('submit'); b && b.click(); return !!b })()`)
await sleep(2600)
await shot('v10-setup-done')

// 等服务按新地址起来后继续
await sleep(2500)
const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: login.token, user: login.user })}))`)

// 造几条操作，让日志页有内容
const H = { Authorization: 'Bearer ' + login.token, 'Content-Type': 'application/json' }
await fetch(BASE + '/api/data/customer', { method: 'POST', headers: H, body: JSON.stringify({ name: '截图用客户', level: 'B' }) }).catch(() => {})
await fetch(BASE + '/api/data/contract/1', { method: 'PUT', headers: H, body: JSON.stringify({ owner: '赵敏' }) }).catch(() => {})

await send('Page.navigate', { url: BASE + '/logs' })
await sleep(2800)
await shot('v10-logs')

await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2600)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('服务地址')); t && t.click(); return !!t })()`)
await sleep(1200)
await shot('v10-server-tab')

ws.close()
child.kill()
process.exit(0)
