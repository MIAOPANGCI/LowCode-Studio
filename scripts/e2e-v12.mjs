/** v0.2.8 回归：版式模板的合并单元格、列宽比例、行高、图片渲染 */
const BASE = 'http://127.0.0.1:3001'
const results = []
const log = (n, ok, extra = '') => {
  results.push({ n, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${extra ? ' · ' + extra : ''}`)
}
const admin = await (await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()
const H = { Authorization: 'Bearer ' + admin.token }

const templates = await (await fetch(BASE + '/api/templates', { headers: H })).json()
const lesson = templates.find((t) => t.name.includes('经验教训'))
log('存在经验教训版式模板', !!lesson && lesson.config.layout === 'grid', lesson ? `id=${lesson.id}` : '未找到')

const data = await (await fetch(BASE + '/api/data/lesson?pageSize=5', { headers: H })).json()
const rec = data.rows?.[0]
log('经验教训有演示记录', !!rec, rec ? `${rec.project} / ${rec.promo_level || rec.promote_level}` : '无记录')

const prev = await (await fetch(`${BASE}/api/templates/${lesson.id}/preview?limit=1`, { headers: H })).json()
const html = prev.html || ''
log('渲染出合并的大标题', /colspan="5"[^>]*>经 验 教 训/.test(html), '标题跨 5 列')
log('渲染出 12 列列宽', (html.match(/<col style="width:/g) || []).length === 12)
log('渲染出三张图片', (html.match(/class="cell-img"/g) || []).length === 3)
log('图片地址可访问', /\/uploads\/seed\/lesson-before\.svg/.test(html))
log('自定义字号生效', /font-size: 11\.5px/.test(html), '11.5px')
log('标签单元格有底色', (html.match(/background:#eef2f7/g) || []).length >= 6)
log('关联字段与日期正确填充', html.includes('JCE3-BUS') && html.includes('2026-01-15'))

// 图片文件可访问
const imgRes = await fetch(BASE + '/uploads/seed/lesson-before.svg')
log('占位图片文件存在', imgRes.ok && (imgRes.headers.get('content-type') || '').includes('svg'), String(imgRes.status))

// 编辑器支持合并：保存一个 2 列 + 合并的模板再预览
const cfg = {
  layout: 'grid', title: '合并测试',
  grid: {
    cols: 4, fontSize: 12,
    rows: [
      { type: 'header', cells: [{ text: '合并', span: 2, align: 'center', bold: true }, { text: 'B' }, { text: 'C' }] },
      { type: 'data', cells: [{ text: '{{code}}' }, { text: '{{title}}' }, { text: '{{progress}}' }, { text: '{{owner}}' }] }
    ]
  }
}
const pv = await fetch(BASE + '/api/templates/preview', {
  method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
  body: JSON.stringify({ collection_name: 'showcase', config: cfg, limit: 1 })
})
const pvJson = await pv.json().catch(() => ({}))
const pvHtml = pvJson.html || ''
log('自定义合并渲染成功', pv.ok && /colspan="2"[^>]*>合并/.test(pvHtml), String(pv.status))

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
process.exit(failed.length ? 1 : 0)
