import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9410
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const UNIQ = Date.now().toString().slice(-6)
const results = []
const log = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} · ${name}${extra ? ' — ' + extra : ''}`)
}

const apiFetch = async (url, opts = {}, token) => {
  const headers = { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) }
  const res = await fetch(BASE + url, { ...opts, headers })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return { status: res.status, data }
}
const loginAs = async (u, p) => (await apiFetch('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: u, password: p }) })).data

/* ------------------------------- API 测试 -------------------------------- */
const admin = await loginAs('admin', 'admin123')
const manager = await loginAs('manager', 'manager123')
const viewer = await loginAs('viewer', 'viewer123')
log('三种角色均可登录', !!admin?.token && !!manager?.token && !!viewer?.token, `admin=${admin?.user.role} manager=${manager?.user.role} viewer=${viewer?.user.role}`)

let r = await apiFetch('/api/data/customer', { method: 'POST', body: JSON.stringify({ name: '权限测试' }) }, viewer.token)
log('查看者不能新增数据', r.status === 403, `${r.status} ${r.data?.error || ''}`)

r = await apiFetch('/api/collections', { method: 'POST', body: JSON.stringify({ name: 'x_test', title: 'x' }) }, viewer.token)
log('查看者不能建模', r.status === 403, `${r.status}`)

r = await apiFetch('/api/users', {}, manager.token)
log('编辑者不能管理用户', r.status === 403, `${r.status}`)

r = await apiFetch('/api/users', {}, admin.token)
log('管理员可查看用户', r.status === 200 && Array.isArray(r.data), `${r.data?.length} 个账号`)

r = await apiFetch('/api/collections/customer/fields', {}, admin.token)
const hasImage = r.data.some((f) => f.type === 'image')
const hasRating = r.data.some((f) => f.type === 'rating')
log('新字段类型已生效（图片/评分）', hasImage && hasRating)

// 上传
const up = await apiFetch('/api/upload', { method: 'POST', body: JSON.stringify({ filename: 'logo.png', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }) }, admin.token)
const upStatus = up.data?.url ? (await fetch(BASE + up.data.url)).status : 0
log('图片上传并可访问', upStatus === 200, up.data?.url)

// 用图片字段写入
const created = await apiFetch('/api/data/customer', { method: 'POST', body: JSON.stringify({ name: `图片测试客户-${UNIQ}`, level: 'B', logo: up.data.url, rating: 4 }) }, admin.token)
log('图片/评分字段可写入', created.status === 200 && created.data?.logo === up.data.url && created.data?.rating === 4, `logo=${created.data?.logo}`)

// 自动化
const contract = await apiFetch('/api/data/contract', { method: 'POST', body: JSON.stringify({ title: '自动化验证合同', customer_id: 4, amount: 760000, status: 'running' }) }, admin.token)
await sleep(600)
const cust4 = await apiFetch('/api/data/customer/4', {}, admin.token)
const logs = await apiFetch('/api/flows/logs', {}, admin.token)
log('自动化流程触发（合同→客户升级）', cust4.data?.level === 'A' && logs.data?.some((l) => l.status === 'success'), `客户等级=${cust4.data?.level} 日志=${logs.data?.length}`)

// 导出模板
const tplList = await apiFetch('/api/templates', {}, admin.token)
const tplId = tplList.data.find((x) => x.collection_name === 'customer')?.id
const csv = await fetch(BASE + `/api/data/customer/export?templateId=${tplId}&token=` + admin.token).then((x) => x.text())
log('导出模板生效（含标题行与自定义列）', csv.includes('客户名单') && csv.includes('客户名称') && !csv.includes('年度合同额'), csv.split('\n')[0])

// 备份导出 + 导入
const bk = await apiFetch('/api/backup/export', {}, admin.token)
const bkCount = Object.values(bk.data?.records || {}).reduce((s, x) => s + x.length, 0)
log('备份导出结构完整', bk.data?.app === 'LowCode-Studio' && bk.data.collections.length >= 2 && bkCount > 0, `${bk.data.collections.length} 表 / ${bkCount} 记录`)

const imp = await apiFetch('/api/backup/import', { method: 'POST', body: JSON.stringify({ data: bk.data, mode: 'replace' }) }, admin.token)
const after = await apiFetch('/api/data/customer?pageSize=1', {}, admin.token)
log('备份导入成功', imp.status === 200 && after.data?.total >= 0, `导入 ${imp.data?.records} 条，现有 ${after.data?.total} 条`)

// 分享过期
const pageList = await apiFetch('/api/pages', {}, admin.token)
const firstPageId = pageList.data[0].id
const s1 = await apiFetch('/api/shares', { method: 'POST', body: JSON.stringify({ page_id: firstPageId, hours: -1 }) }, admin.token)
const expired = await fetch(`${BASE}/api/share/${s1.data.token}`)
log('分享可设过期（-1 小时即失效）', expired.status === 404, `HTTP ${expired.status}`)
const s2 = await apiFetch('/api/shares', { method: 'POST', body: JSON.stringify({ page_id: firstPageId, hours: 24 }) }, admin.token)
const shareRes = await fetch(`${BASE}/api/share/${s2.data.token}`)
const publicView = await shareRes.json()
log(
  '分享页剔除写操作',
  shareRes.status === 200 && publicView.blocks?.every((b) => (b.config.actions || []).length === 0),
  `${shareRes.status} · ${publicView.blocks?.length || 0} 个区块 ${publicView.error || ''}`
)

/* -------------------------------- UI 测试 -------------------------------- */
const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-e2e')}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {} await sleep(300) }
const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(t.webSocketDebuggerUrl)
await new Promise((res) => ws.addEventListener('open', res, { once: true }))
let msgId = 0
const pending = new Map()
const jsErrors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.result ? p.resolve(m.result) : p.reject(new Error(JSON.stringify(m.error))) } }
  else if (m.method === 'Runtime.exceptionThrown') jsErrors.push(m.params.exceptionDetails?.exception?.description)
})
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++msgId; pending.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => {
  const out = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })
  if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text)
  return out.result.value
}
await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1000, deviceScaleFactor: 1, mobile: false })
const setAuth = (l) => ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: l?.token, user: l?.user })}))`)
const go = async (url, wait = 2600) => { await send('Page.navigate', { url: BASE + url }); await sleep(wait) }

// 清掉上一次运行残留的登录态，确保停在登录页
await ev(`localStorage.clear()`)
await send('Page.navigate', { url: BASE + '/login' })
await sleep(1500)

// 登录页真实登录（viewer）
for (let i = 0; i < 40; i++) {
  const n = await ev('document.querySelectorAll(".login-box input").length')
  if (n >= 2) break
  await sleep(300)
}
await ev(`(() => {
  const inputs = [...document.querySelectorAll('.login-box input')];
  const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, v); el.dispatchEvent(new Event('input',{bubbles:true})) };
  set(inputs[0], 'viewer'); set(inputs[1], 'viewer123'); return inputs.length
})()`)
await sleep(300)
await ev(`[...document.querySelectorAll('.login-box button')].find(b=>b.textContent.includes('登录')).click()`)
await sleep(2600)
const viewerHome = await ev(`({ url: location.pathname, readonly: document.body.innerText.includes('只读模式'), hasUsers: document.body.innerText.includes('用户与权限') })`)
log('查看者登录后进入只读模式', viewerHome.url === '/' && viewerHome.readonly === true, JSON.stringify(viewerHome))

await go('/app/1')
const viewerTable = await ev(`({ create: [...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='新建'), edit: [...document.querySelectorAll('.el-table__body button')].some(b=>b.textContent.trim()==='编辑'), rows: document.querySelectorAll('.el-table__body tr').length })`)
log('查看者看不到增改按钮', viewerTable.create === false && viewerTable.edit === false && viewerTable.rows > 0, JSON.stringify(viewerTable))

// 切管理员
await setAuth(admin)
await go('/modeling', 3000)
const modeling = await ev(`({ fields: document.querySelectorAll('.el-table__body tr').length, help: document.body.innerText.includes('字段类型说明'), rule: document.body.innerText.includes('已配置') })`)
log('建模页展示字段与联动状态', modeling.fields >= 10 && modeling.help && modeling.rule, JSON.stringify(modeling))

// 打开规则构建器
await ev(`(() => {
  const row = [...document.querySelectorAll('.el-table__body tr')].find(r => r.innerText.includes('联系电话'))
  const btn = [...row.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')
  btn && btn.click(); return !!btn
})()`)
await sleep(1200)
const rule = await ev(`(() => {
  const dlg = [...document.querySelectorAll('.el-drawer')].find((d) => d.innerText.includes('编辑字段'))
  if (!dlg) return { ok: false }
  const text = dlg.innerText
  return {
    ok: text.includes('联动规则') && text.includes('规则 1'),
    hasRequire: text.includes('设为必填'),
    hasCondition: text.includes('客户等级'),
    typeHelp: text.includes('适用：')
  }
})()`)
log('可视化联动规则可读可改', rule.ok && rule.hasRequire && rule.hasCondition, JSON.stringify(rule))
log('字段类型带用途说明', rule.typeHelp === true)
await ev(`[...document.querySelectorAll('.el-drawer')].find((d) => d.innerText.includes('编辑字段'))?.querySelectorAll('button') && [...[...document.querySelectorAll('.el-drawer')].find((d) => d.innerText.includes('编辑字段')).querySelectorAll('button')].find(b=>b.textContent.trim()==='取消')?.click()`)
await sleep(500)

// 主题切换（深色）
await go('/settings', 2600)
await ev(`(() => { const b=[...document.querySelectorAll('.el-radio-button')].find(x=>x.textContent.includes('深色')); b&&b.click(); return true })()`)
await sleep(900)
const darkApplied = await ev(`document.documentElement.classList.contains('dark')`)
log('切换到深色主题立即生效', darkApplied === true)
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('保存外观设置')); b&&b.click(); return true })()`)
await sleep(1000)
const persisted = await fetch(BASE + '/api/public/settings').then((x) => x.json())
log('外观设置持久化', persisted.theme === 'dark', `theme=${persisted.theme}`)
await fetch(BASE + '/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin.token }, body: JSON.stringify({ theme: 'auto' }) })

// 用户页
await go('/users', 2600)
const usersPage = await ev(`({ cards: document.querySelectorAll('.role-card').length, rows: document.querySelectorAll('.el-table__body tr').length, text: document.body.innerText.includes('三级角色') })`)
log('用户与权限页渲染三级角色', usersPage.cards === 3 && usersPage.rows >= 3 && usersPage.text, JSON.stringify(usersPage))

log('全程无未捕获 JS 异常', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | ') || '无')

console.log('\n=== 汇总 ===')
const failed = results.filter((x) => !x.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.name).join('、'))
ws.close(); child.kill(); process.exit(failed.length ? 1 : 0)
