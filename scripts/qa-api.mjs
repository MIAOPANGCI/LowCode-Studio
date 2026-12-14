/**
 * 全量接口回归：字段类型 / 数据读写 / 校验 / 筛选 / 流程 / 页面 / 模板 / 权限 / 分享 / 备份 / 日志
 * 用法：node scripts/qa-api.mjs
 */
const BASE = 'http://127.0.0.1:3001'
const results = []
let token = ''

const log = (name, ok, extra = '') => {
  results.push({ name, ok, extra })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? '  · ' + extra : ''}`)
}

const req = async (method, path, body, opts = {}) => {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.anon ? {} : { Authorization: 'Bearer ' + (opts.token || token) }),
      ...(opts.headers || {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  return { status: res.status, data, text }
}

const check = async (name, fn) => {
  try {
    const r = await fn()
    if (r === true) return log(name, true)
    if (r && typeof r === 'object' && 'ok' in r) return log(name, !!r.ok, r.extra || '')
    log(name, false, String(r))
  } catch (e) {
    log(name, false, '异常：' + e.message)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* --------------------------------- 0 准备 --------------------------------- */
const login = await req('POST', '/api/auth/login', { username: 'admin', password: 'admin123' }, { anon: true })
token = login.data?.token
log('管理员登录', !!token, token ? '' : login.text.slice(0, 80))

const bad = await req('POST', '/api/auth/login', { username: 'admin', password: 'wrong' }, { anon: true })
log('错误密码被拒绝', bad.status === 401, String(bad.status))

// 清理历史残留
for (const c of (await req('GET', '/api/collections')).data || []) {
  if (String(c.name).startsWith('qa_')) await req('DELETE', '/api/collections/' + c.name)
}
for (const p of (await req('GET', '/api/pages')).data || []) {
  if (String(p.name).startsWith('qa_')) await req('DELETE', '/api/pages/' + p.id)
}
for (const f of (await req('GET', '/api/flows')).data || []) {
  if (String(f.name).startsWith('QA ')) await req('DELETE', '/api/flows/' + f.id)
}
for (const t of (await req('GET', '/api/templates')).data || []) {
  if (String(t.name).startsWith('QA')) await req('DELETE', '/api/templates/' + t.id)
}
for (const u of (await req('GET', '/api/users')).data || []) {
  if (String(u.username).startsWith('qa_')) await req('DELETE', '/api/users/' + u.id)
}
for (const r of (await req('GET', '/api/roles')).data || []) {
  if (String(r.key).startsWith('qa_')) await req('DELETE', '/api/roles/' + r.key)
}
for (const sh of (await req('GET', '/api/shares')).data || []) {
  await req('DELETE', '/api/shares/' + sh.id)
}
for (const ds of (await req('GET', '/api/datasources')).data || []) {
  if (String(ds.name).startsWith('qa_')) await req('DELETE', '/api/datasources/' + ds.name)
}

/* ------------------------------- 1 元信息 -------------------------------- */
const meta = await req('GET', '/api/meta')
log('meta 返回字段', !!(meta.data.collections && meta.data.pages && meta.data.roles && meta.data.me))
log('管理员菜单含操作日志', (meta.data.me?.menus || []).includes('logs'), (meta.data.me?.menus || []).join(','))

const stats = await req('GET', '/api/stats')
log('统计接口正常', stats.status === 200 && stats.data.collections > 0, JSON.stringify(stats.data))

/* --------------------------- 2 建表 + 32 种字段 --------------------------- */
const cr = await req('POST', '/api/collections', {
  name: 'qa_all',
  title: 'QA 全字段',
  description: '自动化测试用',
  fields: []
})
log('创建数据表', cr.status === 200 || cr.status === 201, JSON.stringify(cr.data).slice(0, 80))

const fields = [
  { name: 'code', title: '编号', type: 'auto_number', config: { prefix: 'QA' } },
  { name: 'title', title: '标题', type: 'string', required: true },
  { name: 'summary', title: '摘要', type: 'text' },
  { name: 'detail', title: '详情', type: 'richtext' },
  { name: 'qty', title: '数量', type: 'number' },
  { name: 'count', title: '件数', type: 'integer' },
  { name: 'price', title: '单价', type: 'money' },
  { name: 'discount', title: '折扣', type: 'percent' },
  { name: 'progress', title: '进度', type: 'progress' },
  { name: 'cost_time', title: '耗时', type: 'duration' },
  { name: 'urgent', title: '加急', type: 'boolean' },
  { name: 'due_date', title: '交付日期', type: 'date' },
  { name: 'remind_at', title: '提醒时间', type: 'datetime' },
  {
    name: 'category',
    title: '分类',
    type: 'select',
    options: [
      { label: '甲', value: 'a' },
      { label: '乙', value: 'b' }
    ]
  },
  {
    name: 'tags',
    title: '标签',
    type: 'multiselect',
    options: [
      { label: '加急', value: 'urgent' },
      { label: '质检', value: 'qc' }
    ]
  },
  { name: 'customer_id', title: '客户', type: 'relation', relation_target: 'customer' },
  { name: 'cover', title: '封面', type: 'image' },
  { name: 'attachments', title: '附件', type: 'file' },
  { name: 'color', title: '颜色', type: 'color' },
  { name: 'score', title: '评分', type: 'rating' },
  { name: 'phone', title: '电话', type: 'phone' },
  { name: 'email', title: '邮箱', type: 'email' },
  { name: 'website', title: '网址', type: 'url' },
  { name: 'extra', title: '扩展', type: 'json' },
  { name: 'owner', title: '负责人', type: 'user' },
  { name: 'members', title: '成员', type: 'users' },
  { name: 'place', title: '地点', type: 'location' },
  {
    name: 'customer_level',
    title: '客户等级',
    type: 'lookup',
    config: { source: 'customer', matchLocal: 'customer_id', matchTarget: 'id', sourceField: 'level' }
  },
  { name: 'created_at', title: '创建时间', type: 'created_at' },
  { name: 'updated_at', title: '更新时间', type: 'updated_at' },
  { name: 'created_by', title: '创建人', type: 'created_by' },
  { name: 'updated_by', title: '更新人', type: 'updated_by' }
]

for (const f of fields) {
  const r = await req('POST', '/api/collections/qa_all/fields', f)
  if (r.status !== 200) log('创建字段 ' + f.name, false, JSON.stringify(r.data).slice(0, 90))
}
const col = await req('GET', '/api/collections/qa_all')
const got = (col.data.fields || []).map((f) => f.type)
log('32 种字段全部建成', col.data.fields?.length === 32, `实际 ${col.data.fields?.length} 个：${[...new Set(got)].length} 种类型`)
log(
  '字段类型无重复丢失',
  ['auto_number', 'richtext', 'progress', 'duration', 'user', 'users', 'location'].every((t) => got.includes(t)),
  got.join(',')
)

/* ------------------------------ 3 数据写入 ------------------------------- */
const payload = {
  title: 'QA 记录一',
  summary: '摘要文本',
  detail: '<p>富文本 <b>加粗</b></p>',
  qty: 12.5,
  count: 12,
  price: 88.8,
  discount: 90,
  progress: 40,
  cost_time: 3661,
  urgent: true,
  due_date: '2026-12-31',
  remind_at: '2026-12-30 09:00:00',
  category: 'a',
  tags: ['urgent', 'qc'],
  customer_id: 1,
  cover: '/uploads/seed/lesson-before.svg',
  attachments: [{ name: 'a.pdf', url: '/uploads/a.pdf' }],
  color: '#ff0000',
  score: 4,
  phone: '13800138000',
  email: 'qa@example.com',
  website: 'https://example.com',
  extra: { k: 1 },
  owner: 'admin',
  members: ['admin', 'manager'],
  place: '苏州市工业园区'
}
const c1 = await req('POST', '/api/data/qa_all', payload)
log('新建记录', c1.status === 200 && c1.data.id > 0, JSON.stringify(c1.data).slice(0, 90))
const r1 = c1.data
log('自动编号生成', /^QA-\d{8}-\d{4}$/.test(r1.code || ''), r1.code)
log('自动取值带出客户等级', !!r1.customer_level, r1.customer_level)
log('富文本原样保存', String(r1.detail).includes('<b>加粗</b>'))
log('多选字段返回数组', Array.isArray(r1.tags) && r1.tags.length === 2, JSON.stringify(r1.tags))
log('成员多选返回数组', Array.isArray(r1.members), JSON.stringify(r1.members))
log('附件返回数组', Array.isArray(r1.attachments), JSON.stringify(r1.attachments))
log('进度为数字', typeof r1.progress === 'number' && r1.progress === 40, String(r1.progress))
log('时长为数字', typeof r1.cost_time === 'number', String(r1.cost_time))
log('创建人已写入', !!r1.created_by, r1.created_by)

// 第二条（用于分页/排序/筛选）
const c2 = await req('POST', '/api/data/qa_all', { title: 'QA 记录二', progress: 90, price: 5, category: 'b', urgent: false, tags: ['urgent'] })
log('第二条记录', c2.status === 200, String(c2.data.id))
const c3 = await req('POST', '/api/data/qa_all', { title: 'ZZZ 记录三', progress: 10, price: 100 })
log('第三条记录', c3.status === 200, String(c3.data.id))

/* ---------------------- 3.1 自动编号：位数 / 日期格式 --------------------- */
await req('DELETE', '/api/collections/qa_fmt')
await req('POST', '/api/collections', { name: 'qa_fmt', title: 'QA 编号格式' })
await req('POST', '/api/collections/qa_fmt/fields', { name: 'title', title: '标题', type: 'string' })
await req('POST', '/api/collections/qa_fmt/fields', {
  name: 'code_slash', title: '斜杠日期', type: 'auto_number', config: { prefix: 'S', digits: 4, dateFormat: 'YYYY/MM/DD' }
})
await req('POST', '/api/collections/qa_fmt/fields', {
  name: 'code_yymm', title: '两位年月', type: 'auto_number', config: { prefix: 'T', digits: 2, dateFormat: 'YYMM' }
})
await req('POST', '/api/collections/qa_fmt/fields', {
  name: 'code_none', title: '无日期', type: 'auto_number', config: { prefix: 'N', digits: 3, dateFormat: '' }
})
await req('POST', '/api/collections/qa_fmt/fields', {
  name: 'code_legacy', title: '旧配置', type: 'auto_number', config: { prefix: 'L', dateMode: 'yyyy' }
})
const fmtRec = (await req('POST', '/api/data/qa_fmt', { title: 'fmt' })).data
log('日期格式 YYYY/MM/DD', /^S-\d{4}\/\d{2}\/\d{2}-\d{4}$/.test(fmtRec.code_slash || ''), fmtRec.code_slash)
log('日期格式 YYMM + 2 位序号', /^T-\d{4}-\d{2}$/.test(fmtRec.code_yymm || ''), fmtRec.code_yymm)
log('不要日期（连续编号）', /^N-\d{3}$/.test(fmtRec.code_none || ''), fmtRec.code_none)
log('旧 dateMode 兼容', /^L-\d{4}-\d{4}$/.test(fmtRec.code_legacy || ''), fmtRec.code_legacy)
const fmtRec2 = (await req('POST', '/api/data/qa_fmt', { title: 'fmt2' })).data
log('序号递增', Number(String(fmtRec2.code_none).slice(-3)) === Number(String(fmtRec.code_none).slice(-3)) + 1, `${fmtRec.code_none} → ${fmtRec2.code_none}`)
await req('DELETE', '/api/collections/qa_fmt')

/* ------------------- 3.2 数值精度 / 单位 / 上传限制 ---------------------- */
await req('DELETE', '/api/collections/qa_num2')
await req('POST', '/api/collections', { name: 'qa_num2', title: 'QA 数值精度' })
await req('POST', '/api/collections/qa_num2/fields', { name: 'title', title: '标题', type: 'string' })
await req('POST', '/api/collections/qa_num2/fields', {
  name: 'amt', title: '金额', type: 'money', config: { precision: 2, currency: '¥' }
})
await req('POST', '/api/collections/qa_num2/fields', {
  name: 'amt0', title: '金额无符号', type: 'money', config: { precision: 0, currency: '' }
})
await req('POST', '/api/collections/qa_num2/fields', {
  name: 'qty', title: '数量', type: 'number', config: { precision: 3, unit: '件' }
})
await req('POST', '/api/collections/qa_num2/fields', {
  name: 'rate', title: '比率', type: 'percent', config: { precision: 1 }
})
const numRec = (await req('POST', '/api/data/qa_num2', { title: 'n', amt: 18.605, amt0: 1234.6, qty: 2.00049, rate: 95.55 })).data
log('金额按 2 位小数入库', numRec.amt === 18.61 || numRec.amt === 18.6, String(numRec.amt))
log('0 位小数四舍五入', numRec.amt0 === 1235, String(numRec.amt0))
log('数量按 3 位小数入库', Math.abs(numRec.qty - 2) < 1e-9, String(numRec.qty))
log('百分比按 1 位小数入库', numRec.rate === 95.6, String(numRec.rate))
const numCol = (await req('GET', '/api/collections/qa_num2')).data
const amtField = numCol.fields.find((f) => f.name === 'amt')
log('小数位与货币符号已保存', amtField?.config?.precision === 2 && amtField?.config?.currency === '¥', JSON.stringify(amtField?.config))
const qtyField = numCol.fields.find((f) => f.name === 'qty')
log('单位已保存', qtyField?.config?.unit === '件', JSON.stringify(qtyField?.config))
await req('DELETE', '/api/collections/qa_num2')

/* 上传接口：非法内容被拒、正常图片可上传 */
const badUp = await req('POST', '/api/upload', { filename: 'x.txt', data: 'not-a-dataurl' })
log('上传拒绝非法内容', badUp.status >= 400, String(badUp.status))
const okUp = await req('POST', '/api/upload', {
  filename: 'qa.png',
  data: 'data:image/png;base64,' + Buffer.from('fake-png-bytes').toString('base64')
})
log('上传成功返回库内地址', okUp.status === 200 && /^\/api\/file\/[a-f0-9]{24}$/.test(okUp.data.url || ''), JSON.stringify(okUp.data).slice(0, 80))
const upGet = await fetch(BASE + okUp.data.url)
log('上传的文件可直接取回', upGet.ok && upGet.headers.get('content-type') === 'image/png', String(upGet.status))

/* ---------------------- 3.3 图片多张 / Excel 导出 ------------------------- */
const multi = (await req('POST', '/api/data/qa_all', {
  title: 'QA 多图',
  cover: ['/uploads/a.png', '/uploads/b.png']
})).data
log('图片可存多张', Array.isArray(multi.cover) && multi.cover.length === 2, JSON.stringify(multi.cover))

const single = (await req('POST', '/api/data/qa_all', {
  title: 'QA 单图兼容',
  cover: '/uploads/one.png'
})).data
log('图片传字符串自动转一张', Array.isArray(single.cover) && single.cover[0] === '/uploads/one.png', JSON.stringify(single.cover))

const oneMore = (await req('PUT', `/api/data/qa_all/${multi.id}`, { cover: ['/uploads/a.png', '/uploads/b.png', '/uploads/c.png'] })).data
log('图片可追加到三张', Array.isArray(oneMore.cover) && oneMore.cover.length === 3, JSON.stringify(oneMore.cover))

const xlsx = await fetch(`${BASE}/api/data/qa_all/export?format=xlsx&token=${token}`)
const xbuf = Buffer.from(await xlsx.arrayBuffer())
log(
  'Excel 导出可用',
  xlsx.status === 200 &&
    String(xlsx.headers.get('content-type')).includes('spreadsheetml') &&
    xbuf.slice(0, 2).toString() === 'PK',
  `${xbuf.length} bytes`
)

const csvAgain = await fetch(`${BASE}/api/data/qa_all/export?token=${token}`)
const csvAgainText = await csvAgain.text()
log('CSV 导出仍可用', csvAgain.status === 200 && csvAgainText.includes('标题'), `${csvAgainText.split('\n').length} 行`)
const csvRel = await fetch(`${BASE}/api/data/contract/export?token=${token}`)
const csvAgainText2 = await csvRel.text()
const csvLines = csvAgainText2.split('\n')
const csvHeader = (csvLines[0] || '').split(',')
const relIdx = csvHeader.findIndex((h) => h.includes('客户'))
const relVal = relIdx >= 0 ? (csvLines[1] || '').split(',')[relIdx] : ''
log('CSV 关联列显示名称', relIdx >= 0 && !!relVal && !/^\d+$/.test(relVal), `列=${csvHeader[relIdx]} 值=${relVal}`)

/* ------------------------------ 4 校验 ---------------------------------- */
const v1 = await req('POST', '/api/data/qa_all', { summary: '缺标题' })
log('必填校验', v1.status === 422 && /必填/.test(v1.data.error || ''), v1.data.error)

const v2 = await req('POST', '/api/data/qa_all', { title: 'x', progress: 120 })
log('进度越界拒绝', v2.status === 422 && /0-100/.test(v2.data.error || ''), v2.data.error)

const v3 = await req('POST', '/api/data/qa_all', { title: 'x', email: 'not-an-email' })
log('邮箱格式校验', v3.status === 422, v3.data.error)

const v4 = await req('POST', '/api/data/qa_all', { title: 'x', phone: 'abc' })
log('手机号格式校验', v4.status === 422, v4.data.error)

const v5 = await req('POST', '/api/data/qa_all', { title: 'x', category: 'zzz' })
log('单选值必须在选项内', v5.status === 422, v5.data.error)

const v6 = await req('POST', '/api/data/qa_all', { title: 'x', qty: 'abc' })
log('数字格式校验', v6.status === 422, v6.data.error)

/* --------------------------- 5 查询/筛选/排序 ---------------------------- */
const list = await req('GET', '/api/data/qa_all?pageSize=2&page=1')
log('分页返回', list.data.rows?.length === 2 && list.data.total >= 3, `total=${list.data.total}`)

const fEq = await req('GET', '/api/data/qa_all?filter=' + encodeURIComponent(JSON.stringify({ category: { op: 'eq', value: 'b' } })))
log('筛选 eq', fEq.data.rows?.length >= 1 && fEq.data.rows.every((r) => r.category === 'b'), String(fEq.data.total))

const fGt = await req('GET', '/api/data/qa_all?filter=' + encodeURIComponent(JSON.stringify({ progress: { op: 'gte', value: 40 } })))
log('筛选 gte（数字字段）', fGt.data.rows?.length >= 2, String(fGt.data.total))

const fLike = await req('GET', '/api/data/qa_all?q=' + encodeURIComponent('ZZZ'))
log('关键字搜索', fLike.data.rows?.length === 1 && fLike.data.rows[0].title.includes('ZZZ'), String(fLike.data.total))

const fTag = await req('GET', '/api/data/qa_all?filter=' + encodeURIComponent(JSON.stringify({ tags: { op: 'contains', value: 'urgent' } })))
log('多选包含筛选', fTag.data.rows?.length >= 1, String(fTag.data.total))

const sorted = await req('GET', '/api/data/qa_all?sort=progress&order=asc&pageSize=10')
const prog = (sorted.data.rows || []).map((r) => Number(r.progress))
log('按进度排序', prog.every((v, i) => i === 0 || prog[i - 1] <= v), prog.join(' < '))

const opts = await req('GET', '/api/data/qa_all/options')
log('关联下拉选项', Array.isArray(opts.data) && opts.data.length > 0, opts.data?.[0]?.label)

const one = await req('GET', '/api/data/qa_all/' + r1.id)
log('单条详情', one.status === 200 && one.data.id === r1.id)

/* ------------------------------ 6 更新/删除 ----------------------------- */
const upd = await req('PUT', '/api/data/qa_all/' + r1.id, { title: 'QA 记录一（改）', progress: 55 })
log('部分更新', upd.status === 200 && upd.data.title.includes('改') && Number(upd.data.progress) === 55, JSON.stringify(upd.data.progress))
log('更新人已记录', !!upd.data.updated_by, upd.data.updated_by)

const upd2 = await req('PUT', '/api/data/qa_all/' + r1.id, { tags: ['qc'], members: ['manager'] })
log('更新多选为数组', Array.isArray(upd2.data.tags) && upd2.data.tags.length === 1, JSON.stringify(upd2.data.tags))
const upd3 = await req('PUT', '/api/data/qa_all/' + r1.id, { tags: [] })
log('清空多选为数组', Array.isArray(upd3.data.tags) && upd3.data.tags.length === 0, JSON.stringify(upd3.data.tags))

const notFound = await req('PUT', '/api/data/qa_all/999999', { title: 'x' })
log('更新不存在记录返回 404', notFound.status === 404, String(notFound.status))

/* ------------------------------- 7 导出 --------------------------------- */
const csvPlain = await fetch(BASE + '/api/data/qa_all/export', { headers: { Authorization: 'Bearer ' + token } })
const csvText = await csvPlain.text()
log('导出 CSV（无模板）', csvPlain.ok && csvText.split('\n').length >= 3, `${csvText.split('\n').length} 行`)

/* ---------------------------- 8 动作 / 批量删除 -------------------------- */
const act = await req('POST', '/api/data/qa_all/action', {
  action: {
    type: 'script',
    config: { code: "for (const id of ids) { await db.run('UPDATE t_qa_all SET progress = 100 WHERE id = ?', [id]); }\nmessage('done');\nreturn { affected: ids.length };" }
  },
  ids: [c2.data.id]
})
log('脚本动作执行', act.status === 200 && act.data?.data?.affected === 1, JSON.stringify(act.data).slice(0, 80))
const afterAct = await req('GET', '/api/data/qa_all/' + c2.data.id)
log('脚本动作生效', Number(afterAct.data.progress) === 100, String(afterAct.data.progress))

const bulk = await req('POST', '/api/data/qa_all/bulk-delete', { ids: [c3.data.id] })
log('批量删除', bulk.status === 200 && bulk.data.affected === 1, JSON.stringify(bulk.data))

/* ------------------------------ 9 页面 / 区块 ---------------------------- */
const page = await req('POST', '/api/pages', { name: 'qa_page', title: 'QA 页面', icon: 'Grid', sort: 99 })
const pageId = page.data?.id || page.data?.page?.id
log('创建页面', !!pageId, String(pageId))

const blkTable = await req('POST', `/api/pages/${pageId}/blocks`, {
  type: 'table',
  title: 'QA 表格',
  collection_name: 'qa_all',
  config: { columns: ['code', 'title', 'progress'], pageSize: 10, actions: [] }
})
const blkId = blkTable.data?.id || blkTable.data?.block?.id
log('添加表格区块', !!blkId, String(blkId))

const blkForm = await req('POST', `/api/pages/${pageId}/blocks`, {
  type: 'form',
  title: 'QA 表单',
  collection_name: 'qa_all',
  config: { formFields: ['title', 'progress', 'tags'] }
})
log('添加表单区块', !!blkForm.data?.id, JSON.stringify(blkForm.data).slice(0, 60))

const blkMd = await req('POST', `/api/pages/${pageId}/blocks`, {
  type: 'markdown',
  title: '说明',
  collection_name: '',
  config: { content: '## 测试\n- 一\n- 二' }
})
log('添加说明区块', !!blkMd.data?.id, JSON.stringify(blkMd.data).slice(0, 60))

const pageGet = await req('GET', `/api/pages/${pageId}`)
log('页面详情含 3 个区块', (pageGet.data.blocks || []).length === 3, String((pageGet.data.blocks || []).length))

const blkUpd = await req('PUT', `/api/blocks/${blkId}`, { title: 'QA 表格（改）', config: { columns: ['title', 'progress'], pageSize: 5 } })
log('更新区块', blkUpd.status === 200, String(blkUpd.status))

const order = await req('PUT', `/api/pages/${pageId}/blocks-order`, { ids: [blkId, blkForm.data?.id, blkMd.data?.id].filter(Boolean) })
log('区块排序', order.status === 200, String(order.status))

/* ------------------------------- 10 流程 --------------------------------- */
const flow1 = await req('POST', '/api/flows', {
  name: 'QA 流程一',
  collection_name: 'qa_all',
  event: 'created',
  enabled: true,
  condition: { logic: 'and', conditions: [{ field: 'progress', op: 'gte', value: 0 }] },
  actions: [{ type: 'notify', message: 'QA 通知 {{title}}' }]
})
log('创建流程（本表条件）', !!flow1.data?.id, JSON.stringify(flow1.data).slice(0, 60))

const flow2 = await req('POST', '/api/flows', {
  name: 'QA 流程二（关联表）',
  collection_name: 'qa_all',
  event: 'updated',
  enabled: true,
  condition: { logic: 'and', conditions: [{ via: 'customer_id', collection: 'customer', field: 'level', op: 'eq', value: 'A' }] },
  actions: [{ type: 'updateRelated', localField: 'customer_id', collection: 'customer', field: 'rating', value: 5 }]
})
log('创建流程（关联表条件）', !!flow2.data?.id, JSON.stringify(flow2.data).slice(0, 60))

const fFields = await req('GET', '/api/flows/fields/qa_all')
log('流程字段含关联目标', fFields.data?.some((f) => f.type === 'relation' && f.relation_target), JSON.stringify(fFields.data?.find((f) => f.type === 'relation')))

const run1 = await req('POST', `/api/flows/${flow1.data.id}/run`, { record: { id: r1.id, title: 'QA 记录一（改）' } })
log('手动执行流程', run1.status === 200, JSON.stringify(run1.data).slice(0, 80))

const run2 = await req('POST', `/api/flows/${flow2.data.id}/run`, { record: r1 })
log('关联表流程执行', run2.status === 200, JSON.stringify(run2.data).slice(0, 80))

const flogs = await req('GET', '/api/flows/logs')
log('流程日志有记录', Array.isArray(flogs.data) && flogs.data.length > 0, `${flogs.data?.length} 条`)

/* ------------------------------- 11 模板 --------------------------------- */
const tpl1 = await req('POST', '/api/templates', {
  name: 'QA 表格模板',
  collection_name: 'qa_all',
  config: { layout: 'table', title: 'QA 导出', columns: [{ field: 'title', title: '标题' }, { field: 'progress', title: '进度' }] }
})
log('创建表格模板', !!tpl1.data?.id, String(tpl1.data?.id))

const tplExport = await fetch(BASE + '/api/data/qa_all/export?templateId=' + tpl1.data.id, { headers: { Authorization: 'Bearer ' + token } })
const tplCsv = await tplExport.text()
log('按模板导出 CSV', tplExport.ok && tplCsv.includes('标题'), tplCsv.split('\n')[0]?.slice(0, 40))

const tpl2 = await req('POST', '/api/templates', {
  name: 'QA 版式模板',
  collection_name: 'qa_all',
  config: {
    layout: 'grid',
    grid: {
      cols: 4,
      fontSize: 12,
      widths: [1, 1, 2, 1],
      rows: [
        { type: 'title', cells: [{ text: 'QA 报表' }] },
        { type: 'header', cells: [{ text: '编号' }, { text: '标题' }, { text: '合并说明', span: 2 }] },
        { type: 'data', cells: [{ text: '{{code}}' }, { text: '{{title}}' }, { text: '{{progress}}' }, { text: '{{owner}}' }] }
      ]
    }
  }
})
log('创建版式模板', !!tpl2.data?.id, String(tpl2.data?.id))

const prev2 = await req('GET', `/api/templates/${tpl2.data.id}/preview`)
log('版式预览可用', prev2.status === 200 && /<table/.test(prev2.data.html || ''), String(prev2.status))
log('版式支持合并', /colspan="2"/.test(prev2.data.html || ''))

const htmlExport = await fetch(BASE + '/api/data/qa_all/export?templateId=' + tpl2.data.id, { headers: { Authorization: 'Bearer ' + token } })
const htmlText = await htmlExport.text()
log('版式导出 HTML', htmlExport.ok && /<html/.test(htmlText) && /QA-/.test(htmlText), `${htmlText.length} 字节`)

/* ---------------------------- 12 用户 / 角色 / 权限 ---------------------- */
const role = await req('POST', '/api/roles', {
  key: 'qa_reader',
  name: 'QA 只读',
  description: '只能看工作台',
  perms: { menus: ['dashboard'], canDesign: false, canWrite: false, canExport: false, pages: '*' }
})
log('创建角色', role.status === 200, JSON.stringify(role.data).slice(0, 60))

const user = await req('POST', '/api/users', { username: 'qa_user', password: 'qa123456', name: 'QA 用户', role: 'qa_reader', status: true })
log('创建用户', user.status === 200, JSON.stringify(user.data).slice(0, 60))

const userLogin = await req('POST', '/api/auth/login', { username: 'qa_user', password: 'qa123456' }, { anon: true })
log('新用户可登录', !!userLogin.data?.token, String(userLogin.status))
const ut = userLogin.data?.token

const metaUser = await req('GET', '/api/meta', undefined, { token: ut })
log('只读角色菜单仅工作台', JSON.stringify(metaUser.data.me?.menus) === '["dashboard"]', JSON.stringify(metaUser.data.me?.menus))

const denied = await req('POST', '/api/data/qa_all', { title: 'x' }, { token: ut })
log('只读角色不能写数据', denied.status === 403, `${denied.status} ${denied.data?.error || ''}`)

const deniedDesign = await req('POST', '/api/collections', { name: 'qa_x', title: 'x' }, { token: ut })
log('只读角色不能建模', deniedDesign.status === 403, String(deniedDesign.status))

const deniedUsers = await req('GET', '/api/users', undefined, { token: ut })
log('非管理员不能看用户列表', deniedUsers.status === 403, String(deniedUsers.status))

const deniedLogs = await req('GET', '/api/logs/operations', undefined, { token: ut })
log('非管理员不能看操作日志', deniedLogs.status === 403, String(deniedLogs.status))

/* ---------------------- 12.1 自定义角色：数据范围（仅本人） --------------- */
const ownRole = await req('POST', '/api/roles', {
  key: 'qa_owner',
  name: 'QA 仅本人',
  description: '只看自己创建的数据',
  perms: { menus: ['dashboard'], canDesign: false, canWrite: true, canExport: true, dataScope: 'own', pages: '*' }
})
log('创建「仅本人」角色', ownRole.status === 200, JSON.stringify(ownRole.data).slice(0, 50))

const ownUser = await req('POST', '/api/users', {
  username: 'qa_owner_user', password: 'qa123456', name: 'QA 范围用户', role: 'qa_owner', status: true
})
log('创建范围用户', ownUser.status === 200, String(ownUser.status))

const ctxHdr = { 'x-lc-context': JSON.stringify({ pageId, blockId: blkId, action: 'create' }) }
await req('POST', '/api/data/qa_all', { title: '管理员写的' }, { headers: ctxHdr })

const ownLogin = await req('POST', '/api/auth/login', { username: 'qa_owner_user', password: 'qa123456' }, { anon: true })
const ownTok = ownLogin.data?.token
const ownWrite = await req('POST', '/api/data/qa_all', { title: '本人写的' }, { token: ownTok, headers: ctxHdr })
log('范围用户可写数据（有页面上下文）', ownWrite.status === 200, String(ownWrite.status))

const ownList = await req('GET', '/api/data/qa_all?pageSize=50', undefined, { token: ownTok })
const ownTitles = (ownList.data?.rows || []).map((r) => r.title)
log('列表只返回本人记录', ownTitles.includes('本人写的') && !ownTitles.includes('管理员写的'), JSON.stringify(ownTitles))

const ownExport = await req('GET', `/api/data/qa_all/export?token=${ownTok}`, undefined, { anon: true })
log('导出同样只含本人记录', typeof ownExport.data === 'string' && ownExport.data.includes('本人写的') && !ownExport.data.includes('管理员写的'), 'CSV 行数 ' + String(ownExport.data).split('\n').length)

const allList = await req('GET', '/api/data/qa_all?pageSize=50', undefined, { token })
log('管理员不受数据范围限制', (allList.data?.rows || []).length > ownTitles.length, `管理员 ${allList.data?.total} / 本人 ${ownList.data?.total}`)

await req('DELETE', '/api/users/' + (ownUser.data?.id || 0))
await req('DELETE', '/api/roles/qa_owner')

/* ---------------------- 12.2 新建表单布局（区块配置） --------------------- */
const layoutPage = await req('POST', '/api/pages', { name: 'qa_layout', title: 'QA 布局', icon: 'Grid', sort: 99 })
const lpId = layoutPage.data?.id || layoutPage.data?.page?.id
const lpBlock = await req('POST', `/api/pages/${lpId}/blocks`, {
  type: 'table',
  title: '布局表格',
  collection_name: 'qa_all',
  config: {
    columns: ['title'],
    formLayout: {
      mode: 'tabs',
      columns: 2,
      groups: [
        { key: 'g1', title: '基本信息', fields: ['title'] },
        { key: 'g2', title: '其他', fields: [] }
      ]
    }
  }
})
const lpSaved = await req('GET', `/api/pages/${lpId}`)
const lpCfg = lpSaved.data?.blocks?.[0]?.config?.formLayout
log(
  '表单布局随区块保存',
  lpCfg?.mode === 'tabs' && lpCfg?.groups?.[0]?.title === '基本信息',
  lpCfg ? JSON.stringify(lpCfg).slice(0, 80) : `未保存（page=${lpId} block=${JSON.stringify(lpBlock.data)}）`
)
await req('DELETE', '/api/pages/' + lpId)

/* ---------------------- 12.3 时间字段触发（timeReached） ------------------ */
const yesterday = (() => {
  const d = new Date(Date.now() - 86400000)
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
})()
const overdue = await req('POST', '/api/data/qa_all', {
  title: 'QA 到期记录',
  due_date: yesterday
})
log('造一条已到期的记录', overdue.status === 200, yesterday)

const timeFlow = await req('POST', '/api/flows', {
  name: 'QA 时间触发',
  collection_name: 'qa_all',
  event: 'timeReached',
  condition: { logic: 'and', conditions: [{ field: 'due_date', op: 'beforeNowDay' }] },
  actions: [{ type: 'notify', message: 'QA 到期：{{title}}（{{today}}）' }],
  schedule_minutes: 5,
  enabled: 1
})
const tfId = timeFlow.data?.id
log('创建时间触发流程', !!tfId, String(timeFlow.status))

const scan1 = await req('POST', `/api/flows/${tfId}/scan`)
log('立即检查能扫到到期记录', scan1.status === 200 && scan1.data?.affected >= 1, JSON.stringify(scan1.data).slice(0, 80))

const scan2 = await req('POST', `/api/flows/${tfId}/scan`)
log('同一条记录不会重复触发', scan2.status === 200 && scan2.data?.affected === 0, JSON.stringify(scan2.data).slice(0, 80))

const tfLogs = await req('GET', '/api/flows/logs?limit=5')
const hitLog = (tfLogs.data || []).find((l) => l.flow_name === 'QA 时间触发')
log('时间触发写入执行日志', !!hitLog && /QA 到期/.test(hitLog.message || ''), hitLog ? hitLog.message.slice(0, 50) : '无日志')

const allFlows = (await req('GET', '/api/flows')).data || []
const nonTime = allFlows.find((f) => f.event !== 'timeReached')
const wrongScan = nonTime
  ? await req('POST', `/api/flows/${nonTime.id}/scan`)
  : { status: 400, data: { error: '没有非时间流程可测' } }
log('非时间流程不能立即检查', wrongScan.status === 400, `flow=${nonTime?.name} ${wrongScan.status}`)

await req('DELETE', '/api/flows/' + tfId)

/* ------------------------------- 13 分享 --------------------------------- */
const share = await req('POST', '/api/shares', { page_id: pageId, hours: 2 })
const tokenShare = share.data?.token
log('创建分享链接', !!tokenShare, String(share.data?.status))

const st = await req('GET', '/api/share/' + tokenShare + '/status', undefined, { anon: true })
log('分享状态可读', st.status === 200 && st.data.valid !== false, JSON.stringify(st.data).slice(0, 60))

const shFields = await req('GET', `/api/share/${tokenShare}/fields/qa_all`, undefined, { anon: true })
log('分享可读字段', shFields.status === 200 && Array.isArray(shFields.data), String(shFields.status))

const shData = await req('GET', `/api/share/${tokenShare}/data/qa_all?pageSize=5`, undefined, { anon: true })
log('分享可读数据', shData.status === 200 && Array.isArray(shData.data.rows), `total=${shData.data?.total}`)

const shDenied = await req('GET', `/api/share/${tokenShare}/data/customer`, undefined, { anon: true })
log('分享范围外数据被拒', shDenied.status === 403 || shDenied.status === 404, String(shDenied.status))

/* ------------------------------- 14 系统 --------------------------------- */
const settings = await req('GET', '/api/settings')
log('读取设置', settings.status === 200 && !!settings.data.title)

const saveSet = await req('PUT', '/api/settings', { loginSubtitle: 'QA 副标题' })
log('保存设置', saveSet.status === 200 && saveSet.data.loginSubtitle === 'QA 副标题')
await req('PUT', '/api/settings', { loginSubtitle: settings.data.loginSubtitle })

const srv = await req('GET', '/api/server/config')
log('服务地址可读', srv.status === 200 && Array.isArray(srv.data.urls))

const info = await req('GET', '/api/system/info')
log('系统信息', info.status === 200 && !!info.data.version, JSON.stringify(info.data).slice(0, 60))

const chlog = await req('GET', '/api/system/changelog')
log('更新日志', chlog.status === 200 && !!chlog.data.content)

const upload = await req('POST', '/api/upload', {
  filename: 'qa.png',
  data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
})
log('上传文件', upload.status === 200 && !!upload.data.url, JSON.stringify(upload.data).slice(0, 60))

const userOpts = await req('GET', '/api/options/users')
log('成员选项接口', Array.isArray(userOpts.data) && userOpts.data.length >= 3, `${userOpts.data?.length} 人`)

const opLogs = await req('GET', '/api/logs/operations?pageSize=5')
log('操作日志有记录', opLogs.status === 200 && opLogs.data.total > 0, `total=${opLogs.data.total}`)
log('日志含账户与 IP', (opLogs.data.rows || []).every((r) => 'username' in r && 'ip' in r))

const opSum = await req('GET', '/api/logs/operations/summary')
log('日志汇总', opSum.status === 200 && opSum.data.total > 0)

/* ------------------------------- 15 备份 --------------------------------- */
const bk = await req('GET', '/api/backup/export')
const backupPayload = bk.data
log('备份导出', bk.status === 200 && !!backupPayload?.collections, Object.keys(backupPayload || {}).join(','))

/* ------------------------------- 16 清理 --------------------------------- */
const delPage = await req('DELETE', `/api/pages/${pageId}`)
log('删除页面', delPage.status === 200, String(delPage.status))
const delFlow1 = await req('DELETE', `/api/flows/${flow1.data.id}`)
const delFlow2 = await req('DELETE', `/api/flows/${flow2.data.id}`)
log('删除流程', delFlow1.status === 200 && delFlow2.status === 200)
const delTpl1 = await req('DELETE', `/api/templates/${tpl1.data.id}`)
const delTpl2 = await req('DELETE', `/api/templates/${tpl2.data.id}`)
log('删除模板', delTpl1.status === 200 && delTpl2.status === 200)
const delShare = await req('DELETE', `/api/shares/${share.data.id || share.data.share?.id}`)
log('删除分享', delShare.status === 200, String(delShare.status))
const delUser = await req('DELETE', `/api/users/${user.data.id || user.data.user?.id}`)
log('删除用户', delUser.status === 200, String(delUser.status))
const delRole = await req('DELETE', '/api/roles/qa_reader')
log('删除角色', delRole.status === 200, String(delRole.status))
const delCol = await req('DELETE', '/api/collections/qa_all')
log('删除数据表（含物理表）', delCol.status === 200, String(delCol.status))

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} 通过`)
if (failed.length) {
  console.log('\n失败项：')
  for (const f of failed) console.log(' -', f.name, f.extra || '')
}
process.exit(failed.length ? 1 : 0)
