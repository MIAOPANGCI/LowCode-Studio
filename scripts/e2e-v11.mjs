/** 验证导出模板「版式（打印）」编辑器：字段自动填充、插入字段、预览、保存 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const BASE = 'http://127.0.0.1:3001'
const PORT = 9561
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}

const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, '--user-data-dir=./.tmp-e2e11', 'about:blank'
], { stdio: 'ignore' })
for (let i = 0; i < 80; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {}
  await sleep(300)
}
const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/login')}`, { method: 'PUT' })).json()
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m.result); pending.delete(m.id) }
})
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++seq; pending.set(i, { resolve: res }); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value
const shot = async (n) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync('shots/' + n + '.png', Buffer.from(data, 'base64'))
}
const visibleOptions = () => ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => {
    const cs = getComputedStyle(p); return cs.display !== 'none' && p.getBoundingClientRect().width > 0
  })
  const box = pops[pops.length - 1]
  return box ? [...box.querySelectorAll('.el-select-dropdown__item')].map(o => o.innerText.trim()) : []
})()`)

await send('Page.enable'); await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1680, height: 1050, deviceScaleFactor: 1, mobile: false })
await sleep(1200)
await ev(`localStorage.setItem('lowcode.auth', JSON.stringify(${JSON.stringify({ token: admin.token, user: admin.user })}))`)
await send('Page.navigate', { url: BASE + '/settings' }); await sleep(2600)
await ev(`(() => { const t = [...document.querySelectorAll('.el-tabs__item')].find(x => x.innerText.includes('导出模板')); t && t.click(); return !!t })()`)
await sleep(900)
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('新建模板')); b && b.click(); return !!b })()`)
await sleep(1000)

// 数据表选择：销售合同
await ev(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.innerText.includes('数据表'))
  item?.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return !!item
})()`)
await sleep(600)
await ev(`(() => {
  const pops = [...document.querySelectorAll('.el-select__popper, .el-popper')].filter(p => getComputedStyle(p).display !== 'none' && p.getBoundingClientRect().width > 0)
  const box = pops[pops.length - 1]
  const o = box && [...box.querySelectorAll('.el-select-dropdown__item')].find(x => x.innerText.includes('销售合同'))
  o && o.click(); return !!o
})()`)
await sleep(1200)

// 切到版式模式
await ev(`(() => {
  const b = [...document.querySelectorAll('.el-radio-button')].find(x => x.innerText.includes('版式'))
  b && b.click(); return !!b
})()`)
await sleep(900)
const editorVisible = await ev(`!!document.querySelector('.grid-editor') && !!document.querySelector('.grid-side')`)
log('切换到版式模式出现编辑器', editorVisible)

// 自动填充
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.trim() === '按字段自动填充'); b && b.click(); return !!b })()`)
await sleep(900)
const rows = await ev(`(() => {
  const els = [...document.querySelectorAll('.grid-row')]
  return {
    count: els.length,
    types: els.map(e => e.querySelector('.el-select')?.innerText.trim()),
    firstData: (() => {
      const row = els.find(e => e.querySelector('.el-select')?.innerText.includes('数据行'))
      return row ? [...row.querySelectorAll('input')].map(i => i.value).join(' | ') : ''
    })()
  }
})()`)
log('自动填充生成表头与数据行', rows.types.includes('表头行') && rows.types.includes('数据行'), JSON.stringify(rows.types))
log('数据行已带字段占位', /\{\{/.test(rows.firstData || ''), (rows.firstData || '').slice(0, 70))

// 点击右侧关联字段插入
await ev(`(() => {
  const heads = [...document.querySelectorAll('.grid-side .el-collapse-item__header')]
  const rel = heads.find(h => h.innerText.includes('关联'))
  rel && rel.click(); return !!rel
})()`)
await sleep(700)
const chips = await ev(`[...document.querySelectorAll('.grid-side .field-chip')].map(c => c.innerText.replace(/\\s+/g, ' ').trim())`)
log('右侧字段列表含关联展开', chips.some((c) => c.includes('.')), `${chips.length} 个字段`)

await ev(`(() => {
  const chips = [...document.querySelectorAll('.grid-side .field-chip')]
  const target = chips.find(c => c.innerText.includes('customer_id.level')) || chips.find(c => c.innerText.includes('.'))
  target && target.click(); return !!target
})()`)
await sleep(500)

// 预览
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.includes('预览效果')); b && b.click(); return !!b })()`)
await sleep(2500)
const preview = await ev(`(() => {
  const f = document.querySelector('.preview-frame')
  if (!f) return { ok: false }
  const doc = f.contentDocument
  return { ok: true, text: doc ? doc.body.innerText.slice(0, 120) : '', hasTable: !!(doc && doc.querySelector('table')) }
})()`)
log('预览弹窗渲染出表格', preview.ok && preview.hasTable, (preview.text || '').replace(/\s+/g, ' ').slice(0, 60))
await shot('v13-template-preview')

await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.innerText.trim() === '关闭'); b && b.click(); return !!b })()`)
await sleep(600)

// 保存
await ev(`(() => {
  const inp = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.innerText.includes('模板名称'))
  const input = inp && inp.querySelector('input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, 'E2E 打印模板')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  return true
})()`)
await ev(`(() => { const b = [...document.querySelectorAll('.el-dialog__footer button')].find(x => x.innerText.trim() === '保存'); b && b.click(); return !!b })()`)
await sleep(1800)
const saved = await ev(`[...document.querySelectorAll('.el-table__body tr')].map(r => r.innerText.replace(/\\s+/g, ' ')).filter(t => t.includes('E2E 打印模板'))`)
log('模板保存后列表显示版式', saved.length > 0 && saved[0].includes('版式模板'), saved[0]?.slice(0, 80) || '未找到')

// 清理
if (saved.length) {
  const list = await (await fetch(BASE + '/api/templates', { headers: { Authorization: 'Bearer ' + admin.token } })).json()
  const hit = list.find((t) => t.name === 'E2E 打印模板')
  if (hit) await fetch(BASE + '/api/templates/' + hit.id, { method: 'DELETE', headers: { Authorization: 'Bearer ' + admin.token } })
}

ws.close(); child.kill()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
