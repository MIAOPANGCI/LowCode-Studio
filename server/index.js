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
  fetchRows,
  resolveRelationValues,
  runAction
} from './data.js'
import { renderTemplateHTML } from './template.js'
import { buildXlsx } from './xlsx.js'
import {
  ooSettings,
  saveOoSettings,
  ooHealth,
  ooConvert,
  ooForcesave,
  buildEditorConfig,
  docKey,
  getTempFile,
  checkLinkSig,
  verifyJwt
} from './onlyoffice.js'
import {
  gridToXlsx,
  fillXlsx,
  ensureTemplateXlsx,
  storeTemplateXlsx,
  dropTemplateXlsx,
  templateXlsx,
  inspectXlsx,
  refitPrintArea,
  readTemplate
} from './template-xlsx.js'
import {
  saveFile,
  getFileByKey,
  fileStats,
  purgeOrphans,
  purgeUrls,
  migrateLegacyUploads,
  urlsOfRecord,
  FILE_TYPES
} from './files.js'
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
  scanTimeFlow,
  schedulerStatus,
  saveFlow,
  deleteFlow,
  listLogs,
  runFlow,
  matchConditions,
  startScheduler,
  flowFields
} from './flows.js'
import { testConnection } from './drivers.js'
import { ensureSeed } from './seed.js'
import {
  readServerConfig,
  writeServerConfig,
  listInterfaces,
  checkPort,
  accessUrls,
  isPrivateIp,
  isLoopback,
  promptServerConfig,
  DEFAULT_SERVER
} from './config.js'
import {
  operationLogger,
  recordOperation,
  clientIp,
  listOperationLogs,
  clearOperationLogs,
  operationSummary
} from './logs.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'))
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const app = express()
app.use(express.json({ limit: '80mb' }))

/* 未完成初始化时，只放行向导与健康检查，避免半配置状态被人使用 */
app.use((req, res, next) => {
  if (isServerConfigured()) return next()
  const p = req.path
  if (!p.startsWith('/api/')) return next()
  if (p.startsWith('/api/setup') || p === '/api/health' || p.startsWith('/api/public/')) return next()
  res.status(503).json({ error: '服务尚未完成初始化，请先打开 /setup 设置监听地址与端口' })
})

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

/** 自定义角色的「数据范围」：own = 只能看自己创建的记录（管理员不受限） */
function ownScopeOf(user) {
  if (!user || user.role === 'admin') return null
  const p = permsOf(user)
  if (p.dataScope !== 'own') return null
  // created_by 记的是姓名，用「用户名 + 姓名」两个值一起匹配，改名也能兜住
  return [user.username, user.name].filter(Boolean)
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
  loginPoints: ['32 种字段类型，含成员、进度与自动编号', '可视化联动规则，不用写表达式', '支持跨表自动化与只读分享链接'],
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

app.post('/api/auth/login', (req, res) => {
  const started = Date.now()
  const { username, password } = req.body || {}
  const name = String(username || '').trim()
  const log = (user, status, summary) =>
    recordOperation({
      req,
      user,
      status,
      durationMs: Date.now() - started,
      summary: summary || '登录系统'
    })

  try {
    const user = findUser(name)
    assert(user, '用户名或密码错误', 401)
    assert(user.status, '账号已被禁用，请联系管理员', 403)
    assert(verifyPassword(password || '', user.password), '用户名或密码错误', 401)
    run("UPDATE sys_user SET last_login = datetime('now','localtime') WHERE id = ?", [user.id])
    log(user, 200, `登录系统（${user.name || user.username}）`)
    res.json({
      token: signToken({ uid: user.id, role: user.role, name: user.name }),
      user: publicUser(user),
      menus: allowedMenus(user)
    })
  } catch (e) {
    // 账号不存在时也留痕，便于排查撞库
    const user = findUser(name)
    log(user || { username: name, name: '' }, e.status || 400, `登录失败（${name || '空用户名'}）`)
    fail(res, e)
  }
})

app.post('/api/auth/logout', wrap((req) => {
  recordOperation({ req, user: req.user, status: 200, durationMs: 0, summary: '退出登录' })
  return { ok: true }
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
  const col = getCollection(req.params.name)
  assert(col, '数据表不存在', 404)
  const format = String(req.query.format || '').toLowerCase()
  /* 分享页也能用 OnlyOffice 模板打印成 PDF */
  const shareTpl = req.query.templateId ? readTemplate(req.query.templateId) : null
  if (
    shareTpl &&
    shareTpl.collection_name === req.params.name &&
    (shareTpl.config?.layout === 'onlyoffice' || format === 'pdf')
  ) {
    {
      const t = shareTpl
      const source = templateXlsx(t) || (await gridToXlsx(t.config?.grid || {}, { title: t.name, fields: getFields(t.collection_name) }))
      const rows = await fetchRows(col.name, req.query, Math.min(Number(req.query.limit) || 1000, 5000))
      const filled = await fillXlsx(source, {
        collectionName: col.name,
        rows,
        layout: t.config?.onePerSheet ? 'sheet' : 'rows',
        title: t.name
      })
      if (format === 'pdf') {
        const pdf = await ooConvert(filled, { filetype: 'xlsx', outputtype: 'pdf', title: `${t.name}.xlsx` })
        res.setHeader('Content-Type', 'application/pdf')
        res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(t.name)}.pdf`)
        return res.send(pdf)
      }
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(t.name)}.xlsx`)
      return res.send(filled)
    }
  }
  if (format === 'xlsx') {
    const rows = await resolveRelationValues(col.name, col.fields, await fetchRows(col.name, req.query, 50000))
    const buf = await buildXlsx({ name: col.name, title: col.title }, rows, null)
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(col.name)}.xlsx"`)
    return res.send(buf)
  }
  const csv = await exportRows(req.params.name, req.query)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}.csv"`)
  res.send(csv)
}))

/* -------------------------------------------------------------------------- */
/*  首次启动：设置监听地址与端口                                               */
/* -------------------------------------------------------------------------- */
let serverConfigured = readServerConfig().configured
const isServerConfigured = () => serverConfigured
/** 当前真正在监听的地址，用于判断「端口被占用」是不是自己占的 */
let currentBind = { host: '', port: 0 }
const isSameBind = (host, port) =>
  currentBind.port === Number(port) && String(currentBind.host) === String(host)
let httpServer = null
let rebinding = false

function setupHtml() {
  return path.join(__dirname, 'setup.html')
}

/** 首次设置只允许内网/本机访问，避免公网被人抢占初始化 */
function setupAllowed(req) {
  const ip = clientIp(req)
  return isPrivateIp(ip) || isLoopback(ip)
}

app.get('/api/setup/info', (req, res) => {
  if (!setupAllowed(req)) return res.status(403).json({ error: '仅允许在本机或内网完成初始化' })
  const cfg = readServerConfig()
  res.json({
    configured: cfg.configured,
    host: cfg.host,
    port: cfg.port,
    version: pkg.version,
    platform: process.platform,
    interfaces: listInterfaces(),
    clientIp: clientIp(req),
    running: { host: currentBind.host, port: currentBind.port },
    occupied: currentBind.port !== cfg.port
  })
})

app.post('/api/setup/apply', wrap(async (req, res) => {
  if (!setupAllowed(req)) {
    const e = new Error('仅允许在本机或内网完成初始化')
    e.status = 403
    throw e
  }
  const cfg = readServerConfig()
  if (cfg.configured) {
    const e = new Error('服务已完成初始化，请用管理员账号在「系统设置 → 服务地址」修改')
    e.status = 403
    throw e
  }
  const host = String(req.body?.host || '0.0.0.0')
  const port = Number(req.body?.port)
  const allowedHosts = ['0.0.0.0', ...listInterfaces().map((i) => i.address)]
  assert(allowedHosts.includes(host), '监听地址必须是本机网卡之一')
  assert(Number.isInteger(port) && port >= 1 && port <= 65535, '端口需在 1–65535 之间')

  const same = isSameBind(host, port)
  if (!same) {
    const free = await checkPort(host, port)
    assert(free.ok, `无法监听 ${host}:${port} —— ${free.message}`)
  }

  const saved = writeServerConfig({ host, port })
  serverConfigured = true
  const urls = accessUrls(saved.host, saved.port)
  // 先把响应发回去，再切换监听，页面能看到结果
  res.json({ ok: true, host: saved.host, port: saved.port, urls, switched: !same })
  if (!same) setTimeout(() => rebind(saved.host, saved.port), 900)
}))

/** 已登录管理员随时可改（改完立即切换监听） */
app.get('/api/server/config', authRequired, requireAdmin, wrap(() => {
  const cfg = readServerConfig()
  return {
    host: cfg.host,
    port: cfg.port,
    updatedAt: cfg.updatedAt,
    interfaces: listInterfaces(),
    urls: accessUrls(cfg.host, cfg.port),
    running: { host: currentBind.host, port: currentBind.port },
    mismatch: currentBind.port !== cfg.port
  }
}))

app.put('/api/server/config', authRequired, requireAdmin, wrap(async (req, res) => {
  const cfg = readServerConfig()
  const host = String(req.body?.host || cfg.host)
  const port = Number(req.body?.port || cfg.port)
  const allowedHosts = ['0.0.0.0', ...listInterfaces().map((i) => i.address)]
  assert(allowedHosts.includes(host), '监听地址必须是本机网卡之一')
  assert(Number.isInteger(port) && port >= 1 && port <= 65535, '端口需在 1–65535 之间')
  const same = isSameBind(host, port)
  if (host !== cfg.host || port !== cfg.port) {
    if (!same) {
      const free = await checkPort(host, port)
      assert(free.ok, `无法监听 ${host}:${port} —— ${free.message}`)
    }
  }
  const saved = writeServerConfig({ host, port })
  recordOperation({
    req,
    user: req.user,
    status: 200,
    durationMs: 0,
    summary: `修改服务地址为 ${saved.host}:${saved.port}`
  })
  const urls = accessUrls(saved.host, saved.port)
  res.json({ ok: true, host: saved.host, port: saved.port, urls, switched: host !== cfg.host || port !== cfg.port })
  if (host !== cfg.host || port !== cfg.port) setTimeout(() => rebind(saved.host, saved.port), 700)
}))

/* 首次启动时，所有页面都导向初始化向导 */
app.get(/^\/(?!api|uploads|setup).*/, (req, res, next) => {
  if (serverConfigured) return next()
  res.sendFile(setupHtml())
})
app.get('/setup', (req, res) => {
  if (serverConfigured) return res.redirect('/')
  res.sendFile(setupHtml())
})

/* -------------------------------------------------------------------------- */
/*  附件读取（图片/附件存在库里，分享页、打印页也要能显示，故不走登录校验）     */
/* -------------------------------------------------------------------------- */
app.get('/api/file/:key', (req, res) => {
  const f = getFileByKey(String(req.params.key || ''))
  if (!f) return res.status(404).json({ error: '文件不存在或已被清理' })
  const buf = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data || [])
  const mime = f.mime || 'application/octet-stream'
  const download = String(req.query.dl || '') === '1'
  const inlineOk = /^image\/|^application\/pdf$|^text\/plain$/.test(mime)
  const name = encodeURIComponent(f.name || 'file')
  res.setHeader('Content-Type', mime)
  res.setHeader('Content-Length', buf.length)
  res.setHeader('Cache-Control', 'private, max-age=604800')
  res.setHeader(
    'Content-Disposition',
    `${download || !inlineOk ? 'attachment' : 'inline'}; filename*=UTF-8''${name}`
  )
  res.end(buf)
})

/* -------------------------------------------------------------------------- */
/*  OnlyOffice 回调 / 文档下载（文档服务器没有登录态，用签名校验）               */
/* -------------------------------------------------------------------------- */
app.get('/api/oo/tmp/:key', (req, res) => {
  const f = getTempFile(req.params.key)
  if (!f) return res.status(404).end()
  res.setHeader('Content-Type', f.mime)
  res.setHeader('Content-Length', f.buf.length)
  res.end(f.buf)
})

app.get('/api/oo/doc/:id', (req, res) => {
  const id = Number(req.params.id)
  const rev = Number(req.query.rev) || 0
  if (!checkLinkSig(`doc:${id}:${rev}`, req.query.sig)) return res.status(403).end()
  const tpl = readTemplate(id)
  if (!tpl) return res.status(404).end()
  const buf = templateXlsx(tpl) || null
  if (!buf) return res.status(404).end()
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Length', buf.length)
  res.end(buf)
})

app.post('/api/oo/callback', wrap(async (req, res) => {
  const id = Number(req.query.tpl)
  const rev = Number(req.query.rev) || 0
  assert(checkLinkSig(`cb:${id}:${rev}`, req.query.sig), '签名无效', 403)
  const body = req.body || {}
  /* 开了 JWT 的话，DS 会在 body 里带 token，或放在 Authorization 头 */
  const cfg = ooSettings()
  if (cfg.secret) {
    const raw = body.token || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (raw && !verifyJwt(raw, cfg.secret)) {
      res.json({ error: 1 })
      return
    }
  }
  const status = Number(body.status)
  /* 1=编辑中 4=无改动关闭 2=关闭待保存 6=强制保存 7=强制保存出错 */
  if (status === 2 || status === 6) {
    const src = body.url ? (String(body.url).startsWith('http') ? body.url : `${cfg.url}${body.url}`) : ''
    if (src) {
      const r = await fetch(src, { signal: AbortSignal.timeout(30000) })
      assert(r.ok, '下载文档失败', 502)
      const buf = Buffer.from(await r.arrayBuffer())
      const tpl = readTemplate(id)
      if (tpl) storeTemplateXlsx(tpl, buf, 'onlyoffice')
    }
  }
  res.json({ error: 0 })
}))

/* -------------------------------------------------------------------------- */
/*  以下接口都需要登录                                                         */
/* -------------------------------------------------------------------------- */
app.use('/api', authRequired)
// 注意：挂在 app 上而不是 '/api' 上，否则 req.path 会被去掉挂载前缀，判断不到 /api
app.use(operationLogger)

/* 成员字段的可选项：所有启用账号（任何登录用户都可读，只给 username/姓名） */
app.get('/api/options/users', wrap(() =>
  all("SELECT username, name, role FROM sys_user WHERE status = 1 ORDER BY id").map((u) => ({
    value: u.username,
    label: u.name || u.username,
    role: u.role
  }))
))

/* -------------------------------- 操作日志 -------------------------------- */
app.get('/api/logs/operations', requireAdmin, wrap((req) =>
  listOperationLogs({
    page: req.query.page,
    pageSize: req.query.pageSize,
    username: req.query.username || '',
    ip: req.query.ip || '',
    method: req.query.method || '',
    q: req.query.q || '',
    from: req.query.from || '',
    to: req.query.to || ''
  })
))

app.get('/api/logs/operations/summary', requireAdmin, wrap(() => operationSummary()))

app.get('/api/logs/operations/export', requireAdmin, wrap((req, res) => {
  const { rows } = listOperationLogs({ ...req.query, page: 1, pageSize: 200 })
  const head = ['时间', '账户', '姓名', '角色', 'IP', '方式', '操作', '路径', '状态码', '耗时(ms)']
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [head.join(',')]
    .concat(
      rows.map((r) =>
        [r.created_at, r.username, r.name, r.role, r.ip, r.method, r.summary, r.path, r.status, r.duration_ms]
          .map(esc)
          .join(',')
      )
    )
    .join('\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="operation-log.csv"')
  res.send('\ufeff' + csv)
}))

app.delete('/api/logs/operations', requireAdmin, wrap((req) => {
  clearOperationLogs(req.query.before)
  recordOperation({ req, user: req.user, status: 200, durationMs: 0, summary: '清空操作日志' })
  return { ok: true }
}))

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
      `INSERT INTO sys_field (collection_name,name,title,type,required,unique_flag,default_value,options,relation_target,relation_multiple,placeholder,rules,config,sort)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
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
        JSON.stringify(f.config || {}),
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
  /* 先把这一张表里所有图片/附件收起来，删完表再清文件 */
  let orphanUrls = []
  try {
    const fileFields = col.fields.filter((f) => FILE_TYPES.has(f.type))
    if (fileFields.length) {
      const rows = await fetchRows(col.name, {}, 50000)
      orphanUrls = rows.flatMap((r) => urlsOfRecord(col.fields, r))
    }
  } catch (e) {
    console.warn('[files] 回收附件失败：', e.message)
  }
  await dropPhysicalTable(col.name)
  run('DELETE FROM sys_field WHERE collection_name = ?', [col.name])
  run('DELETE FROM sys_block WHERE collection_name = ?', [col.name])
  run('DELETE FROM sys_collection WHERE name = ?', [col.name])
  if (orphanUrls.length) await purgeUrls(orphanUrls)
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
      options=?, relation_target=?, relation_multiple=?, placeholder=?, rules=?, config=? WHERE id=?`,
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
      JSON.stringify(f.config || {}),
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
  /* 字段删掉后，它引用的图片/附件也就没人用了 */
  let orphanUrls = []
  if (FILE_TYPES.has(f.type)) {
    try {
      const rows = await fetchRows(col.name, {}, 50000)
      orphanUrls = rows.flatMap((r) => urlsOfRecord([f], r))
    } catch (e) {
      console.warn('[files] 回收附件失败：', e.message)
    }
  }
  await dropPhysicalColumn(col.name, f.name)
  run('DELETE FROM sys_field WHERE id = ?', [f.id])
  if (orphanUrls.length) await purgeUrls(orphanUrls)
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
  const fileName = template?.config?.fileName || `${col.name}-${Date.now()}`
  const scopedQuery = { ...req.query, ownBy: ownScopeOf(req.user) }
  /* 列表里勾选后只导这几条：ids=1,2,3 */
  const idFilter = String(req.query.ids || '')
    .split(',')
    .map((x) => Number(x))
    .filter((x) => x > 0)
  const pickIds = (rows) => (idFilter.length ? rows.filter((r) => idFilter.includes(Number(r.id))) : rows)
  const format = String(req.query.format || '').toLowerCase()

  /* 版式模板（OnlyOffice / 老格子版式）：填数据 → 直接给 .xlsx 或 PDF */
  const layoutOf = template?.config?.layout
  const isLayoutTpl = ['onlyoffice', 'grid'].includes(layoutOf)
  if (isLayoutTpl && (format === 'xlsx' || format === 'pdf' || (layoutOf === 'onlyoffice' && !format))) {
    const buf = template.config?.layout === 'onlyoffice' ? templateXlsx(template) : null
    const source = buf || (await gridToXlsx(template.config?.grid || {}, { title: template.name, fields: getFields(template.collection_name) }))
    const rows = pickIds(await fetchRows(col.name, scopedQuery, Math.min(Number(req.query.limit) || 2000, 5000)))
    const filled = await fillXlsx(source, {
      collectionName: col.name,
      rows,
      layout: template.config?.onePerSheet ? 'sheet' : 'rows',
      title: template.name
    })
    if (format === 'pdf' || String(req.query.target || '') === 'pdf') {
      const pdf = await ooConvert(filled, { filetype: 'xlsx', outputtype: 'pdf', title: `${fileName}.xlsx` })
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader(
        'Content-Disposition',
        `${String(req.query.inline || '') === '1' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}.pdf`
      )
      return res.send(pdf)
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}.xlsx`)
    return res.send(filled)
  }

  // Excel 导出（.xlsx）：表头样式 + 列宽 + 冻结首行 + 筛选器
  if (format === 'xlsx') {
    const rows = await resolveRelationValues(col.name, col.fields, pickIds(await fetchRows(col.name, scopedQuery, 50000)))
    const buf = await buildXlsx({ name: col.name, title: col.title }, rows, template)
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}.xlsx"`)
    return res.send(buf)
  }
  if (template?.config?.layout === 'grid') {
    const rows = pickIds(await fetchRows(col.name, scopedQuery, 2000))
    const html = await renderTemplateHTML(template, col.name, rows)
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}.html"`)
    return res.send(html)
  }
  const csv = await exportRows(col.name, scopedQuery, template)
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
  return listRecords(req.params.name, { ...req.query, ownBy: ownScopeOf(req.user) })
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
  const MAX_UPLOAD_MB = 50
  assert(
    buf.length <= MAX_UPLOAD_MB * 1024 * 1024,
    `文件不能超过 ${MAX_UPLOAD_MB}MB（单个字段的限额在字段配置里设置）`
  )
  /* 直接入库：备份一个 .db 就是全部，删数据时也能跟着清理 */
  const saved = saveFile({
    name: filename,
    mime: m[1],
    buf,
    kind: 'upload',
    actor: req.user?.name || req.user?.username || ''
  })
  return { ok: true, ...saved }
}))

/* --------------------------- 附件占用与孤儿清理 --------------------------- */
app.get('/api/files/stats', requireAdmin, wrap(() => fileStats()))

app.post('/api/files/purge', requireAdmin, wrap(async () => {
  const res = await purgeOrphans()
  return {
    ok: true,
    ...res,
    message: `已清理 ${res.db + res.disk} 个没人引用的文件，释放 ${(res.bytes / 1024 / 1024).toFixed(1)}MB`
  }
}))

app.post('/api/files/migrate-legacy', requireAdmin, wrap(async () => {
  const res = await migrateLegacyUploads()
  return { ok: true, ...res, message: `已把 ${res.moved} 个历史文件迁入数据库` }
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

app.post('/api/templates/preview', wrap(async (req) => {
  const { collection_name, config, limit } = req.body || {}
  assert(getCollection(collection_name), '数据表不存在', 404)
  assertCollectionVisible(req.user, collection_name)
  assert(canExport(req.user), '当前角色无权预览导出内容', 403)
  const rows = await fetchRows(collection_name, {}, Math.min(Number(limit) || 5, 50))
  const html = await renderTemplateHTML({ name: config?.title || '预览', config: config || {} }, collection_name, rows)
  return { html }
}))

app.get('/api/templates/:id/preview', wrap(async (req, res) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  assert(canExport(req.user), '当前角色无权预览导出内容', 403)
  assertCollectionVisible(req.user, t.collection_name)
  const limit = Math.min(Number(req.query.limit) || 5, 50)
  if (t.config.layout === 'onlyoffice') {
    const pdf = await templatePdf(t, { limit })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"')
    return res.send(pdf)
  }
  assert(t.config.layout === 'grid', '只有版式模板支持打印预览')
  const rows = await fetchRows(t.collection_name, {}, limit)
  const html = await renderTemplateHTML(t, t.collection_name, rows)
  return { html }
}))

app.delete('/api/templates/:id', requireDesign, wrap((req) => {
  const t = readTemplate(req.params.id)
  if (t) dropTemplateXlsx(t)
  run('DELETE FROM sys_export_template WHERE id = ?', [req.params.id])
  return { ok: true }
}))

/* ---------------------------- OnlyOffice 服务配置 ---------------------------- */
app.get('/api/onlyoffice', requireAdmin, wrap(async () => {
  const cfg = ooSettings()
  const health = await ooHealth()
  return {
    url: cfg.url,
    publicBase: cfg.publicBase,
    publicBaseDefault: `http://127.0.0.1:${readServerConfig().port}`,
    enabled: cfg.enabled,
    hasSecret: !!cfg.secret,
    secretMask: cfg.secret ? `${cfg.secret.slice(0, 4)}****${cfg.secret.slice(-4)}` : '',
    reachable: health.ok,
    version: health.ok ? String(health.version || '').slice(0, 120) : '',
    error: health.ok ? '' : health.error || '连不上文档服务器'
  }
}))

app.put('/api/onlyoffice', requireAdmin, wrap((req) => {
  const { url, secret, publicBase, enabled } = req.body || {}
  const patch = { url, publicBase, enabled }
  /* 密钥留空且带了 hasSecret 表示不修改 */
  if (secret !== undefined && !(secret === '' && req.body.keepSecret)) patch.secret = secret
  const next = saveOoSettings(patch)
  return { ok: true, url: next.url, publicBase: next.publicBase, enabled: next.enabled, hasSecret: !!next.secret }
}))

app.post('/api/onlyoffice/test', requireAdmin, wrap(async (req) => {
  const cfg = ooSettings()
  const health = await ooHealth()
  if (!health.ok) return { ok: false, message: `连不上 ${cfg.url}：${health.error || '没有响应'}` }
  /* 再试一次转换，验证密钥对不对 */
  try {
    const wb = await gridToXlsx(
      { cols: 1, rows: [{ type: 'data', cells: ['OnlyOffice 连接测试'] }] },
      { title: 'test' }
    )
    const pdf = await ooConvert(wb, { filetype: 'xlsx', outputtype: 'pdf', title: 'test.xlsx' })
    return { ok: true, message: `连接正常（${String(health.version || '').slice(0, 60)}），转换测试通过（${(pdf.length / 1024).toFixed(0)}KB）`, version: health.version }
  } catch (e) {
    return { ok: false, message: `服务器在，但转换失败：${e.message}` }
  }
}))

/* ------------------------- 模板：OnlyOffice 设计 / 导出 ------------------------- */
app.get('/api/templates/:id/design', requireDesign, wrap(async (req) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  const cfg = ooSettings()
  assert(cfg.url, '还没配置 OnlyOffice 文档服务器地址', 400)
  await ensureTemplateXlsx(t, req.user?.name || '')
  const fresh = readTemplate(t.id)
  const { config, apiJs, key } = buildEditorConfig({
    templateId: fresh.id,
    rev: Number(fresh.xlsx_rev || 0),
    title: fresh.name,
    userName: req.user?.name || req.user?.username || '',
    mode: 'edit'
  })
  return { apiJs, config, key, rev: Number(fresh.xlsx_rev || 0) }
}))

/* 关闭编辑器时强制保存一次，避免最后一次改动没落盘 */
app.post('/api/templates/:id/oo/forcesave', requireDesign, wrap(async (req) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  const res = await ooForcesave(docKey(t.id, Number(t.xlsx_rev || 0)))
  return { ok: !!res.ok, error: res.error || '' }
}))

/* 导入自己在 Excel 里排好的 .xlsx 当模板 */
/* 按「真有内容」的范围重设打印区域（贴进来的模板常被撑成几十行空白） */
app.post('/api/templates/:id/refit-print-area', requireDesign, wrap(async (req) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  const buf = templateXlsx(t)
  assert(buf, '这个模板还没有设计内容', 400)
  const out = await refitPrintArea(buf)
  const saved = storeTemplateXlsx(t, out.buf, req.user?.name || '')
  return { ok: true, rev: saved.rev, area: out.area, before: out.before }
}))

app.post('/api/templates/:id/import-xlsx', requireDesign, wrap(async (req) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  const m = /^data:[^;]+;base64,(.+)$/.exec(req.body?.data || '')
  assert(m, '文件格式不正确')
  const buf = Buffer.from(m[1], 'base64')
  assert(buf.length <= 30 * 1024 * 1024, '模板文件不要超过 30MB')
  const info = await inspectXlsx(buf)
  const saved = storeTemplateXlsx(t, buf, req.user?.name || '')
  run('UPDATE sys_export_template SET config=? WHERE id=?', [
    JSON.stringify({ ...t.config, layout: 'onlyoffice' }),
    t.id
  ])
  return { ok: true, rev: saved.rev, sheets: info.sheets, sheet: info.sheet }
}))

/* 把老格子版式转成 Excel（转完就能在 OnlyOffice 里继续改） */
app.post('/api/templates/:id/convert-to-excel', requireDesign, wrap(async (req) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  const grid = t.config?.grid
  /* 只认格子版式数据；没有就别拿空模板把已有设计覆盖掉 */
  assert(grid?.rows?.length, '这个模板没有格子版式可以转换（新建的 Excel 版式直接设计就行）', 400)
  const buf = await gridToXlsx(grid, { title: t.name, fields: getFields(t.collection_name) })
  const saved = storeTemplateXlsx(t, buf, req.user?.name || '')
  const cfg = { ...t.config, layout: 'onlyoffice', onePerSheet: !!t.config.onePerSheet }
  run('UPDATE sys_export_template SET config=? WHERE id=?', [JSON.stringify(cfg), t.id])
  return { ok: true, rev: saved.rev }
}))

app.get('/api/templates/:id/file', requireDesign, wrap(async (req, res) => {
  const t = readTemplate(req.params.id)
  assert(t, '模板不存在', 404)
  const buf = templateXlsx(t)
  assert(buf, '这个模板还没有 Excel 文件', 404)
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(t.name || 'template')}.xlsx`)
  res.send(buf)
}))

/** 用模板 + 数据出 PDF（预览、打印、导出共用） */
async function templatePdf(template, { limit = 200, query = {} } = {}) {
  const cfg = ooSettings()
  assert(cfg.enabled, 'OnlyOffice 未启用', 400)
  const buf = templateXlsx(template)
  assert(buf, '模板还没有设计内容，请先在 OnlyOffice 里保存一次', 400)
  const rows = await fetchRows(template.collection_name, query, Math.min(Number(limit) || 200, 5000))
  const filled = await fillXlsx(buf, {
    collectionName: template.collection_name,
    rows,
    layout: template.config?.onePerSheet ? 'sheet' : 'rows',
    title: template.name
  })
  return ooConvert(filled, { filetype: 'xlsx', outputtype: 'pdf', title: `${template.name}.xlsx` })
}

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
app.get('/api/flows', wrap(() => {
  const scan = schedulerStatus()
  return listFlows().map((f) => ({
    ...f,
    last_scan_at: scan[f.id] ? new Date(scan[f.id]).toISOString() : null
  }))
}))
app.get('/api/flows/logs', wrap((req) => listLogs(req.query.limit)))
app.get('/api/flows/fields/:collection', wrap((req) => flowFields(req.params.collection)))

app.post('/api/flows', requireWrite, wrap((req) => saveFlow(req.body)))
app.put('/api/flows/:id', requireWrite, wrap((req) => saveFlow(req.body, Number(req.params.id))))
app.delete('/api/flows/:id', requireWrite, wrap((req) => {
  deleteFlow(Number(req.params.id))
  return { ok: true }
}))
app.post('/api/flows/:id/scan', requireWrite, wrap(async (req) => {
  const flow = getFlow(Number(req.params.id))
  assert(flow, '流程不存在', 404)
  assert(flow.event === 'timeReached', '只有「时间字段到达」的流程支持立即检查')
  const affected = await scanTimeFlow(flow)
  return { ok: true, affected, message: affected ? `已处理 ${affected} 条到期的记录` : '没有新的到期记录' }
}))

app.post('/api/flows/:id/run', requireWrite, wrap(async (req) => {
  const flow = getFlow(Number(req.params.id))
  assert(flow, '流程不存在', 404)

  let record = req.body?.record || null
  if (!record && req.body?.recordId && flow.collection_name) {
    record = await getRecord(flow.collection_name, Number(req.body.recordId))
  }

  // 测试运行：没指定记录时，自动拿一条真正满足触发条件的记录来跑
  let picked = ''
  if (!record && flow.collection_name) {
    const rows = await fetchRows(flow.collection_name, {}, Number(req.body?.limit) || 200)
    for (const r of rows) {
      if (await matchConditions(flow.condition, r)) {
        record = r
        picked = r.title || r.name || `#${r.id}`
        break
      }
    }
  }

  if (!record) {
    return {
      ok: false,
      skipped: true,
      message: '没有找到满足触发条件的记录：可以先造一条符合条件的数据，或在「测试运行」里换一条记录'
    }
  }

  const res = await runFlow(flow, record, { manual: true })
  return {
    ...res,
    record_id: record.id,
    record_label: picked || record.title || `#${record.id}`,
    message: `${res.message || '执行完成'}（用记录「${picked || record.title || '#' + record.id}」试跑）`
  }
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
/* 老页面的表格工具栏补一个「打印」按钮（放在导出旁边） */
for (const b of all("SELECT * FROM sys_block WHERE type = 'table'")) {
  try {
    const cfg = parseJSON(b.config, {})
    const acts = Array.isArray(cfg.actions) ? cfg.actions : []
    if (!acts.length || !acts.some((a) => a.type === 'export')) continue
    const needs = []
    if (!acts.some((a) => a.type === 'print')) needs.push({ key: 'print', title: '打印', type: 'print', scope: 'toolbar', icon: 'Printer' })
    if (!acts.some((a) => a.type === 'exportAll')) needs.push({ key: 'exportAll', title: '全部导出', type: 'exportAll', scope: 'toolbar', icon: 'Download' })
    if (!acts.some((a) => a.type === 'printAll')) needs.push({ key: 'printAll', title: '全部打印', type: 'printAll', scope: 'toolbar', icon: 'Printer' })
    if (!needs.length) continue
    const base = acts.findIndex((a) => a.type === 'print')
    const idx = base >= 0 ? base : acts.findIndex((a) => a.type === 'export')
    acts.splice(idx + 1, 0, ...needs)
    run('UPDATE sys_block SET config=? WHERE id=?', [JSON.stringify({ ...cfg, actions: acts }), b.id])
  } catch {
    /* 单个区块坏了不影响启动 */
  }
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

/** 尝试监听一次，失败直接抛出（EADDRINUSE 表示端口被占） */
function tryListen(host, port) {
  return new Promise((resolve, reject) => {
    const srv = app.listen(port, host)
    srv.once('listening', () => resolve(srv))
    srv.once('error', (e) => {
      srv.removeAllListeners()
      try {
        srv.close()
      } catch {}
      reject(e)
    })
  })
}

/**
 * 端口被占用时自动往后找可用端口（3001 → 3002 → …，最多 20 个），
 * 全都不行就让系统随机分配，保证一定能起来，再让用户在界面里改端口。
 */
async function listenWithFallback(host, wantPort, tries = 20) {
  const startPort = Number(wantPort) || DEFAULT_SERVER.port
  for (let i = 0; i < tries; i++) {
    const port = startPort + i
    if (port > 65535) break
    try {
      const srv = await tryListen(host, port)
      return { srv, port, fallback: port !== startPort, startPort }
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e
      console.warn(`[server] 端口 ${port} 已被占用，尝试 ${port + 1} …`)
    }
  }
  const srv = await tryListen(host, 0)
  return { srv, port: srv.address().port, fallback: true, startPort }
}

function logFallback(running, host) {
  const urls = accessUrls(host, running.port)
  console.warn('')
  console.warn(`  ⚠ 端口 ${running.startPort} 已被其他程序占用，服务临时跑在 ${running.port}`)
  for (const u of urls) console.warn(`  可用地址：${u}`)
  if (serverConfigured) {
    console.warn('  请打开「系统设置 → 服务地址」改成可用端口，或关掉占用该端口的程序后重启')
  } else {
    console.warn(`  请打开 ${urls[0]}/setup 完成初始化，端口可以直接填 ${running.port}`)
  }
  console.warn('')
}

/** 切换监听：先关旧的，再按新地址起；新地址起不来就退回原地址，避免服务变砖 */
let rebindChain = Promise.resolve()
function rebind(host, port) {
  rebindChain = rebindChain.then(async () => {
    const prev = { ...currentBind }
    console.log(`[server] 切换监听 ${prev.host}:${prev.port} → ${host}:${port}`)
    if (httpServer) {
      await new Promise((resolve) => {
        const done = () => resolve()
        const timer = setTimeout(done, 2000)
        httpServer.close(() => {
          clearTimeout(timer)
          done()
        })
        // 长连接会拖住 close，主动掐掉
        httpServer.closeAllConnections?.()
      })
    }
    try {
      httpServer = await tryListen(host, port)
      currentBind = { host, port: Number(port) }
      for (const u of accessUrls(host, port)) console.log(`[server] 可访问 ${u}`)
    } catch (e) {
      console.error(`[server] 切换到 ${host}:${port} 失败：${e.message}`)
      try {
        httpServer = await tryListen(prev.host || host, prev.port || port)
        currentBind = { ...prev }
        console.warn(`[server] 已退回原地址 ${prev.host}:${prev.port}`)
      } catch (e2) {
        console.error('[server] 退回原地址也失败，请重启服务：', e2.message)
      }
    }
  })
  return rebindChain
}

let bootConfig = readServerConfig()

/* 首次启动：终端里先问清地址与端口，配置完再启动监听。
   非交互环境（pm2 / docker / 无 TTY）跳过，改用网页向导。 */
const interactiveFirstRun =
  !bootConfig.configured &&
  (process.stdin.isTTY || process.env.LC_FORCE_PROMPT === '1') &&
  !process.env.HOST &&
  !process.env.PORT

if (interactiveFirstRun) {
  const picked = await promptServerConfig()
  if (picked) {
    bootConfig = writeServerConfig(picked)
    serverConfigured = true
  }
}

const PORT = Number(process.env.PORT) || bootConfig.port || DEFAULT_SERVER.port
const HOST = process.env.HOST || bootConfig.host || DEFAULT_SERVER.host

if (process.env.HOST || process.env.PORT) {
  console.log(`[server] 使用环境变量指定地址 ${HOST}:${PORT}（优先级高于 data/server.json）`)
}

const running = await listenWithFallback(HOST, PORT)
httpServer = running.srv
currentBind = { host: HOST, port: running.port }

if (running.fallback) {
  logFallback(running, HOST)
} else {
  const urls = accessUrls(HOST, running.port)
  for (const u of urls) console.log(`[server] 可访问 ${u}`)
  if (!serverConfigured) {
    console.log('')
    console.log('  首次启动：请打开浏览器完成初始化')
    console.log(`  ${urls[0]}/setup`)
    console.log('  设置完成后会立即按新地址监听，本次设置会写入 data/server.json')
    console.log('')
  }
}

export { app }
