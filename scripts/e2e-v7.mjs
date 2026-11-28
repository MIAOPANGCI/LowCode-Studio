/**
 * v0.2.4 回归：系统自动字段 / 自动取值字段 / 跨表自动化 / 联动规则动作增强
 * 以及登录页预览、左侧光晕设置
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9475
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
const log = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`)
}

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

/* ------------------------------ 接口层 ------------------------------ */
const apiFetch = async (path, opts = {}, token = login.token) => {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts.headers || {}) }
  })
  const text = await res.text()
  let data = null
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  return { status: res.status, data }
}

// 1. 系统自动字段
const custFields = (await apiFetch('/api/collections/customer')).data.fields
log(
  '客户表含系统自动字段',
  ['created_by', 'updated_at'].every((n) => custFields.some((f) => f.name === n && f.type === n)),
  custFields.filter((f) => ['created_by', 'created_at', 'updated_by', 'updated_at'].includes(f.type)).map((f) => f.name).join(',')
)

const created = await apiFetch('/api/data/customer', {
  method: 'POST',
  body: JSON.stringify({ name: '自动字段回归客户' + Date.now().toString().slice(-4), level: 'C' })
})
log(
  '新建记录自动写入创建人与时间',
  !!created.data?.created_by && !!created.data?.created_at,
  `created_by=${created.data?.created_by} created_at=${created.data?.created_at}`
)

const updated = await apiFetch(`/api/data/customer/${created.data.id}`, {
  method: 'PUT',
  body: JSON.stringify({ contact: '回归' })
})
log(
  '更新记录刷新更新人',
  updated.data?.updated_by === created.data?.updated_by && !!updated.data?.updated_at,
  `updated_by=${updated.data?.updated_by}`
)

// 2. 自动取值字段
const contractFields = (await apiFetch('/api/collections/contract')).data.fields
const look = contractFields.find((f) => f.type === 'lookup')
log('合同表含自动取值字段', !!look && look.config?.sourceField === 'level', JSON.stringify(look?.config || {}))

const newContract = await apiFetch('/api/data/contract', {
  method: 'POST',
  body: JSON.stringify({ title: '自动取值回归', customer_id: 2, amount: 1000 })
})
log('新建时按关联记录取值', ['A', 'B', 'C'].includes(newContract.data?.customer_level), `customer_level=${newContract.data?.customer_level}`)

const cust3 = (await apiFetch('/api/data/customer/3')).data
const moved = await apiFetch(`/api/data/contract/${newContract.data.id}`, {
  method: 'PUT',
  body: JSON.stringify({ customer_id: 3 })
})
log(
  '换关联记录后重算取值',
  moved.data?.customer_level === cust3.level,
  `客户3 等级 ${cust3.level} → 合同取值 ${moved.data?.customer_level}`
)

// 3. 跨表自动化
const flows = (await apiFetch('/api/flows')).data
const cross = flows.find((f) => JSON.stringify(f.condition || {}).includes('"via"'))
log('存在跨表条件的流程', !!cross, cross ? cross.name : '未找到')

const targetContract = (await apiFetch('/api/data/contract?pageSize=50')).data.rows.find((r) => r.customer_id === '1' || r.customer_id === 1)
const runRes = await apiFetch(`/api/flows/${cross.id}/run`, { method: 'POST', body: JSON.stringify({ recordId: targetContract.id }) })
log('跨表流程手动执行成功', runRes.data?.ok !== false && !runRes.data?.skipped, JSON.stringify(runRes.data).slice(0, 120))

const logs = (await apiFetch('/api/flows/logs?limit=5')).data
log('跨表动作写入日志', logs.some((l) => /customer#1/.test(l.message)), logs[0]?.message?.slice(0, 60) || '')

// 4. 联动规则动作
const custCol = (await apiFetch('/api/collections/customer')).data
const phoneField = custCol.fields.find((f) => f.name === 'phone')
log('规则支持跨字段动作', Array.isArray(phoneField?.rules?.list), `规则数=${phoneField?.rules?.list?.length || 0}`)

/* ------------------------------ 界面层 ------------------------------ */
const child = spawn(EDGE, [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  '--user-data-dir=./.tmp-e2e7',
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
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + name + '.png', Buffer.from(data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false })
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: login.token, user: login.user })}))`)

// 建模页：字段类型说明抽屉
await send('Page.navigate', { url: BASE + '/modeling' })
for (let i = 0; i < 40; i++) {
  if ((await ev(`document.querySelectorAll('button').length`)) > 5) break
  await sleep(300)
}
await sleep(1200)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('字段类型说明')); b && b.click(); return !!b })()`)
await sleep(900)
const helpText = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('字段类型说明'))
  return d ? d.innerText : ''
})()`)
log(
  '类型说明含系统自动与自动取值',
  /创建人/.test(helpText) && /自动取值/.test(helpText) && /创建时间/.test(helpText),
  helpText ? `长度 ${helpText.length}` : '抽屉未打开'
)
await shot('v8-field-types')
await ev(`document.querySelector('.el-drawer__close-btn')?.click()`)
await sleep(500)

// 字段对话框：自动取值配置
await ev(`(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const row = rows.find(r => r.innerText.includes('客户名称'))
  const btn = row && [...row.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')
  btn && btn.click()
  return !!btn
})()`)
await sleep(900)
const dlgTypes = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  return d ? d.innerText.includes('自动取值') : false
})()`)
log('字段对话框可选择自动取值类型', dlgTypes)
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  const btn = d && [...d.querySelectorAll('button')].find(b => b.textContent.trim() === '取消')
  btn && btn.click()
  return true
})()`)
await sleep(600)

// 流程编辑弹窗：跨表条件与跨表动作
await send('Page.navigate', { url: BASE + '/flows' })
await sleep(2200)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('新建流程')); b && b.click(); return !!b })()`)
await sleep(1100)
await ev(`(() => {
  const d = document.querySelector('.el-dialog')
  const b = d && [...d.querySelectorAll('button')].find(x => x.textContent.includes('添加条件'))
  b && b.click()
  return !!b
})()`)
await sleep(700)
// 条件里第一个下拉就是「本表 / 关联表」
await ev(`(() => {
  const d = document.querySelector('.el-dialog')
  const box = d && d.querySelector('.cond-box')
  box?.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const condOpts = await ev(`[...document.querySelectorAll('.el-select-dropdown__item')].map(o => o.innerText.trim())`)
log('条件可切换为本表/关联表', condOpts.includes('本表') && condOpts.includes('关联表'), condOpts.slice(0, 4).join(' / '))
await ev(`document.body.click()`)
await sleep(400)

await ev(`(() => {
  const d = document.querySelector('.el-dialog')
  const b = d && [...d.querySelectorAll('button')].find(x => x.textContent.includes('添加动作'))
  b && b.click()
  return !!b
})()`)
await sleep(700)
await ev(`(() => {
  const d = document.querySelector('.el-dialog')
  const sels = [...d.querySelectorAll('.el-select__wrapper')]
  sels[sels.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const actionOpts = await ev(`[...document.querySelectorAll('.el-select-dropdown__item')].map(o => o.innerText.trim())`)
log(
  '动作可选更新关联表字段',
  actionOpts.includes('更新关联表字段'),
  actionOpts.slice(0, 8).join(' / ')
)
await shot('v8-flow-cross')
await ev(`[...document.querySelectorAll('.el-dialog button')].find(b => b.textContent.trim() === '取消')?.click()`)
await sleep(500)

// 联动规则：则 → 目标字段
await send('Page.navigate', { url: BASE + '/modeling?c=customer' })
await sleep(2200)
await ev(`(() => {
  const rows = [...document.querySelectorAll('.el-table__body tr')]
  const row = rows.find(r => r.innerText.includes('联系电话'))
  const btn = row && [...row.querySelectorAll('button')].find(b => b.textContent.trim() === '编辑')
  btn && btn.click()
  return !!btn
})()`)
await sleep(1000)
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  const b = d && [...d.querySelectorAll('button')].find(x => x.textContent.includes('添加规则'))
  b && b.click()
  return !!b
})()`)
await sleep(1000)
const alive = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('编辑字段'))
  return d ? { rules: d.querySelectorAll('.rb-rule').length, text: d.innerText.slice(0, 80) } : null
})()`)
log('点击添加规则不卡死', !!alive && alive.rules >= 1, JSON.stringify(alive))
await shot('v8-rule-actions')

ws.close()
child.kill()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
