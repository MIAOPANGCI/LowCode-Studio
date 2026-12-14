/** OnlyOffice 版式 + 附件入库/级联清理 回归 */
import ExcelJS from 'exceljs'

const BASE = 'http://127.0.0.1:3001'
const SECRET = process.env.OO_SECRET || 'dr8XqvsrWXfb5T5KRFChyqvfSs5vQThy'
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}

const login = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()
const H = { Authorization: 'Bearer ' + login.token, 'Content-Type': 'application/json' }
const j = async (path, opt = {}) => {
  const res = await fetch(BASE + path, { ...opt, headers: { ...H, ...(opt.headers || {}) } })
  const text = await res.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  return { ok: res.ok, status: res.status, data, res }
}

/* ------------------------------- 1. 配置 OnlyOffice ------------------------------- */
let r = await j('/api/onlyoffice', {
  method: 'PUT',
  body: JSON.stringify({ url: 'http://127.0.0.1', publicBase: BASE, secret: SECRET, enabled: true })
})
log('保存 OnlyOffice 配置', r.ok, JSON.stringify(r.data).slice(0, 90))

r = await j('/api/onlyoffice')
log('状态里能看到服务且可连', r.ok && r.data.reachable === true, r.data?.version?.slice(0, 60) || r.data?.error)

r = await j('/api/onlyoffice/test', { method: 'POST' })
log('连接 + 转换自检通过', r.ok && r.data.ok === true, String(r.data?.message || '').slice(0, 90))

/* ------------------------------ 2. 附件入库 / 级联删 ------------------------------ */
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
r = await j('/api/upload', { method: 'POST', body: JSON.stringify({ filename: '测试.png', data: png }) })
const up = r.data
log('上传后返回库内地址', r.ok && /^\/api\/file\/[a-f0-9]{24}$/.test(up?.url || ''), up?.url)

const fileRes = await fetch(BASE + up.url)
log('库内文件可访问且是图片', fileRes.ok && (fileRes.headers.get('content-type') || '').includes('image/png'), String(fileRes.status))

const body = { filename: '合同.pdf', data: 'data:application/pdf;base64,JVBERi0xLjQKJcOkw7zDtsOfCjIgMCBvYmoKPDwvTGVuZ3RoIDM+PnN0cmVhbQpYWFgKZW5kc3RyZWFtCmVuZG9iagp0cmFpbGVyCjw8L1Jvb3QgMSAwIFI+PgolJUVPRgo=' }
r = await j('/api/upload', { method: 'POST', body: JSON.stringify(body) })
const attach = r.data
log('上传附件成功', r.ok && !!attach?.url, attach?.url)

/* 建一张临时表，塞一条带图片+附件的数据，再删记录看文件是否清掉 */
const col = 'qa_files_' + Date.now().toString(36)
r = await j('/api/collections', {
  method: 'POST',
  body: JSON.stringify({
    name: col,
    title: '附件清理测试',
    fields: [
      { name: 'title', title: '标题', type: 'string' },
      { name: 'pic', title: '图片', type: 'image' },
      { name: 'docs', title: '附件', type: 'file' }
    ]
  })
})
log('建测试表', r.ok, col)

r = await j(`/api/data/${col}`, {
  method: 'POST',
  body: JSON.stringify({ title: '待删记录', pic: [up.url], docs: [{ name: '合同.pdf', url: attach.url, size: 100 }] })
})
const recId = r.data?.id
log('写入带附件的记录', r.ok && !!recId, `id=${recId}`)

r = await j(`/api/data/${col}/${recId}`, { method: 'DELETE' })
log('删除记录', r.ok)

const gone1 = await fetch(BASE + up.url)
const gone2 = await fetch(BASE + attach.url)
log('记录删除后图片文件也没了', gone1.status === 404, String(gone1.status))
log('记录删除后附件文件也没了', gone2.status === 404, String(gone2.status))

/* 从字段里移除图片也要清 */
r = await j('/api/upload', { method: 'POST', body: JSON.stringify({ filename: 'x.png', data: png }) })
const img2 = r.data
r = await j(`/api/data/${col}`, { method: 'POST', body: JSON.stringify({ title: '换图测试', pic: [img2.url] }) })
const rec2 = r.data?.id
await j(`/api/data/${col}/${rec2}`, { method: 'PUT', body: JSON.stringify({ pic: [] }) })
const gone3 = await fetch(BASE + img2.url)
log('从字段移除图片后文件被清', gone3.status === 404, String(gone3.status))
await j(`/api/data/${col}/${rec2}`, { method: 'DELETE' })

/* 孤儿清理 */
r = await j('/api/upload', { method: 'POST', body: JSON.stringify({ filename: 'orphan.png', data: png }) })
const orphan = r.data
r = await j('/api/files/purge', { method: 'POST' })
const gone4 = await fetch(BASE + orphan.url)
log('孤儿文件清理生效', r.ok && gone4.status === 404, String(r.data?.message || ''))

r = await j('/api/files/stats')
log('文件占用统计可用', r.ok && typeof r.data.count === 'number', JSON.stringify(r.data))

r = await j(`/api/collections/${col}`, { method: 'DELETE' })
log('删测试表', r.ok)

/* ---------------------------- 3. 模板 → xlsx / pdf ---------------------------- */
const tplCfg = {
  layout: 'grid',
  title: 'OnlyOffice 测试',
  onePerSheet: false,
  grid: {
    cols: 4,
    widths: [2, 3, 2, 2],
    rows: [
      { type: 'title', cells: [{ text: '功 能 演 示 单' }] },
      { type: 'header', cells: [{ text: '标题' }, { text: '数量' }, { text: '金额' }, { text: '负责人' }] },
      { type: 'data', cells: [{ text: '{{title}}' }, { text: '{{qty}}' }, { text: '{{price}}' }, { text: '{{owner}}' }] },
      { type: 'footer', cells: [{ text: '导出时间 {{today}}' }] }
    ]
  }
}
r = await j('/api/templates', { method: 'POST', body: JSON.stringify({ name: 'QA OnlyOffice 模板', collection_name: 'showcase', config: tplCfg }) })
const tplId = r.data?.id
log('新建模板', r.ok && !!tplId, `id=${tplId}`)

r = await j(`/api/templates/${tplId}/convert-to-excel`, { method: 'POST' })
log('格子版式转成 Excel', r.ok && !!r.data.rev, `rev=${r.data?.rev}`)

const fileRes2 = await fetch(`${BASE}/api/templates/${tplId}/file?token=${login.token}`)
const tplBuf = Buffer.from(await fileRes2.arrayBuffer())
log('模板 Excel 可下载', fileRes2.ok && tplBuf.slice(0, 2).toString() === 'PK', `${tplBuf.length}B`)

const wb0 = new ExcelJS.Workbook()
await wb0.xlsx.load(tplBuf)
const t0 = wb0.worksheets[0]
const flat0 = []
t0.eachRow((row) => row.eachCell((c) => flat0.push(String(c.text ?? ''))))
log('Excel 里有占位符', flat0.some((t) => t.includes('{{title}}')), flat0.filter((t) => t.includes('{{')).join(' / ').slice(0, 80))
log('Excel 里有合并的大标题', (t0.model.merges || []).length >= 1, JSON.stringify(t0.model.merges || []))

/* 设计器配置 */
r = await j(`/api/templates/${tplId}/design`)
const design = r.data
log('拿到设计器配置', r.ok && !!design?.config?.document?.key && !!design?.config?.token, design?.key)
log('设计器脚本地址正确', /\/web-apps\/apps\/api\/documents\/api\.js$/.test(design?.apiJs || ''))
const apiRes = await fetch(design.apiJs, { signal: AbortSignal.timeout(8000) })
log('api.js 可访问', apiRes.ok, String(apiRes.status))
const docRes = await fetch(design.config.document.url)
log('文档地址带签名可下载', docRes.ok, String(docRes.status))
const badDoc = await fetch(design.config.document.url.replace(/sig=[^&]+/, 'sig=bad'))
log('文档地址签名错被拒', badDoc.status === 403, String(badDoc.status))
const cb = await fetch(`${BASE}${new URL(design.config.editorConfig.callbackUrl).pathname}?tpl=${tplId}&rev=0&sig=bad`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 2 })
})
log('回调签名错被拒', cb.status === 403, String(cb.status))

/* 导出 xlsx + 填数据 */
const rowsAll = await j('/api/data/showcase?pageSize=3')
const sample = rowsAll.data?.rows?.[0] || {}
r = await fetch(`${BASE}/api/data/showcase/export?format=xlsx&templateId=${tplId}&token=${login.token}`)
const filledBuf = Buffer.from(await r.arrayBuffer())
const wb1 = new ExcelJS.Workbook()
await wb1.xlsx.load(filledBuf)
const s1 = wb1.worksheets[0]
const flat1 = []
s1.eachRow((row) => row.eachCell((c) => flat1.push(String(c.text ?? ''))))
log('导出 Excel 成功', r.ok && filledBuf.slice(0, 2).toString() === 'PK', `${filledBuf.length}B`)
log('导出里字段被替换', sample.title ? flat1.some((t) => t && t === String(sample.title)) : true, `sample.title=${sample.title}`)
log('导出里没有残留占位符', !flat1.some((t) => t.includes('{{title}}') || t.includes('{{today}}')))
const dataRows1 = s1.rowCount
log('多条记录按行展开', dataRows1 >= 4, `rowCount=${dataRows1}`)

/* 每条记录一页 */
await j(`/api/templates/${tplId}`, {
  method: 'PUT',
  body: JSON.stringify({ name: 'QA OnlyOffice 模板', collection_name: 'showcase', config: { ...tplCfg, layout: 'onlyoffice', onePerSheet: true } })
})
r = await fetch(`${BASE}/api/data/showcase/export?format=xlsx&templateId=${tplId}&limit=3&token=${login.token}`)
const sheetBuf = Buffer.from(await r.arrayBuffer())
const wb2 = new ExcelJS.Workbook()
await wb2.xlsx.load(sheetBuf)
/* 文档服务器转 PDF 只认第一张工作表，所以改成「单表纵向堆叠 + 按页数缩放」 */
log('每条记录一页：单个工作表纵向堆叠', wb2.worksheets.length === 1, `sheets=${wb2.worksheets.length}`)
const sp2 = wb2.worksheets[0]
const areaTxt = String(sp2.pageSetup.printArea || '')
const areaLast = Number((areaTxt.match(/(\d+)\s*$/) || [])[1] || 0)
log('打印区域按 3 条记录铺开', areaLast >= 3 && areaLast % 3 === 0, `area=${areaTxt}`)
log('页高按记录数（沿用模板的「调整为一页」）', Number(sp2.pageSetup.fitToHeight) === 3, `fitToHeight=${sp2.pageSetup.fitToHeight}`)

/* PDF */
r = await fetch(`${BASE}/api/data/showcase/export?format=pdf&templateId=${tplId}&limit=3&token=${login.token}`)
const pdfBuf = Buffer.from(await r.arrayBuffer())
log('导出 PDF 成功', r.ok && pdfBuf.slice(0, 4).toString() === '%PDF', `${(pdfBuf.length / 1024).toFixed(0)}KB`)


r = await fetch(`${BASE}/api/templates/${tplId}/preview?limit=2&token=${login.token}`)
const prevBuf = Buffer.from(await r.arrayBuffer())
log('模板预览返回 PDF', r.ok && prevBuf.slice(0, 4).toString() === '%PDF', `${(prevBuf.length / 1024).toFixed(0)}KB`)

await j(`/api/templates/${tplId}`, { method: 'DELETE' })
log('删除模板', true)

/* --------------------------- 4. 模板里插图 --------------------------- */
const pngReal = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAK0lEQVR42u3OMQEAAAgDoJnc6BpjDyQgdWXmzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMz/AwAA//8DAJmYAAF7c0kKAAAAAElFTkSuQmCC'
r = await j('/api/upload', { method: 'POST', body: JSON.stringify({ filename: 'photo.png', data: pngReal }) })
const photo = r.data
const col2 = 'qa_img_' + Date.now().toString(36)
r = await j('/api/collections', {
  method: 'POST',
  body: JSON.stringify({
    name: col2,
    title: '插图测试',
    fields: [
      { name: 'title', title: '标题', type: 'string' },
      { name: 'pic', title: '照片', type: 'image' }
    ]
  })
})
r = await j(`/api/data/${col2}`, { method: 'POST', body: JSON.stringify({ title: '带照片的单据', pic: [photo.url] }) })
log('建带照片的记录', r.ok, `id=${r.data?.id}`)

r = await j('/api/templates', {
  method: 'POST',
  body: JSON.stringify({
    name: 'QA 插图模板',
    collection_name: col2,
    config: {
      layout: 'grid',
      grid: {
        cols: 2,
        rows: [
          { type: 'header', cells: [{ text: '标题' }, { text: '照片' }] },
          { type: 'data', cells: [{ text: '{{title}}' }, { text: '{{pic}}' }] }
        ]
      }
    }
  })
})
const imgTpl = r.data.id
await j(`/api/templates/${imgTpl}/convert-to-excel`, { method: 'POST' })
const imgExp = await fetch(`${BASE}/api/data/${col2}/export?format=xlsx&templateId=${imgTpl}&token=${login.token}`)
const imgBuf = Buffer.from(await imgExp.arrayBuffer())
const wbImg = new ExcelJS.Workbook()
await wbImg.xlsx.load(imgBuf)
const media = wbImg.model.media?.length || 0
log('导出里图片被嵌进单元格', imgExp.ok && media > 0, `media=${media}`)
const cellVals = []
wbImg.worksheets[0].eachRow((row) => row.eachCell((c) => cellVals.push(String(c.text ?? ''))))
log('图片格不显示一串地址', !cellVals.some((t) => t.includes('/api/file/')), cellVals.join(' | ').slice(0, 60))

/* 一个图片字段放多张：应全部嵌进同一个格子（每行最多 4 张，自动换行） */
const col3 = 'qa_multi_' + Date.now().toString(36)
await j('/api/collections', {
  method: 'POST',
  body: JSON.stringify({
    name: col3,
    title: '多图测试',
    fields: [
      { name: 'title', title: '标题', type: 'string' },
      { name: 'pic', title: '照片', type: 'image' }
    ]
  })
})
const multiUrls = []
for (let i = 0; i < 6; i += 1) {
  const up = await j('/api/upload', {
    method: 'POST',
    body: JSON.stringify({ filename: `p${i}.png`, data: pngReal })
  })
  multiUrls.push(up.data.url)
}
await j(`/api/data/${col3}`, { method: 'POST', body: JSON.stringify({ title: '六张图', pic: multiUrls }) })
r = await j('/api/templates', {
  method: 'POST',
  body: JSON.stringify({
    name: 'QA 多图模板',
    collection_name: col3,
    config: {
      layout: 'grid',
      grid: {
        cols: 1,
        rows: [
          { type: 'header', cells: [{ text: '照片' }] },
          { type: 'data', height: 280, cells: [{ text: '{{pic}}' }] }
        ]
      }
    }
  })
})
const multiTpl = r.data.id
await j(`/api/templates/${multiTpl}/convert-to-excel`, { method: 'POST' })
const multiExp = await fetch(`${BASE}/api/data/${col3}/export?format=xlsx&templateId=${multiTpl}&token=${login.token}`)
const multiWb = new ExcelJS.Workbook()
await multiWb.xlsx.load(Buffer.from(await multiExp.arrayBuffer()))
const multiMedia = multiWb.model.media?.length || 0
log('一个字段多张图全部嵌入（6 张 → 6 个图）', multiExp.ok && multiMedia === 6, `media=${multiMedia}`)
const placed = (multiWb.worksheets[0]._media || []).map((m) => m.imageId)
log('多图各自独立放置', new Set(placed).size === 6, `ids=${placed.join(',')}`)
/* 排布跟着字段的「最多几张」走：字段 4 张 → 2 列×3 行；9 张 → 3 列×2 行 */
/* 所有图都锚在同一行里，网格行数用「纵向偏移」的取值个数来数 */
const rowsOf = (wb2) => new Set((wb2.worksheets[0]._media || []).map((m) => m.range.tl.nativeRowOff)).size
log('默认 9 张：6 张图自动分行排布', rowsOf(multiWb) >= 2, `rows=${rowsOf(multiWb)}`)
const fieldNow = (await j(`/api/collections/${col3}/fields`)).data.find((f) => f.name === 'pic')
await j(`/api/collections/${col3}/fields/pic`, { method: 'PUT', body: JSON.stringify({ ...fieldNow, config: { ...(fieldNow.config || {}), maxCount: 4 } }) })
const exp4 = await fetch(`${BASE}/api/data/${col3}/export?format=xlsx&templateId=${multiTpl}&token=${login.token}`)
const wb4 = new ExcelJS.Workbook()
await wb4.xlsx.load(Buffer.from(await exp4.arrayBuffer()))
log('字段改成 4 张：6 张图仍然分行排布', rowsOf(wb4) >= 2, `rows=${rowsOf(wb4)}`)
log('字段配置能存住（maxCount=4）', ((await j(`/api/collections/${col3}/fields`)).data.find((f) => f.name === 'pic').config || {}).maxCount === 4)
await j(`/api/templates/${multiTpl}`, { method: 'DELETE' })
await j(`/api/collections/${col3}`, { method: 'DELETE' })

await j(`/api/templates/${imgTpl}`, { method: 'DELETE' })
await j(`/api/collections/${col2}`, { method: 'DELETE' })
const gone5 = await fetch(BASE + photo.url)
log('删表时照片一起清掉', gone5.status === 404, String(gone5.status))

const failed = results.filter((x) => !x.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) console.log('失败：' + failed.map((f) => f.n).join(' / '))
process.exit(failed.length ? 1 : 0)
