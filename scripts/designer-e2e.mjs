import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9336
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const child = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-edge4')}`, 'about:blank'], { stdio: 'ignore' })
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break } catch {}
  await sleep(300)
}
const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/designer/1')}`, { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

let msgId = 0
const pending = new Map()
const errors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) { const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result) } }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description)
})
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id, method, params })) })
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
await send('Page.enable'); await send('Runtime.enable')

const results = []
const log = (n, ok, extra = '') => { results.push({ n, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} · ${n}${extra ? ' — ' + extra : ''}`) }
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join('shots', `${name}.png`), Buffer.from(data, 'base64'))
}
const clickText = (text, scope = 'button') =>
  evalJs(`(() => { const el=[...document.querySelectorAll('${scope}')].find(e=>e.textContent.trim()===${JSON.stringify(text)} && !e.closest('.hidden-columns') && e.offsetParent); if(!el) return false; el.click(); return true })()`)
const countBlocks = () => evalJs(`document.querySelectorAll('.canvas-block').length`)
const goto = async () => { await send('Page.navigate', { url: BASE + '/designer/1' }); await sleep(2400) }

await sleep(2400)
log('设计器初始区块数', (await countBlocks()) === 1, String(await countBlocks()))

/* 1. 添加说明区块 */
await evalJs(`(() => { const el=[...document.querySelectorAll('.palette-item')].find(e=>e.textContent.includes('说明区块')); el.click(); return true })()`)
await sleep(1600)
log('添加说明区块', (await countBlocks()) === 2, `当前 ${await countBlocks()} 个区块`)

/* 2. 持久化校验 */
await goto()
log('刷新后区块仍在（元数据持久化）', (await countBlocks()) === 2)

/* 3. 改列配置：取消“联系电话” */
await evalJs(`(() => { document.querySelector('.canvas-block .canvas-block-bar').click(); return true })()`)
await sleep(600)
await evalJs(`(() => {
  const row = [...document.querySelectorAll('.col-pick')].find((r) => r.innerText.includes('联系电话'))
  const box = row?.querySelector('.el-checkbox')
  box?.click()
  return !!box
})()`)
await sleep(1400)
const colSaved = await evalJs(`fetch('/api/pages/1').then(r=>r.json()).then(d=>d.blocks[0].config.columns.includes('phone'))`)
log('取消列配置已保存', colSaved === false, `phone in columns = ${colSaved}`)

/* 4. 添加操作按钮（脚本类型） */
const beforeActions = await evalJs(`fetch('/api/pages/1').then(r=>r.json()).then(d=>d.blocks[0].config.actions.length)`)
await clickText('添加')
await sleep(800)
const dlgOpen = await evalJs(`document.querySelector('.el-dialog__title')?.textContent || ''`)
log('打开操作配置弹窗', /操作/.test(dlgOpen), dlgOpen)
await evalJs(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(i => i.querySelector('.el-form-item__label')?.textContent.includes('按钮文字'))
  const el = item.querySelector('input')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el, 'E2E 同步脚本')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  return true
})()`)
await sleep(300)
await clickText('确定', '.el-dialog button')
await sleep(1200)
const afterActions = await evalJs(`fetch('/api/pages/1').then(r=>r.json()).then(d=>d.blocks[0].config.actions.length)`)
log('新增操作按钮已保存', afterActions === beforeActions + 1, `${beforeActions} → ${afterActions}`)
await shot('designer-new-action')

/* 5. 清理：删除新增按钮与说明区块 */
await evalJs(`(() => {
  const rows = [...document.querySelectorAll('.action-row')]
  const row = rows.find(r => r.innerText.includes('E2E 同步脚本'))
  row?.querySelectorAll('button')[1]?.click()
  return true
})()`)
await sleep(1200)
const cleanedActions = await evalJs(`fetch('/api/pages/1').then(r=>r.json()).then(d=>d.blocks[0].config.actions.length)`)
log('删除操作按钮', cleanedActions === beforeActions, `当前 ${cleanedActions}`)

/* 恢复列配置 */
await evalJs(`(() => {
  const row = [...document.querySelectorAll('.col-pick')].find((r) => r.innerText.includes('联系电话'))
  row?.querySelector('.el-checkbox')?.click()
  return true
})()`)
await sleep(1200)

/* 删除说明区块 */
await evalJs(`(() => {
  const rows=[...document.querySelectorAll('.block-row')]
  const r=rows[1]; if(!r) return false
  r.querySelectorAll('button')[2]?.click(); return true
})()`)
await sleep(600)
await clickText('确定', '.el-message-box button')
await sleep(1400)
const finalBlocks = await countBlocks()
log('删除区块', finalBlocks === 1, `当前 ${finalBlocks}`)

const pageState = await evalJs(`fetch('/api/pages/1').then(r=>r.json()).then(d=>({blocks:d.blocks.length, cols:d.blocks[0].config.columns.length, actions:d.blocks[0].config.actions.length}))`)
log('恢复演示初始状态', pageState.blocks === 1 && pageState.cols === 8 && pageState.actions === 7, JSON.stringify(pageState))
log('设计器无 JS 异常', errors.length === 0, errors.slice(0, 2).join(' | ') || '无')

await shot('designer-restored')
console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.n).join('、'))
ws.close(); child.kill(); process.exit(failed.length ? 1 : 0)
