/**
 * v0.2.6 回归：自动化「关联表」关联字段可选、字段类型扩充
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9521
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

// 接口层：流程字段带关联目标
const ff = await (await fetch(BASE + '/api/flows/fields/contract', {
  headers: { Authorization: 'Bearer ' + admin.token }
})).json()
const rel = ff.find((f) => f.type === 'relation')
log('流程字段接口返回 relation_target', !!rel?.relation_target, rel ? `${rel.name} → ${rel.relation_target}` : '无关联字段')

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-e2e9', 'about:blank'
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
const visibleOptions = async () => ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => {
    const cs = getComputedStyle(p)
    return cs.display !== 'none' && cs.visibility !== 'hidden' && p.getBoundingClientRect().width > 0
  })
  const box = pops[pops.length - 1]
  if (!box) return []
  return [...box.querySelectorAll('.el-select-dropdown__item')].map(o => o.innerText.trim())
})()`)

const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 1000, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)

/* ---------------- 1. 自动化：关联表条件可选关联字段 ---------------- */
await send('Page.navigate', { url: BASE + '/flows' })
await sleep(2500)
await ev(`(() => {
  const card = [...document.querySelectorAll('.flow-card')].find(c => c.innerText.includes('A 类客户'))
  const b = card && [...card.querySelectorAll('button')].find(x => x.textContent.trim() === '编辑')
  b && b.click(); return !!b
})()`)
await sleep(1200)

// 条件已是「关联表」状态，点开「经哪个关联字段」
await ev(`(() => {
  const box = document.querySelector('.el-dialog .cond-box')
  if (!box) return false
  const sels = [...box.querySelectorAll('.el-select__wrapper')]
  // 第 2 个下拉是「经哪个关联字段」
  sels[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const viaOptions = await visibleOptions()
const flat = (viaOptions || []).join(' / ')
log('关联表可选择关联字段', /→/.test(flat), flat.slice(0, 80))
await shot('v12-flow-via')

// 选中后条件字段应变成关联表的字段
await ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => {
    const cs = getComputedStyle(p)
    return cs.display !== 'none' && p.getBoundingClientRect().width > 0
  })
  const box = pops[pops.length - 1]
  const o = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('客户'))
  o && o.click(); return !!o
})()`)
await sleep(800)
await ev(`(() => {
  const box = document.querySelector('.el-dialog .cond-box')
  const sels = [...box.querySelectorAll('.el-select__wrapper')]
  sels[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(700)
const fieldItems = await visibleOptions()
log('选择后可挑关联表字段', fieldItems.includes('客户等级') || fieldItems.some((t) => t.includes('等级')), fieldItems.slice(0, 10).join(' / '))
await ev(`[...document.querySelectorAll('.el-dialog button')].find(b => b.textContent.trim() === '取消')?.click()`)
await sleep(500)

/* ---------------- 2. 字段类型扩充 ---------------- */
await send('Page.navigate', { url: BASE + '/modeling?c=customer' })
await sleep(2400)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('添加字段')); b && b.click(); return !!b })()`)
await sleep(1000)
const typeCards = await ev(`[...document.querySelectorAll('.el-drawer .type-card')].map(c => c.innerText.trim())`)
const need = ['富文本', '进度', '时长', '成员', '成员（多选）', '地理位置', '自动编号']
const missing = need.filter((n) => !typeCards.includes(n))
log('字段类型菜单包含新增类型', missing.length === 0, missing.length ? '缺少 ' + missing.join(',') : `${typeCards.length} 种：` + need.join(' / '))
await shot('v12-field-types')

// 选「自动编号」后出现前缀配置
await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.innerText.includes('添加字段'))
  const target = d && [...d.querySelectorAll('.type-card')].find(c => c.innerText.trim() === '自动编号')
  target && target.click()
  return !!target
})()`)
await sleep(800)
const prefix = await ev(`(() => {
  const d = [...document.querySelectorAll('.el-drawer')].find(x => x.offsetParent !== null)
  if (!d) return { ok: false }
  const labels = [...d.querySelectorAll('.el-form-item__label')].map(l => l.innerText.trim())
  return {
    ok: labels.includes('前缀') && labels.includes('序号位数') && labels.includes('日期格式'),
    preview: d.querySelector('.number-preview')?.innerText.replace(/\s+/g, ' '),
    formats: [...d.querySelectorAll('.el-select__selected-item, .el-select__placeholder')].map(x => x.innerText.trim())
  }
})()`)
log('自动编号可配前缀/位数/日期格式', prefix.ok === true, JSON.stringify(prefix).slice(0, 120))
await shot('v12-auto-number')

ws.close()
child.kill()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
