/**
 * 前台全流程走查：逐页加载 + 关键交互（新建/联动规则/表格操作/设计器/设置页签/用户）
 * 收集：控制台报错、异常、4xx/5xx 请求、可见的错误提示
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9601
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-qa-ui', 'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 100; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

let seq = 0
const pending = new Map()
const consoleErrors = []
const failedRequests = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id).resolve(m.result)
    pending.delete(m.id)
    return
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const text = JSON.stringify(m.params.exceptionDetails?.exception?.description ?? '')
    if (text.includes('chrome-extension://')) return
    consoleErrors.push('异常: ' + (m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || '').slice(0, 200))
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    const text = m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')
    // 浏览器扩展（翻译/广告拦截）的报错与产品无关
    if (text.includes('chrome-extension://')) return
    consoleErrors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200))
  }
  if (m.method === 'Network.responseReceived') {
    const r = m.params.response
    if (r.status >= 400 && !r.url.includes('/api/logs')) failedRequests.push(`${r.status} ${r.url.replace(BASE, '')}`)
  }
})
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++seq; pending.set(i, { resolve: res }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}

const issues = []
const note = (step, msg) => {
  issues.push(`${step} :: ${msg}`)
  console.log('  ⚠', step, '::', msg)
}
const resetErrors = () => { consoleErrors.length = 0; failedRequests.length = 0 }

await send('Page.enable')
await send('Runtime.enable')
await send('Network.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

const pageInfo = async () =>
  ev(`(() => {
    const t = document.querySelector('.page-title')?.innerText?.trim() || ''
    const errs = [...document.querySelectorAll('.el-message--error, .el-notification--error')].map(e => e.innerText.trim())
    const empties = [...document.querySelectorAll('.el-empty__description')].map(e => e.innerText.trim())
    const body = document.body.innerText || ''
    return { title: t, errs, empties, len: body.length, hasLogin: !!document.querySelector('input[type=password]') }
  })()`)

/* ------------------------------ 逐页走查 ------------------------------ */
const routes = [
  ['/', 'dashboard'],
  ['/modeling', 'modeling'],
  ['/modeling?c=showcase', 'modeling-detail'],
  ['/designer', 'designer-list'],
  ['/flows', 'flows'],
  ['/users', 'users'],
  ['/settings', 'settings'],
  ['/logs', 'logs'],
  ['/app/1', 'app-customer'],
  ['/app/2', 'app-contract'],
  ['/app/3', 'app-showcase']
]

for (const [path, name] of routes) {
  resetErrors()
  await send('Page.navigate', { url: BASE + path })
  await sleep(name.startsWith('app') ? 3000 : 2400)
  const info = await pageInfo()
  if (info.hasLogin) note(name, '被跳回登录页')
  if (!info.title) note(name, '页面标题未渲染')
  if (info.errs.length) note(name, '弹出错误：' + info.errs.join(' | '))
  if (consoleErrors.length) note(name, '控制台报错：' + consoleErrors.slice(0, 3).join(' | '))
  const bad = failedRequests.filter((u) => !u.includes('/api/auth/me'))
  if (bad.length) note(name, '接口失败：' + [...new Set(bad)].slice(0, 4).join(' | '))
  console.log(`· ${name}  ${info.title || '(无标题)'}  len=${info.len}`)
  if (path === '/app/3') await shot('qa-showcase')
}

/* --------------------------- 表格 + 联动规则 --------------------------- */
resetErrors()
await send('Page.navigate', { url: BASE + '/app/3' })
await sleep(3000)

// 打开新建表单
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '新建'); b && b.click(); return !!b })()`)
await sleep(1200)
const dlgOk = await ev(`!!document.querySelector('.el-dialog')`)
if (!dlgOk) note('新建表单', '点击新建没有打开弹窗')

// 不填标题直接提交 → 应拦截
await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.includes('创建')); b && b.click(); return !!b })()`)
await sleep(900)
const requiredHit = await ev(`(() => {
  const errs = [...document.querySelectorAll('.el-form-item__error')].map(e => e.innerText.trim())
  return errs
})()`)
if (!requiredHit.length) note('表单必填', '空标题提交未被拦截')
else console.log('  ✓ 必填校验生效：' + requiredHit.join(' / '))

// 联动规则：标签选「加急」→ 交付日期应变必填
const ruleState = await ev(`(async () => {
  const items = [...document.querySelectorAll('.el-dialog .el-form-item')]
  const tagItem = items.find(i => i.innerText.includes('标签'))
  if (!tagItem) return { err: '找不到标签字段' }
  tagItem.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await new Promise(r => setTimeout(r, 500))
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const opt = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('加急'))
  opt && opt.click()
  await new Promise(r => setTimeout(r, 700))
  const due = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.innerText.includes('交付日期'))
  return { required: !!due?.classList?.contains('is-required'), text: due?.innerText?.slice(0, 20) }
})()`)
if (ruleState.err) note('联动规则', ruleState.err)
else if (!ruleState.required) note('联动规则', '选了「加急」标签，交付日期没有变必填')
else console.log('  ✓ 联动规则生效：标签=加急 → 交付日期必填')

await shot('qa-form-rule')

// 关闭弹窗（点取消）
await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.textContent.trim() === '取消'); b && b.click(); return !!b })()`)
await sleep(600)

/* ---------------------------- 表格操作 ---------------------------- */
resetErrors()
// 搜索
await ev(`(() => {
  const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder || '').includes('搜索')) || document.querySelector('.card-head input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'A 型')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }))
  return true
})()`)
await sleep(1500)
const searchRows = await ev(`[...document.querySelectorAll('.el-table__body tr')].filter(r => !r.querySelector('.el-table__empty-block')).length`)
console.log('  搜索结果行数：', searchRows)
if (searchRows === 0) note('表格搜索', '搜索「A 型」没有结果')

// 分页存在
const pager = await ev(`!!document.querySelector('.el-pagination')`)
if (!pager) note('表格分页', '没有分页组件')

/* ---------------------------- 设置页签 ---------------------------- */
resetErrors()
await send('Page.navigate', { url: BASE + '/settings' })
await sleep(2600)
const tabs = await ev(`[...document.querySelectorAll('.el-tabs__item')].map(t => t.innerText.trim())`)
console.log('  设置页签：', tabs.join(' / '))
for (const label of tabs) {
  await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.trim() === ${JSON.stringify(label)}); t && t.click(); return !!t })()`)
  await sleep(1100)
  const visible = await ev(`document.querySelector('.el-tab-pane:not([style*="display: none"])')?.innerText?.length || 0`)
  if (!visible) note('设置页签 ' + label, '内容为空')
  if (consoleErrors.length) note('设置页签 ' + label, '控制台报错：' + consoleErrors.slice(-2).join(' | '))
}
await shot('qa-settings')

/* ---------------------------- 设计器 ---------------------------- */
resetErrors()
await send('Page.navigate', { url: BASE + '/designer' })
await sleep(2400)
const pagesListed = await ev(`document.querySelectorAll('.card, .page-card, .el-table__body tr').length`)
if (!pagesListed) note('页面设计', '页面列表为空')

/* ---------------------------- 流程编辑 ---------------------------- */
resetErrors()
await send('Page.navigate', { url: BASE + '/flows' })
await sleep(2400)
const flowCount = await ev(`document.querySelectorAll('.flow-card').length`)
console.log('  流程卡片数：', flowCount)
if (!flowCount) note('自动化流程', '没有流程卡片')
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建流程')); b && b.click(); return !!b })()`)
await sleep(1200)
const flowDlg = await ev(`!!document.querySelector('.el-dialog')`)
if (!flowDlg) note('自动化流程', '新建流程弹窗没打开')
await shot('qa-flow')

/* ---------------------------- 用户页 ---------------------------- */
resetErrors()
await send('Page.navigate', { url: BASE + '/users' })
await sleep(2200)
const userRows = await ev(`[...document.querySelectorAll('.el-table__body tr')].length`)
if (!userRows) note('用户与权限', '账号列表为空')

/* ---------------------------- 汇总 ---------------------------- */
console.log('\n===== 问题汇总 =====')
if (!issues.length) console.log('未发现明显问题')
for (const i of issues) console.log(' -', i)

ws.close()
child.kill()
process.exit(0)
