import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9460
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => { results.push({ n, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} · ${n}${extra ? ' — ' + extra : ''}`) }

const admin = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) })).json()
const auth = { Authorization: 'Bearer ' + admin.token, 'Content-Type': 'application/json' }
const original = await (await fetch(BASE + '/api/public/settings')).json()

const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-e2e6')}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {} await sleep(300) }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pend = new Map()
const errors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) { const p = pend.get(m.id); if (p) { pend.delete(m.id); m.result ? p.resolve(m.result) : p.reject(new Error(JSON.stringify(m.error))) } }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description)
})
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => {
  const o = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })
  if (o.exceptionDetails) throw new Error(o.exceptionDetails.exception?.description || o.exceptionDetails.text)
  return o.result.value
}
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join('shots', n + '.png'), Buffer.from(data, 'base64'))
}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
const go = async (u, w = 2500) => { await send('Page.navigate', { url: BASE + u }); await sleep(w) }

/* 1. 默认：Logo 与演示账号 */
await go('/login', 2800)
const base = await ev(`(() => ({
  logo: document.querySelector('.brand-logo')?.getAttribute('src') || '',
  title: document.querySelector('.login-brand span')?.innerText || '',
  chips: document.querySelectorAll('.demo-chip').length
}))()`)
log('登录页使用已上传的 Logo', !!base.logo && base.logo.startsWith('/uploads/'), base.logo || '未设置')
log('登录页显示演示账号', base.chips > 0, `${base.chips} 个`)

/* 2. 自定义左侧文案与演示账号 */
await fetch(BASE + '/api/settings', {
  method: 'PUT', headers: auth,
  body: JSON.stringify({
    loginHeroTitle: '自定义主标题\n第二行说明',
    loginHeroDesc: '这是管理员自定义的一句话描述',
    loginPoints: ['要点一：支持图片与附件', '要点二：联动规则可视化'],
    showDemoAccounts: true,
    demoAccounts: [
      { label: '老板账号', username: 'admin', password: 'admin123' },
      { label: '只读', username: 'viewer', password: '' }
    ]
  })
})
await go('/login', 2600)
const custom = await ev(`(() => ({
  h1: document.querySelector('.hero-title')?.innerText || '',
  lines: (document.querySelector('.hero-title')?.innerText || '').split('\\n').length,
  desc: document.querySelector('.login-hero p')?.innerText || '',
  points: [...document.querySelectorAll('.login-point')].map(p => p.innerText.trim()),
  chips: [...document.querySelectorAll('.demo-chip')].map(c => c.innerText.replace(/\\s+/g, ' '))
}))()`)
log('左侧主标题可换行定制', custom.lines === 2 && custom.h1.includes('自定义主标题'), JSON.stringify(custom.h1))
log('左侧描述与要点可定制', custom.desc.includes('自定义的一句话描述') && custom.points.length === 2, custom.points.join(' / '))
log('演示账号可由管理员配置', custom.chips.some((c) => c.includes('老板账号')) && custom.chips.length === 2, custom.chips.join(' | '))
log('密码留空时只显示用户名', custom.chips.some((c) => c.trim() === '只读 viewer'), custom.chips[1])
await shot('v7-login-custom')

/* 3. 关闭演示账号 */
await fetch(BASE + '/api/settings', { method: 'PUT', headers: auth, body: JSON.stringify({ showDemoAccounts: false }) })
await go('/login', 2500)
const hidden = await ev(`({ chips: document.querySelectorAll('.demo-chip').length, box: !!document.querySelector('.demo-accounts') })`)
log('关闭后登录页不显示演示账号', hidden.chips === 0 && hidden.box === false, JSON.stringify(hidden))
await shot('v7-login-nodemo')

/* 4. 背景图 */
const bgData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const up = await (await fetch(BASE + '/api/upload', { method: 'POST', headers: auth, body: JSON.stringify({ filename: 'bg.png', data: bgData }) })).json()
await fetch(BASE + '/api/settings', { method: 'PUT', headers: auth, body: JSON.stringify({ loginBg: up.url }) })
await go('/login', 2500)
const bgApplied = await ev(`(() => { const el = document.querySelector('.login-left'); const s = getComputedStyle(el); return { hasImage: s.backgroundImage.includes('url'), bg: s.backgroundImage.slice(0, 60) } })()`)
log('左侧背景图可上传替换', bgApplied.hasImage === true, bgApplied.bg)

/* 恢复原设置 */
await fetch(BASE + '/api/settings', {
  method: 'PUT', headers: auth,
  body: JSON.stringify({
    logo: original.logo,
    title: original.title,
    loginSubtitle: original.loginSubtitle,
    loginHeroTitle: original.loginHeroTitle,
    loginHeroDesc: original.loginHeroDesc,
    loginPoints: original.loginPoints,
    loginBg: original.loginBg,
    showDemoAccounts: original.showDemoAccounts,
    demoAccounts: original.demoAccounts,
    theme: original.theme
  })
})
await go('/login', 2200)
const restored = await ev(`({ chips: document.querySelectorAll('.demo-chip').length, logo: !!document.querySelector('.brand-logo') })`)
log('恢复原设置成功', restored.chips === original.demoAccounts.length && restored.logo === !!original.logo, JSON.stringify(restored))

log('无未捕获 JS 异常', errors.length === 0, errors.slice(0, 2).join(' | ') || '无')
console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.n).join('、'))
ws.close(); child.kill(); process.exit(failed.length ? 1 : 0)
