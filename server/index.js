import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  db,
  all,
  get,
  run,
  quote,
  tableOf,
  FIELD_TYPES,
  isValidName,
  getCollection,
  getFields,
  getField,
  listCollections,
  listDatasources,
  getDatasource,
  createPhysicalTable,
  addPhysicalColumn,
  dropPhysicalColumn,
  renamePhysicalColumn,
  dropPhysicalTable,
  validateRecord,
  parseJSON,
  ensureSystemColumns,
  DATA_DIR,
  DB_FILE
} from './db.js'
import {
  listRecords,
  getRecord,
  insertRecord,
  updateRecord,
  deleteRecords,
  exportRows,
  runAction
} from './data.js'
import {
  authenticate,
  authRequired,
  requireWrite,
  requireDesign,
  requireAdmin,
  signToken,
  verifyPassword,
  findUser,
  publicUser,
  listUsers,
  hashPassword,
  ensureDefaultUsers,
  ensureAdminAlive,
  ensureDefaultRoles,
  listRoles,
  getRole,
  saveRole,
  deleteRole,
  permsOf,
  canWrite,
  canDesign,
  canExport,
  allowedMenus,
  canSeePage,
  pagePerm,
  filterBlocksForUser,
  visibleCollections,
  assertCollectionVisible,
  assertOptionsReadable,
  assertActionAllowed,
  MENU_LABEL
} from './auth.js'
import { exportAll, importAll } from './backup.js'
import {
  listFlows,
  getFlow,
  saveFlow,
  deleteFlow,
  listLogs,
  runFlow,
  startScheduler,
  flowFields
} from './flows.js'
import { testConnection } from './drivers.js'
import { ensureSeed } from './seed.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'))
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const app = express()
app.use(express.json({ limit: '20mb' }))

const wrap = (fn) => (req, res) => {
  try {
    const out = fn(req, res)
    if (out && typeof out.then === 'function') {
      out.then((v) => v !== undefined && !res.headersSent && res.json(v)).catch((e) => fail(res, e))
    } else if (out !== undefined && !res.headersSent) {
      res.json(out)
    }
  } catch (e) {
    fail(res, e)
  }
}
const fail = (res, e) => {
  console.error('[api]', e.message)
  if (!res.headersSent) res.status(e.status || 400).json({ error: e.message || '请求失败' })
}
/** 前端把当前页面/区块/操作通过请求头带上来，用于操作级鉴权 */
function readActionCtx(req) {
  const raw = req.headers['x-lc-context'] || req.query.__ctx
  if (!raw) return null
  try {
    const ctx = typeof raw === 'string' ? JSON.parse(raw) : raw
    return { pageId: Number(ctx.pageId) || 0, blockId: Number(ctx.blockId) || 0, action: ctx.action || '' }
  } catch {
    return null
  }
}

const assert = (cond, msg, status = 400) => {
  if (!cond) {
    const e = new Error(msg)
    e.status = status
    throw e
  }
}

/* -------------------------------------------------------------------------- */
/*  设置                                                                       */
/* -------------------------------------------------------------------------- */

function localDateTime(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

const DEFAULT_SETTINGS = {
  title: 'LowCode Studio',
  logo: '',
  theme: 'auto',
  accent: '#3b6cf6',
  loginSubtitle: '元数据驱动低代码平台',
  /* 登录页左侧区 */
  loginHeroTitle: '配置出业务系统\n不用等排期',
  loginHeroDesc: '数据建模 · 页面编排 · 联动规则 · 自动化流程 · 三级权限 · 多数据源',
  loginPoints: ['20 种字段类型，含图片、附件与自动字段', '可视化联动规则，不用写表达式', '支持跨表自动化与只读分享链接'],
  loginBg: '',
  loginGlow: true,
  loginGlowColor: '#3b6cf6',
  loginGlowOpacity: 35,
  /* 登录页演示账号 */
  showDemoAccounts: true,
  demoAccounts: [
    { label: '管理员', username: 'admin', password: 'admin123' },
    { label: '编辑者', username: 'manager', password: 'manager123' },
    { label: '查看者', username: 'viewer', password: 'viewer123' }
  ]
}

function getSettings() {
  const row = get("SELECT value FROM sys_setting WHERE key = 'app'")
  const saved = parseJSON(row?.value, {})
  const merged = { ...DEFAULT_SETTINGS, ...saved }
  if (!Array.isArray(merged.loginPoints)) merged.loginPoints = DEFAULT_SETTINGS.loginPoints
  if (!Array.isArray(merged.demoAccounts)) merged.demoAccounts = DEFAULT_SETTINGS.demoAccounts
  if (typeof merged.showDemoAccounts !== 'boolean') merged.showDemoAccounts = true
  return merged
}
function saveSettings(patch) {
  const next = { ...getSettings(), ...patch }
  run(
    'INSERT INTO sys_setting (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    ['app', JSON.stringify(next)]
  )
  return next
}

/* -------------------------------------------------------------------------- */
/*  公开接口（无需登录）                                                       */
/* -------------------------------------------------------------------------- */

app.get('/api/health', (req, res) => res.json({ ok: true, version: pkg.version, time: new Date().toISOString() }))
app.get('/api/public/settings', wrap(() => getSettings()))
app.get('/api/public/roles', wrap(() => ROLES))

app.post('/api/auth/login', wrap((req) => {
  const { username, password } = req.body || {}
  const user = findUser(String(username || '').trim())
  assert(user, '用户名或密码错误', 401)
  assert(user.status, '账号已被禁用，请联系管理员', 403)
  assert(verifyPassword(password || '', user.password), '用户名或密码错误', 401)
  run("UPDATE sys_user SET last_login = datetime('now','localtime') WHERE id = ?", [user.id])
  return {
    token: signToken({ uid: user.id, role: user.role, name: user.name }),
    user: publicUser(user),
    menus: allowedMenus(user)
  }
}))

/* 分享：只读页面 */
function shareOf(token) {
  const s = get('SELECT * FROM sys_share WHERE token = ?', [token])
  if (!s || !s.enabled) return null
  if (s.expires_at) {
    const t = new Date(s.expires_at.replace(' ', 'T')).getTime()
    if (Number.isFinite(t) && t < Date.now()) return null
  }
  return s
}

app.get('/api/share/:token', wrap((req) => {
  const share = shareOf(req.params.token)
  assert(share, '分享链接无效或已过期', 404)
  const page = get('SELECT * FROM sys_page WHERE id = ?', [share.page_id])
  assert(page, '页面已删除', 404)
  const blocks = all('SELECT * FROM sys_block WHERE page_id = ? ORDER BY sort, id', [page.id])
    .filter((b) => b.type !== 'form')
    .map((b) => {
      const cfg = parseJSON(b.config, {})
      return {
        ...b,
        config: {
          ...cfg,
          actions: [],
          selection: false,
          searchable: cfg.searchable !== false,
          readOnly: true
        }
      }
    })
  return {
    page: { id: page.id, title: page.title, icon: page.icon },
    blocks,
    expires_at: share.expires_at,
    created_by: share.created_by
  }
}))

app.get('/api/share/:token/data/:name', wrap(async (req) => {
  const share = shareOf(req.params.token)
  assert(share, '分享链接无效或已过期', 404)
  const blocks = all('SELECT collection_name FROM sys_block WHERE page_id = ?', [share.page_id])
  assert(blocks.some((b) => b.collection_name === req.params.name), '该数据表不在分享范围内', 403)
  return listRecords(req.params.name, req.query)
}))

app.get('/api/share/:token/status', wrap((req) => {
  const share = shareOf(req.params.token)
  assert(share, '分享链接已失效', 404)
  return { ok: true, expires_at: share.expires_at, enabled: !!share.enabled }
}))

app.get('/api/share/:token/fields/:name', wrap((req) => {
  const share = shareOf(req.params.token)
  assert(share, '分享链接无效或已过期', 404)
  const blocks = all('SELECT collection_name FROM sys_block WHERE page_id = ?', [share.page_id])
  assert(blocks.some((b) => b.collection_name === req.params.name), '该数据表不在分享范围内', 403)
  return getFields(req.params.name)
}))

app.get('/api/share/:token/options/:name', wrap(async (req) => {
  const share = shareOf(req.params.token)
  assert(share, '分享链接无效或已过期', 404)
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const labelField = col.fields.find((f) => ['string', 'text', 'email'].includes(f.type))?.name || 'id'
  const { driverOf } = await import('./db.js')
  const drv = await driverOf(col.name)
  const rows = await drv.query(
    `SELECT ${drv.quote('id')} AS id, ${drv.quote(labelField)} AS label FROM ${drv.quote(tableOf(col.name))} ORDER BY ${drv.quote('id')} DESC${drv.dialect === 'oracle' ? ' FETCH FIRST 500 ROWS ONLY' : ' LIMIT 500'}`
  )
  return rows.map((r) => ({ value: r.id ?? r.ID, label: r.label ?? r.LABEL ?? `#${r.id}` }))
}))

app.get('/api/share/:token/export/:name', wrap(async (req, res) => {
  const share = shareOf(req.params.token)
  assert(share, '分享链接无效或已过期', 404)
  const blocks = all('SELECT collection_name FROM sys_block WHERE page_id = ?', [share.page_id])
  assert(blocks.some((b) => b.collection_name === req.params.name), '该数据表不在分享范围内', 403)
  const csv = await exportRows(req.params.name, req.query)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}.csv"`)
  res.send(csv)
}))

/* -------------------------------------------------------------------------- */
/*  以下接口都需要登录                                                         */
/* -------------------------------------------------------------------------- */
app.use('/api', authRequired)

app.get('/api/auth/me', wrap((req) => ({
  user: req.user,
  roles: listRoles(),
  menus: allowedMenus(req.user),
  menuLabels: MENU_LABEL
})))

/* -------------------------------- 元信息 --------------------------------- */
app.get('/api/meta', wrap(async (req) => ({
  collections: await listCollections(),
  pages: all('SELECT * FROM sys_page ORDER BY sort, id').filter((p) => canSeePage(req.user, p.id)),
  roles: listRoles().map((r) => ({ key: r.key, name: r.name, description: r.description, is_system: r.is_system })),
  datasources: listDatasources().map((d) => ({ name: d.name, title: d.title, type: d.type })),
  me: {
    role: req.user.role,
    roleName: req.user.role_name,
    perms: permsOf(req.user),
    menus: allowedMenus(req.user),
    menuLabels: MENU_LABEL
  }
})))

app.get('/api/stats', wrap(async () => {
  const cols = await listCollections()
  return {
    collections: cols.length,
    records: cols.reduce((s, c) => s + c.record_count, 0),
    pages: get('SELECT COUNT(*) AS n FROM sys_page')?.n || 0,
    blocks: get('SELECT COUNT(*) AS n FROM sys_block')?.n || 0,
    users: get('SELECT COUNT(*) AS n FROM sys_user')?.n || 0,
    flows: get('SELECT COUNT(*) AS n FROM sys_flow')?.n || 0
  }
}))

app.get('/api/field-types', wrap(() =>
  Object.entries(FIELD_TYPES).map(([value, v]) => ({ value, label: v.label, icon: v.icon }))
))

/* -------------------------------- 集合 ---------------------------------- */
app.post('/api/collections', requireDesign, wrap(async (req) => {
  const { name, title, description = '', icon = 'Grid', datasource = 'default', fields = [] } = req.body || {}
  assert(isValidName(name), '标识需为小写字母开头，仅含小写字母、数字、下划线（2-40 位）')
  assert(title && String(title).trim(), '请填写数据表名称')
  assert(!get('SELECT id FROM sys_collection WHERE name = ?', [name]), '该标识已存在')
  assert(get('SELECT id FROM sys_datasource WHERE name = ?', [datasource]), '数据源不存在')
  run('INSERT INTO sys_collection (name,title,description,icon,datasource) VALUES (?,?,?,?,?)', [
    name,
    String(title).trim(),
    description,
    icon,
    datasource
  ])
  await createPhysicalTable(name)
  let sort = 1
  for (const f of fields) {
    if (!f?.name || !isValidName(f.name)) continue
    run(
      `INSERT INTO sys_field (collection_name,name,title,type,required,unique_flag,default_value,options,relation_target,relation_multiple,placeholder,rules,sort)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        name,
        f.name,
        f.title || f.name,
        FIELD_TYPES[f.type] ? f.type : 'string',
        f.required ? 1 : 0,
        f.unique_flag ? 1 : 0,
        f.default_value ?? '',
        JSON.stringify(f.options || []),
        f.relation_target || '',
        f.relation_multiple ? 1 : 0,
        f.placeholder || '',
        JSON.stringify(f.rules || {}),
        sort++
      ]
    )
    await addPhysicalColumn(name, f)
  }
  return { ok: true, collection: getCollection(name) }
}))

app.put('/api/collections/:name', requireDesign, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const { title, description, icon, sort, datasource } = req.body || {}
  run('UPDATE sys_collection SET title=?, description=?, icon=?, sort=?, datasource=?, updated_at=datetime(\'now\',\'localtime\') WHERE name=?', [
    title ?? col.title,
    description ?? col.description,
    icon ?? col.icon,
    sort ?? col.sort,
    datasource ?? col.datasource ?? 'default',
    col.name
  ])
  return { ok: true, collection: getCollection(col.name) }
}))

app.delete('/api/collections/:name', requireDesign, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  await dropPhysicalTable(col.name)
  run('DELETE FROM sys_field WHERE collection_name = ?', [col.name])
  run('DELETE FROM sys_block WHERE collection_name = ?', [col.name])
  run('DELETE FROM sys_collection WHERE name = ?', [col.name])
  return { ok: true }
}))

/* -------------------------------- 字段 ---------------------------------- */
app.get('/api/collections/:name', wrap((req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  return col
}))

app.get('/api/collections/:name/fields', wrap((req) => getFields(req.params.name)))

app.post('/api/collections/:name/fields', requireDesign, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const f = req.body || {}
  // 系统自动字段先把名字定成系统列名，再做校验
  if (FIELD_TYPES[f.type]?.auto) f.name = f.type
  assert(isValidName(f.name), '字段标识需为小写字母开头，仅含小写字母、数字、下划线')
  assert(!getField(col.name, f.name), '该字段标识已存在')
  assert(FIELD_TYPES[f.type], '不支持的字段类型')
  if (f.type === 'relation') assert(f.relation_target, '关联字段需选择目标数据表')
  if (f.type === 'lookup') {
    const cfg = f.config || {}
    assert(cfg.source && cfg.matchLocal && cfg.matchTarget && cfg.sourceField, '自动取值字段需配置来源表、匹配条件与取值字段')
  }
  const sort = (get('SELECT MAX(sort) AS m FROM sys_field WHERE collection_name=?', [col.name])?.m || 0) + 1
  run(
    `INSERT INTO sys_field (collection_name,name,title,type,required,unique_flag,default_value,options,relation_target,relation_multiple,placeholder,rules,config,sort)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      col.name,
      f.name,
      f.title || FIELD_TYPES[f.type]?.label || f.name,
      f.type,
      f.required ? 1 : 0,
      f.unique_flag ? 1 : 0,
      f.default_value ?? '',
      JSON.stringify(f.options || []),
      f.relation_target || '',
      f.relation_multiple ? 1 : 0,
      f.placeholder || '',
      JSON.stringify(f.rules || {}),
      JSON.stringify(f.config || {}),
      sort
    ]
  )
  await addPhysicalColumn(col.name, f)
  return { ok: true, collection: getCollection(col.name) }
}))

app.put('/api/collections/:name/fields/:field', requireDesign, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const old = getField(col.name, req.params.field)
  assert(old, '字段不存在', 404)
  const f = { ...old, ...req.body }
  assert(FIELD_TYPES[f.type], '不支持的字段类型')
  if (f.name !== old.name) {
    assert(isValidName(f.name), '字段标识不合法')
    assert(!getField(col.name, f.name), '该字段标识已存在')
    await renamePhysicalColumn(col.name, old.name, f.name)
  }
  run(
    `UPDATE sys_field SET name=?, title=?, type=?, required=?, unique_flag=?, default_value=?,
      options=?, relation_target=?, relation_multiple=?, placeholder=?, rules=? WHERE id=?`,
    [
      f.name,
      f.title,
      f.type,
      f.required ? 1 : 0,
      f.unique_flag ? 1 : 0,
      f.default_value ?? '',
      JSON.stringify(f.options || []),
      f.relation_target || '',
      f.relation_multiple ? 1 : 0,
      f.placeholder || '',
      JSON.stringify(f.rules || {}),
      old.id
    ]
  )
  return { ok: true, collection: getCollection(col.name) }
}))

app.delete('/api/collections/:name/fields/:field', requireDesign, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const f = getField(col.name, req.params.field)
  assert(f, '字段不存在', 404)
  await dropPhysicalColumn(col.name, f.name)
  run('DELETE FROM sys_field WHERE id = ?', [f.id])
  return { ok: true, collection: getCollection(col.name) }
}))

app.put('/api/collections/:name/fields-order', requireDesign, wrap((req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const ids = req.body?.ids || []
  ids.forEach((id, i) => run('UPDATE sys_field SET sort=? WHERE id=? AND collection_name=?', [i + 1, id, col.name]))
  return { ok: true, collection: getCollection(col.name) }
}))

/* ------------------------------ 数据源管理 -------------------------------- */
app.get('/api/datasources', requireAdmin, wrap(() => listDatasources().map((d) => ({ ...d, config: d.type === 'sqlite' ? d.config : { ...d.config, password: d.config.password ? '******' : '' } }))))

app.post('/api/datasources', requireAdmin, wrap((req) => {
  const { name, title, type = 'sqlite', config = {} } = req.body || {}
  assert(/^[a-z][a-z0-9_]{1,30}$/.test(name || ''), '数据源标识需小写字母开头')
  assert(!get('SELECT id FROM sys_datasource WHERE name = ?', [name]), '标识已存在')
  run('INSERT INTO sys_datasource (name,title,type,config) VALUES (?,?,?,?)', [
    name,
    title || name,
    type,
    JSON.stringify(config)
  ])
  return { ok: true }
}))

app.put('/api/datasources/:name', requireAdmin, wrap((req) => {
  const ds = get('SELECT * FROM sys_datasource WHERE name = ?', [req.params.name])
  assert(ds, '数据源不存在', 404)
  const oldCfg = parseJSON(ds.config, {})
  const cfg = { ...oldCfg, ...(req.body.config || {}) }
  if (cfg.password === '******') cfg.password = oldCfg.password
  run('UPDATE sys_datasource SET title=?, type=?, config=? WHERE name=?', [
    req.body.title || ds.title,
    req.body.type || ds.type,
    JSON.stringify(cfg),
    ds.name
  ])
  return { ok: true }
}))

app.delete('/api/datasources/:name', requireAdmin, wrap((req) => {
  assert(req.params.name !== 'default', '默认数据源不可删除')
  const used = get('SELECT COUNT(*) AS n FROM sys_collection WHERE datasource = ?', [req.params.name])?.n
  assert(!used, `还有 ${used} 张数据表在使用该数据源`)
  run('DELETE FROM sys_datasource WHERE name = ?', [req.params.name])
  return { ok: true }
}))

app.post('/api/datasources/test', requireAdmin, wrap(async (req) => {
  const old = req.body?.name ? get('SELECT * FROM sys_datasource WHERE name = ?', [req.body.name]) : null
  const oldCfg = parseJSON(old?.config, {})
  const cfg = { ...oldCfg, ...(req.body.config || {}) }
  if (cfg.password === '******') cfg.password = oldCfg.password
  return testConnection({ type: req.body?.type || old?.type || 'sqlite', config: cfg }, DB_FILE)
}))

/* ------------------------------- 页面 / 区块 ------------------------------ */
app.get('/api/pages', wrap((req) => all(`
  SELECT p.*, (SELECT COUNT(*) FROM sys_block b WHERE b.page_id = p.id) AS block_count
  FROM sys_page p ORDER BY p.sort, p.id
`).filter((p) => canSeePage(req.user, p.id))))

app.get('/api/pages/:id', wrap((req) => {
  const page = get('SELECT * FROM sys_page WHERE id = ?', [req.params.id])
  assert(page, '页面不存在', 404)
  assert(canSeePage(req.user, page.id), '当前角色无权访问该页面', 403)
  const blocks = all('SELECT * FROM sys_block WHERE page_id = ? ORDER BY sort, id', [page.id]).map((b) => ({
    ...b,
    config: parseJSON(b.config, {})
  }))
  page.blocks = filterBlocksForUser(req.user, page.id, blocks)
  page.perms = pagePerm(req.user, page.id)
  return page
}))

app.post('/api/pages', requireDesign, wrap((req) => {
  const { name, title, icon = 'Document', is_home = 0 } = req.body || {}
  assert(title && String(title).trim(), '请填写页面名称')
  const sort = (get('SELECT MAX(sort) AS m FROM sys_page')?.m || 0) + 1
  const res = run('INSERT INTO sys_page (name,title,icon,sort,is_home) VALUES (?,?,?,?,?)', [
    name || `page_${Date.now()}`,
    String(title).trim(),
    icon,
    sort,
    is_home ? 1 : 0
  ])
  const id = Number(res.lastInsertRowid)
  if (is_home) run('UPDATE sys_page SET is_home = 0 WHERE id <> ?', [id])
  return { ok: true, page: get('SELECT * FROM sys_page WHERE id = ?', [id]) }
}))

app.put('/api/pages/:id', requireDesign, wrap((req) => {
  const page = get('SELECT * FROM sys_page WHERE id = ?', [req.params.id])
  assert(page, '页面不存在', 404)
  const { name, title, icon, sort, is_home } = req.body || {}
  run('UPDATE sys_page SET name=?, title=?, icon=?, sort=?, is_home=? WHERE id=?', [
    name ?? page.name,
    title ?? page.title,
    icon ?? page.icon,
    sort ?? page.sort,
    is_home === undefined ? page.is_home : is_home ? 1 : 0,
    page.id
  ])
  if (is_home) run('UPDATE sys_page SET is_home = 0 WHERE id <> ?', [page.id])
  return { ok: true, page: get('SELECT * FROM sys_page WHERE id = ?', [page.id]) }
}))

app.delete('/api/pages/:id', requireDesign, wrap((req) => {
  run('DELETE FROM sys_block WHERE page_id = ?', [req.params.id])
  run('DELETE FROM sys_share WHERE page_id = ?', [req.params.id])
  run('DELETE FROM sys_page WHERE id = ?', [req.params.id])
  return { ok: true }
}))

app.post('/api/pages/:id/blocks', requireDesign, wrap((req) => {
  const page = get('SELECT * FROM sys_page WHERE id = ?', [req.params.id])
  assert(page, '页面不存在', 404)
  const { type = 'table', title = '', collection_name = '', config = {} } = req.body || {}
  const sort = (get('SELECT MAX(sort) AS m FROM sys_block WHERE page_id = ?', [page.id])?.m || 0) + 1
  const res = run('INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)', [
    page.id,
    type,
    title,
    collection_name,
    JSON.stringify(config),
    sort
  ])
  return { ok: true, id: Number(res.lastInsertRowid) }
}))

app.put('/api/blocks/:id', requireDesign, wrap((req) => {
  const block = get('SELECT * FROM sys_block WHERE id = ?', [req.params.id])
  assert(block, '区块不存在', 404)
  const { type, title, collection_name, config } = req.body || {}
  run('UPDATE sys_block SET type=?, title=?, collection_name=?, config=? WHERE id=?', [
    type ?? block.type,
    title ?? block.title,
    collection_name ?? block.collection_name,
    config === undefined ? block.config : JSON.stringify(config),
    block.id
  ])
  return { ok: true }
}))

app.delete('/api/blocks/:id', requireDesign, wrap((req) => {
  run('DELETE FROM sys_block WHERE id = ?', [req.params.id])
  return { ok: true }
}))

app.put('/api/pages/:id/blocks-order', requireDesign, wrap((req) => {
  const ids = req.body?.ids || []
  ids.forEach((id, i) => run('UPDATE sys_block SET sort=? WHERE id=?', [i + 1, id]))
  return { ok: true }
}))

/* --------------------------------- 数据 --------------------------------- */
app.get('/api/data/:name/options', wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  assertOptionsReadable(req.user, req.params.name)
  const labelField =
    req.query.labelField && getField(col.name, req.query.labelField)
      ? req.query.labelField
      : col.fields.find((f) => ['string', 'text', 'email'].includes(f.type))?.name || 'id'
  const labelCol = col.fields.some((f) => f.name === labelField) ? labelField : 'id'
  const { driverOf } = await import('./db.js')
  const drv = await driverOf(col.name)
  const rows = await drv.query(
    `SELECT ${drv.quote('id')} AS id, ${drv.quote(labelCol)} AS label FROM ${drv.quote(tableOf(col.name))} ORDER BY ${drv.quote('id')} DESC${drv.dialect === 'oracle' ? ' FETCH FIRST 500 ROWS ONLY' : ' LIMIT 500'}`
  )
  return rows.map((r) => ({ value: r.id ?? r.ID, label: r.label ?? r.LABEL ?? `#${r.id}` }))
}))

app.get('/api/data/:name/export', wrap(async (req, res) => {
  assert(canExport(req.user), '当前角色无权导出数据', 403)
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  assertCollectionVisible(req.user, req.params.name)
  let template = null
  if (req.query.templateId) {
    const t = get('SELECT * FROM sys_export_template WHERE id = ?', [req.query.templateId])
    template = t ? { ...t, config: parseJSON(t.config, {}) } : null
  }
  const csv = await exportRows(col.name, req.query, template)
  const fileName = template?.config?.fileName || `${col.name}-${Date.now()}`
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}.csv"`)
  res.send(csv)
}))

app.post('/api/data/:name/action', wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const { action, ids, recordId, payload } = req.body || {}
  assert(action, '缺少操作配置')
  assertActionAllowed(req.user, col.name, readActionCtx(req), action.type || 'noop')
  return runAction(col.name, action, { ids, recordId, payload })
}))

app.post('/api/data/:name/bulk-delete', requireWrite, wrap(async (req) => {
  assert(getCollection(req.params.name), '数据表不存在', 404)
  assertActionAllowed(req.user, req.params.name, readActionCtx(req), 'bulkDelete')
  const n = await deleteRecords(req.params.name, req.body?.ids || [])
  return { ok: true, affected: n }
}))

app.get('/api/data/:name', wrap(async (req) => {
  assert(getCollection(req.params.name), '数据表不存在', 404)
  assertCollectionVisible(req.user, req.params.name)
  return listRecords(req.params.name, req.query)
}))

app.get('/api/data/:name/:id', wrap(async (req) => {
  assert(getCollection(req.params.name), '数据表不存在', 404)
  assertCollectionVisible(req.user, req.params.name)
  const rec = await getRecord(req.params.name, Number(req.params.id))
  assert(rec, '记录不存在', 404)
  return rec
}))

app.post('/api/data/:name', requireWrite, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  assertActionAllowed(req.user, col.name, readActionCtx(req), 'create')
  const { errors, data } = await validateRecord(col.fields, req.body || {}, { collectionName: col.name })
  if (errors.length) {
    const e = new Error(errors.join('；'))
    e.status = 422
    throw e
  }
  return insertRecord(col.name, data, { actor: req.user?.name || '' })
}))

app.put('/api/data/:name/:id', requireWrite, wrap(async (req) => {
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  assertActionAllowed(req.user, col.name, readActionCtx(req), 'edit')
  assert(await getRecord(col.name, Number(req.params.id)), '记录不存在', 404)
  const { errors, data } = await validateRecord(col.fields, req.body || {}, {
    partial: true,
    id: Number(req.params.id),
    collectionName: col.name
  })
  if (errors.length) {
    const e = new Error(errors.join('；'))
    e.status = 422
    throw e
  }
  return updateRecord(col.name, Number(req.params.id), data, { actor: req.user?.name || '' })
}))

app.delete('/api/data/:name/:id', requireWrite, wrap(async (req) => {
  assert(getCollection(req.params.name), '数据表不存在', 404)
  assertActionAllowed(req.user, req.params.name, readActionCtx(req), 'delete')
  await deleteRecords(req.params.name, [Number(req.params.id)])
  return { ok: true }
}))

/* --------------------------------- 上传 --------------------------------- */
app.post('/api/upload', requireWrite, wrap((req) => {
  const { filename = 'file', data } = req.body || {}
  assert(data && typeof data === 'string', '缺少文件内容')
  const m = /^data:([^;]+);base64,(.+)$/.exec(data)
  assert(m, '文件格式不正确')
  const buf = Buffer.from(m[2], 'base64')
  assert(buf.length <= 8 * 1024 * 1024, '文件不能超过 8MB')
  const ext = (path.extname(filename) || '').toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin'
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf)
  return { ok: true, url: `/uploads/${name}`, name: filename, size: buf.length }
}))

/* ------------------------------ 导出模板 -------------------------------- */
app.get('/api/templates', wrap(() => all('SELECT * FROM sys_export_template ORDER BY id DESC').map((t) => ({ ...t, config: parseJSON(t.config, {}) }))))

app.post('/api/templates', requireDesign, wrap((req) => {
  const { name, collection_name, config = {} } = req.body || {}
  assert(name && collection_name, '请填写模板名称与数据表')
  const r = run('INSERT INTO sys_export_template (name,collection_name,config) VALUES (?,?,?)', [
    name,
    collection_name,
    JSON.stringify(config)
  ])
  return { ok: true, id: Number(r.lastInsertRowid) }
}))

app.put('/api/templates/:id', requireDesign, wrap((req) => {
  const t = get('SELECT * FROM sys_export_template WHERE id = ?', [req.params.id])
  assert(t, '模板不存在', 404)
  run('UPDATE sys_export_template SET name=?, collection_name=?, config=? WHERE id=?', [
    req.body.name ?? t.name,
    req.body.collection_name ?? t.collection_name,
    JSON.stringify(req.body.config ?? parseJSON(t.config, {})),
    t.id
  ])
  return { ok: true }
}))

app.delete('/api/templates/:id', requireDesign, wrap((req) => {
  run('DELETE FROM sys_export_template WHERE id = ?', [req.params.id])
  return { ok: true }
}))

/* -------------------------------- 分享 ---------------------------------- */
app.get('/api/shares', wrap(() => all(`
  SELECT s.*, p.title AS page_title FROM sys_share s
  LEFT JOIN sys_page p ON p.id = s.page_id ORDER BY s.id DESC
`).map((s) => ({ ...s, enabled: !!s.enabled, expired: s.expires_at ? new Date(s.expires_at.replace(' ', 'T')).getTime() < Date.now() : false }))))

app.post('/api/shares', requireWrite, wrap((req) => {
  const { page_id, hours = 24, expires_at: expiresAtInput } = req.body || {}
  const page = get('SELECT * FROM sys_page WHERE id = ?', [page_id])
  assert(page, '页面不存在', 404)
  const token = crypto.randomBytes(12).toString('hex')
  const expiresAt = expiresAtInput
    ? String(expiresAtInput).replace('T', ' ').slice(0, 19)
    : Number(hours) === 0
      ? null
      : localDateTime(new Date(Date.now() + Number(hours) * 3600 * 1000))
  const r = run('INSERT INTO sys_share (page_id,token,expires_at,created_by,enabled) VALUES (?,?,?,?,1)', [
    page.id,
    token,
    expiresAt,
    req.user.name
  ])
  return { ok: true, id: Number(r.lastInsertRowid), token, expires_at: expiresAt, url: `/s/${token}` }
}))

app.put('/api/shares/:id', requireWrite, wrap((req) => {
  const share = get('SELECT * FROM sys_share WHERE id = ?', [req.params.id])
  assert(share, '分享不存在', 404)
  const { hours, enabled, expires_at: expiresAtInput } = req.body || {}
  let expiresAt = share.expires_at
  if (expiresAtInput !== undefined) {
    expiresAt = expiresAtInput ? String(expiresAtInput).replace('T', ' ').slice(0, 19) : null
  } else if (hours !== undefined) {
    expiresAt = Number(hours) === 0 ? null : localDateTime(new Date(Date.now() + Number(hours) * 3600 * 1000))
  }
  run('UPDATE sys_share SET expires_at = ?, enabled = ? WHERE id = ?', [
    expiresAt,
    enabled === undefined ? share.enabled : enabled ? 1 : 0,
    share.id
  ])
  return { ok: true }
}))

app.delete('/api/shares/:id', requireWrite, wrap((req) => {
  run('DELETE FROM sys_share WHERE id = ?', [req.params.id])
  return { ok: true }
}))

/* -------------------------------- 自动化 -------------------------------- */
app.get('/api/flows', wrap(() => listFlows()))
app.get('/api/flows/logs', wrap((req) => listLogs(req.query.limit)))
app.get('/api/flows/fields/:collection', wrap((req) => flowFields(req.params.collection)))

app.post('/api/flows', requireWrite, wrap((req) => saveFlow(req.body)))
app.put('/api/flows/:id', requireWrite, wrap((req) => saveFlow(req.body, Number(req.params.id))))
app.delete('/api/flows/:id', requireWrite, wrap((req) => {
  deleteFlow(Number(req.params.id))
  return { ok: true }
}))
app.post('/api/flows/:id/run', requireWrite, wrap(async (req) => {
  const flow = getFlow(Number(req.params.id))
  assert(flow, '流程不存在', 404)
  let record = req.body?.record || null
  if (!record && req.body?.recordId && flow.collection_name) {
    record = await getRecord(flow.collection_name, Number(req.body.recordId))
  }
  return runFlow(flow, record, { manual: true })
}))

/* --------------------------------- 用户 --------------------------------- */
app.get('/api/users', requireAdmin, wrap(() => listUsers()))

app.post('/api/users', requireAdmin, wrap((req) => {
  const { username, password, name, role = 'viewer' } = req.body || {}
  assert(/^[a-zA-Z0-9_]{3,20}$/.test(username || ''), '用户名需 3-20 位字母数字下划线')
  assert((password || '').length >= 6, '密码至少 6 位')
  assert(getRole(role), '角色不存在')
  assert(!findUser(username), '用户名已存在')
  const r = run('INSERT INTO sys_user (username,password,name,role,status) VALUES (?,?,?,?,1)', [
    username,
    hashPassword(password),
    name || username,
    role
  ])
  return { ok: true, id: Number(r.lastInsertRowid) }
}))

app.put('/api/users/:id', requireAdmin, wrap((req) => {
  const u = get('SELECT * FROM sys_user WHERE id = ?', [req.params.id])
  assert(u, '用户不存在', 404)
  const { name, role, status, password } = req.body || {}
  if (role && !getRole(role)) {
    const e = new Error('角色不存在')
    e.status = 400
    throw e
  }
  // 不能把自己锁在门外
  if (u.id === req.user.id && status !== undefined && !status) {
    const e = new Error('不能停用当前登录账号，请用其他管理员账号操作')
    e.status = 400
    throw e
  }
  if (u.role === 'admin' && (status === false || (role && role !== 'admin'))) {
    const others = get(
      "SELECT COUNT(*) AS n FROM sys_user WHERE role = 'admin' AND status = 1 AND id <> ?",
      [u.id]
    )?.n
    assert(others > 0, '至少保留一个启用的管理员账号，否则将无法管理系统')
  }
  run('UPDATE sys_user SET name=?, role=?, status=? WHERE id=?', [
    name ?? u.name,
    role ?? u.role,
    status === undefined ? u.status : status ? 1 : 0,
    u.id
  ])
  if (password) {
    assert(password.length >= 6, '密码至少 6 位')
    run('UPDATE sys_user SET password=? WHERE id=?', [hashPassword(password), u.id])
  }
  return { ok: true }
}))

app.delete('/api/users/:id', requireAdmin, wrap((req) => {
  const u = get('SELECT * FROM sys_user WHERE id = ?', [req.params.id])
  assert(u, '用户不存在', 404)
  assert(u.id !== req.user.id, '不能删除当前登录账号')
  if (u.role === 'admin') {
    const admins = get("SELECT COUNT(*) AS n FROM sys_user WHERE role = 'admin'")?.n
    assert(admins > 1, '至少保留一个管理员账号')
  }
  run('DELETE FROM sys_user WHERE id = ?', [u.id])
  return { ok: true }
}))

/* -------------------------------- 角色 ---------------------------------- */
app.get('/api/roles', requireAdmin, wrap(() => listRoles()))

app.post('/api/roles', requireAdmin, wrap((req) => saveRole(req.body)))

app.put('/api/roles/:key', requireAdmin, wrap((req) => saveRole(req.body, req.params.key)))

app.delete('/api/roles/:key', requireAdmin, wrap((req) => {
  deleteRole(req.params.key)
  return { ok: true }
}))

/** 权限矩阵需要的目录：页面 → 区块 → 操作类型 */
app.get('/api/permissions/catalog', requireAdmin, wrap(() => {
  return all('SELECT * FROM sys_page ORDER BY sort, id').map((p) => {
    const blocks = all('SELECT * FROM sys_block WHERE page_id = ? ORDER BY sort, id', [p.id]).map((b) => {
      const cfg = parseJSON(b.config, {})
      const types = [...new Set((cfg.actions || []).map((a) => a.type))]
      return {
        id: b.id,
        title: b.title || b.type,
        type: b.type,
        collection: b.collection_name,
        actionTypes: types
      }
    })
    return { id: p.id, title: p.title, icon: p.icon, blocks }
  })
}))

/* -------------------------------- 设置 ---------------------------------- */
app.get('/api/settings', wrap(() => getSettings()))
app.put('/api/settings', requireAdmin, wrap((req) => saveSettings(req.body || {})))

/* -------------------------------- 备份 ---------------------------------- */
app.get('/api/backup/export', requireAdmin, wrap(async (req, res) => {
  const data = await exportAll()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="lowcode-backup-${Date.now()}.json"`)
  res.send(JSON.stringify(data, null, 2))
}))

app.post('/api/backup/import', requireAdmin, wrap(async (req) => {
  const payload = req.body?.data || req.body
  const result = await importAll(payload, { mode: req.body?.mode || 'replace' })
  return result
}))

/* ------------------------------ 系统信息 -------------------------------- */
function gitOutput(cmd) {
  try {
    return execSync(cmd, { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

app.get('/api/system/info', requireAdmin, wrap(() => ({
  version: pkg.version,
  name: pkg.name,
  node: process.version,
  platform: process.platform,
  dbFile: DB_FILE,
  uptime: Math.floor(process.uptime()),
  remote: gitOutput('git remote get-url origin'),
  branch: gitOutput('git rev-parse --abbrev-ref HEAD'),
  commit: gitOutput('git rev-parse --short HEAD'),
  repository: 'https://github.com/MIAOPANGCI/LowCode-Studio.git'
})))

app.get('/api/system/changelog', wrap(() => {
  const file = path.join(__dirname, '..', 'CHANGELOG.md')
  return { content: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '暂无更新日志' }
}))

app.get('/api/system/check-update', requireAdmin, wrap(async () => {
  const info = {
    current: pkg.version,
    repository: 'https://github.com/MIAOPANGCI/LowCode-Studio.git',
    commit: gitOutput('git rev-parse --short HEAD'),
    remoteCommit: '',
    behind: null,
    commits: []
  }
  try {
    const res = await fetch('https://api.github.com/repos/MIAOPANGCI/LowCode-Studio/commits?per_page=8', {
      headers: { 'User-Agent': 'LowCode-Studio', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(8000)
    })
    if (res.ok) {
      const list = await res.json()
      info.commits = (Array.isArray(list) ? list : []).map((c) => ({
        sha: c.sha?.slice(0, 7),
        message: c.commit?.message?.split('\n')[0],
        date: c.commit?.author?.date,
        author: c.commit?.author?.name
      }))
      info.remoteCommit = info.commits[0]?.sha || ''
      info.behind = info.commit && info.remoteCommit && info.commit !== info.remoteCommit
    } else {
      info.error = `GitHub 返回 ${res.status}`
    }
  } catch (e) {
    info.error = '无法访问 GitHub：' + e.message
  }
  return info
}))

app.post('/api/system/update', requireAdmin, wrap((req) => {
  assert(gitOutput('git rev-parse --is-inside-work-tree'), '当前目录不是 Git 仓库，无法执行更新。请先 git init 并关联远程仓库')
  const remote = gitOutput('git remote get-url origin')
  assert(remote, '未配置 origin 远程仓库')
  const output = []
  try {
    output.push(execSync('git pull --ff-only', { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 60000 }).trim())
    output.push(execSync('npm install --no-audit --no-fund', { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 180000 }).trim())
  } catch (e) {
    const err = new Error('更新失败：' + (e.stdout || e.message).slice(-500))
    err.status = 500
    throw err
  }
  return { ok: true, output: output.join('\n'), restart: true, message: '代码已更新，请重启服务（npm run build && npm start）' }
}))

/* -------------------------------- 静态资源 -------------------------------- */
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }))

const dist = path.join(__dirname, '..', 'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/^(?!\/api|\/uploads).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.use((err, req, res, next) => fail(res, err))

ensureDefaultRoles()
ensureDefaultUsers()
ensureAdminAlive()
try {
  await ensureSeed()
} catch (e) {
  console.error('[seed]', e.message)
}
// 老表补 created_by / updated_by（一次性，逐次启动检查）
for (const c of all('SELECT name FROM sys_collection')) {
  try {
    await ensureSystemColumns(c.name)
  } catch (e) {
    console.warn('[migrate]', c.name, e.message)
  }
}

startScheduler()

const PORT = process.env.PORT || 3001
app.listen(PORT, () => console.log(`[server] http://localhost:${PORT}`))

export { app }
