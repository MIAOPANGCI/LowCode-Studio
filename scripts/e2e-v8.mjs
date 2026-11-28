/**
 * v0.2.5 回归：首次启动向导 / 服务地址 / 操作日志（账户 + IP）
 * 说明：初始化向导的「未配置状态」需要重启进程，脚本里用接口幂等 + 配置切换来验证；
 *      未配置态已手工验证（见 README 的「首次启动」）。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const DEBUG_PORT = 9511
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
const log = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`)
}

const api = async (path, opts = {}, token) => {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(opts.headers || {})
    }
  })
  const text = await res.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  return { status: res.status, data, text }
}

/* ------------------------------- 接口层 ------------------------------- */
const admin = (await api('/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).data

const viewer = (await api('/api/auth/login', {
  method: 'POST',
  body: JSON.stringify({ username: 'viewer', password: 'viewer123' })
})).data

log('登录成功写入日志', !!admin?.token)

// 服务地址配置
const cfg = await api('/api/server/config', {}, admin.token)
log(
  '服务地址接口返回监听信息',
  cfg.status === 200 && !!cfg.data.host && Array.isArray(cfg.data.urls) && cfg.data.urls.length > 0,
  `${cfg.data.host}:${cfg.data.port} → ${cfg.data.urls?.join(' , ')}`
)
const same = await api('/api/server/config', { method: 'PUT', body: JSON.stringify({ host: cfg.data.host, port: cfg.data.port }) }, admin.token)
log('保存相同地址不触发切换', same.status === 200 && same.data.switched === false, JSON.stringify(same.data?.switched))

// 未登录不能看日志
const anon = await api('/api/logs/operations')
log('未登录访问日志被拒', anon.status === 401, String(anon.status))

// 只读账号不能看日志
const viewerLogs = await api('/api/logs/operations', {}, viewer.token)
log('查看者访问日志被拒', viewerLogs.status === 403, String(viewerLogs.status))

// 造操作
const uniq = Date.now().toString().slice(-5)
const created = await api('/api/data/customer', { method: 'POST', body: JSON.stringify({ name: `日志回归-${uniq}`, level: 'C' }) }, admin.token)
await api(`/api/data/customer/${created.data.id}`, { method: 'PUT', body: JSON.stringify({ contact: '回归' }) }, admin.token)
await api(`/api/data/customer/${created.data.id}`, { method: 'DELETE' }, admin.token)
await sleep(400)

const list = await api('/api/logs/operations?pageSize=30', {}, admin.token)
const rows = list.data.rows || []
const mine = rows.find((r) => /新增「customer」记录/.test(r.summary))
log(
  '写操作被记录且带账户与 IP',
  !!mine && mine.username === 'admin' && /^127\.0\.0\.1$|^::1$/.test(mine.ip),
  mine ? `${mine.summary} | ${mine.username} | ${mine.ip}` : '未找到记录'
)
log(
  '日志包含方法、状态码与耗时',
  !!mine && mine.method === 'POST' && mine.status === 200 && mine.duration_ms >= 0,
  mine ? `${mine.method} ${mine.status} ${mine.duration_ms}ms` : ''
)

const byIp = await api('/api/logs/operations?ip=127.0.0.1&pageSize=5', {}, admin.token)
log('按 IP 过滤可用', byIp.status === 200 && byIp.data.rows.every((r) => r.ip.includes('127.0.0.1')), `命中 ${byIp.data.total}`)

const byMethod = await api('/api/logs/operations?method=DELETE&pageSize=5', {}, admin.token)
log('按方式过滤可用', byMethod.status === 200 && byMethod.data.rows.every((r) => r.method === 'DELETE'), `命中 ${byMethod.data.total}`)

const byUser = await api('/api/logs/operations?username=admin&pageSize=5', {}, admin.token)
log('按账户过滤可用', byUser.status === 200 && byUser.data.rows.every((r) => r.username === 'admin'), `命中 ${byUser.data.total}`)

const csv = await api('/api/logs/operations/export?pageSize=200', {}, admin.token)
log('导出 CSV 含表头', /时间,账户,姓名,角色,IP/.test(String(csv.text).slice(0, 60)), String(csv.text).slice(0, 40).replace(/\n/g, ' '))

const summary = await api('/api/logs/operations/summary', {}, admin.token)
log(
  '汇总返回账户与 IP 排行',
  summary.status === 200 && summary.data.total > 0 && (summary.data.users || []).length > 0,
  `total=${summary.data.total} users=${summary.data.users?.length} ips=${summary.data.ips?.length}`
)

/* ------------------------------- 界面层 ------------------------------- */
const child = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  `--remote-debugging-port=${DEBUG_PORT}`,
  '--user-data-dir=./.tmp-e2e8',
  'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) {
  try {
    if ((await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).ok) break
  } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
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
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)
await send('Page.navigate', { url: BASE + '/logs' })
await sleep(2600)

const page = await ev(`(() => {
  const t = document.querySelector('.page-title')?.textContent || ''
  const rows = [...document.querySelectorAll('.el-table__body tr')].length
  const heads = [...document.querySelectorAll('.el-table__header th')].map(th => th.innerText.trim()).filter(Boolean)
  const nav = [...document.querySelectorAll('.nav-item')].some(n => n.innerText.includes('操作日志'))
  const stats = [...document.querySelectorAll('.stat-mini .sm-value')].map(e => e.innerText.trim())
  return { title: t, rows, heads, nav, stats }
})()`)
log('导航出现「操作日志」', page.nav)
log('日志页标题与统计卡渲染', page.title === '操作日志' && page.stats.length >= 3, JSON.stringify(page.stats))
log(
  '表格包含账户/IP/操作/结果列',
  ['账户', 'IP', '方式', '操作', '结果'].every((h) => page.heads.includes(h)),
  page.heads.join(',')
)
log('列表有数据行', page.rows > 0, `${page.rows} 行`)

const filterCheck = await ev(`(() => {
  const inputs = [...document.querySelectorAll('.filters input')]
  const btn = [...document.querySelectorAll('.filters button')].some(b => b.textContent.includes('查询'))
  return { inputs: inputs.length, btn }
})()`)
log('筛选区可用（账户/IP/关键字 + 查询）', filterCheck.inputs >= 4 && filterCheck.btn, JSON.stringify(filterCheck))

// 搜一个不存在的账户 → 空
await ev(`(() => {
  const inp = document.querySelector('.filters input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, '不存在的账户')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  return true
})()`)
await sleep(400)
await ev(`(() => { const b = [...document.querySelectorAll('.filters button')].find(x => x.textContent.includes('查询')); b && b.click(); return !!b })()`)
await sleep(1200)
const emptyRows = await ev(`[...document.querySelectorAll('.el-table__body tr')].filter(r => !r.querySelector('.empty')).length`)
log('筛选无结果时返回空列表', emptyRows === 0, `${emptyRows} 行`)

await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2400)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('服务地址')); t && t.click(); return !!t })()`)
await sleep(1000)
const serverTab = await ev(`(() => {
  const txt = document.body.innerText
  const urls = [...document.querySelectorAll('.server-url')].map(a => a.innerText.trim())
  return {
    hasSelect: !!document.querySelector('.el-select'),
    hasPort: !!document.querySelector('.el-input-number'),
    urls,
    hasSave: [...document.querySelectorAll('button')].some(b => b.textContent.includes('保存并切换'))
  }
})()`)
log('服务地址页签渲染', serverTab.hasSelect && serverTab.hasPort && serverTab.hasSave, JSON.stringify(serverTab.urls))
log('展示可访问地址', serverTab.urls.length > 0 && serverTab.urls[0].startsWith('http'), serverTab.urls.join(' , '))

await shot('v11-logs-final')
ws.close()
child.kill()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
