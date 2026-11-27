import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const PORT = 9335
const BASE = 'http://localhost:3001'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const STAMP = Date.now().toString().slice(-5)

const child = spawn(
  EDGE,
  ['--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(process.cwd(), '.tmp-edge3')}`, 'about:blank'],
  { stdio: 'ignore' }
)

for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) break
  } catch {}
  await sleep(300)
}

const target = await (
  await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(BASE + '/app/1')}`, { method: 'PUT' })
).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

let msgId = 0
const pending = new Map()
const consoleErrors = []
const httpErrors = []
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id) {
    const p = pending.get(m.id)
    if (p) {
      pending.delete(m.id)
      m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result)
    }
    return
  }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text)
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map((a) => a.description || a.value).join(' '))
  }
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    httpErrors.push(`${m.params.response.status} ${m.params.response.url.replace(BASE, '')}`)
  }
})
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const id = ++msgId
    pending.set(id, { resolve: res, reject: rej })
    ws.send(JSON.stringify({ id, method, params }))
  })
const evalJs = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}

await send('Page.enable')
await send('Runtime.enable')
await send('Network.enable')

const results = []
const log = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} · ${name}${extra ? ' — ' + extra : ''}`)
}
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join('shots', `${name}.png`), Buffer.from(data, 'base64'))
}
const goto = async (url) => {
  await send('Page.navigate', { url })
  await sleep(2300)
}
const clickVisible = (text, scope = 'button') =>
  evalJs(`(() => {
    const el = [...document.querySelectorAll('${scope}')].find(
      (e) => e.textContent.trim() === ${JSON.stringify(text)} && !e.closest('.hidden-columns') && e.offsetParent
    )
    if (!el) return false
    el.click()
    return true
  })()`)
const setInput = (labelText, value) =>
  evalJs(`(() => {
    const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(
      (i) => i.querySelector('.el-form-item__label')?.textContent.includes(${JSON.stringify(labelText)})
    )
    if (!item) return false
    const el = item.querySelector('input')
    if (!el) return false
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(value)})
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)

/* 1. 运行时列表 */
consoleErrors.length = 0
httpErrors.length = 0
await goto(BASE + '/app/1')
const rowCount = await evalJs(`document.querySelectorAll('.el-table__body tr').length`)
log('运行时列表渲染', rowCount > 0, `${rowCount} 行`)
const firstRow = await evalJs(`document.querySelector('.el-table__body tbody tr')?.innerText.replace(/\\s+/g, ' ')`)
log('金额/标签格式化', /¥/.test(firstRow || ''), (firstRow || '').slice(0, 50))

/* 2. 新建 */
log('打开新建弹窗', await clickVisible('新建'))
await sleep(800)
const autoFilled = await evalJs(`(() => {
  const items = [...document.querySelectorAll('.el-dialog .el-form-item')]
  const lvl = items.find((i) => i.querySelector('.el-form-item__label')?.textContent.includes('客户等级'))
  return (lvl?.innerText || '').includes('B 类普通')
})()`)
log('新建表单预填默认值', autoFilled)
const NEW_NAME = `E2E 客户 ${STAMP}`
await setInput('客户名称', NEW_NAME)
await setInput('联系电话', '13900001111')
await sleep(200)
log('提交新建', await clickVisible('创建', '.el-dialog button'))
await sleep(1600)
const created = await evalJs(`document.body.innerText.includes(${JSON.stringify(NEW_NAME)})`)
log('创建记录成功', created)
await shot('runtime-after-create')

/* 3. 搜索 */
await evalJs(`(() => {
  const el = document.querySelector('.card-head input')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(NEW_NAME)})
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return true
})()`)
await sleep(1200)
const searched = await evalJs(`document.querySelectorAll('.el-table__body tr').length`)
log('关键字搜索', searched === 1, `${searched} 行`)
await evalJs(`(() => {
  const el = document.querySelector('.card-head input')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '')
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  return true
})()`)
await sleep(1200)

/* 4. 编辑回填 */
await clickVisible('编辑', '.el-table__body button')
await sleep(900)
const editName = await evalJs(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(
    (i) => i.querySelector('.el-form-item__label')?.textContent.includes('客户名称')
  )
  return item?.querySelector('input')?.value || ''
})()`)
log('编辑表单回填', !!editName, editName)

/* 5. 联动规则 */
const phoneRequiredB = await evalJs(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(
    (i) => i.querySelector('.el-form-item__label')?.textContent.includes('联系电话')
  )
  return item?.classList.contains('is-required')
})()`)
log('联动：B 类不要求电话', phoneRequiredB === false)
await evalJs(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(
    (i) => i.querySelector('.el-form-item__label')?.textContent.includes('客户等级')
  )
  item?.querySelector('.el-select__wrapper')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  return true
})()`)
await sleep(600)
await evalJs(`(() => {
  const opt = [...document.querySelectorAll('.el-select-dropdown__item')].find((o) => o.textContent.includes('A 类重点'))
  if (!opt) return false
  opt.click()
  return true
})()`)
await sleep(600)
const phoneRequiredA = await evalJs(`(() => {
  const item = [...document.querySelectorAll('.el-dialog .el-form-item')].find(
    (i) => i.querySelector('.el-form-item__label')?.textContent.includes('联系电话')
  )
  return item?.classList.contains('is-required')
})()`)
log('联动：A 类要求电话', phoneRequiredA === true)
await shot('runtime-dialog-rules')
log('关闭弹窗', await clickVisible('取消', '.el-dialog button'))
await sleep(600)

/* 6. 自定义脚本（先勾选记录） */
await evalJs(`(() => {
  const box = document.querySelector('.el-table__body .el-checkbox')
  if (!box) return false
  box.click()
  return true
})()`)
await sleep(400)
await clickVisible('升为 A 类')
await sleep(1400)
const scriptMsg = await evalJs(`[...document.querySelectorAll('.el-message')].map((e) => e.innerText).join(' | ')`)
log('自定义脚本操作', /已将/.test(scriptMsg || ''), scriptMsg)

/* 7. 导出接口 */
const exportStatus = await evalJs(`fetch('/api/data/customer/export').then(r => r.status)`)
log('CSV 导出接口', exportStatus === 200, `HTTP ${exportStatus}`)

/* 8. 各页面加载无报错 */
for (const [name, url] of [
  ['设计器', '/designer/1'],
  ['数据建模', '/modeling'],
  ['工作台', '/']
]) {
  consoleErrors.length = 0
  httpErrors.length = 0
  await goto(BASE + url)
  const ok = await evalJs(`document.querySelector('.content')?.innerText.length > 40`)
  const errs = [...consoleErrors, ...httpErrors].filter((e) => !/favicon|ResizeObserver/.test(e))
  log(`${name}加载`, ok && errs.length === 0, errs.slice(0, 3).join(' | ') || '无报错')
}

await goto(BASE + '/designer/1')
await shot('designer-final')
await goto(BASE + '/modeling')
await shot('modeling-final')

console.log('\n=== 汇总 ===')
const failed = results.filter((r) => !r.ok)
console.log(`通过 ${results.length - failed.length}/${results.length}`)
if (failed.length) console.log('失败项：' + failed.map((f) => f.name).join('、'))

ws.close()
child.kill()
process.exit(failed.length ? 1 : 0)
