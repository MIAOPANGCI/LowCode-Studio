import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getDriver } from './drivers.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = path.join(__dirname, '..', 'data')
export const DB_FILE = path.join(DATA_DIR, 'lowcode.db')
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })

export const db = new DatabaseSync(DB_FILE)
db.exec('PRAGMA journal_mode = WAL')
db.exec('PRAGMA foreign_keys = ON')

/* -------------------------------------------------------------------------- */
/*  元数据表（固定存 SQLite，业务数据可放外部数据源）                          */
/* -------------------------------------------------------------------------- */

db.exec(`
CREATE TABLE IF NOT EXISTS sys_datasource (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT UNIQUE NOT NULL,
  title      TEXT NOT NULL,
  type       TEXT NOT NULL DEFAULT 'sqlite',
  config     TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_collection (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  name         TEXT UNIQUE NOT NULL,
  title        TEXT NOT NULL,
  description  TEXT DEFAULT '',
  icon         TEXT DEFAULT 'Grid',
  sort         INTEGER DEFAULT 0,
  created_at   TEXT DEFAULT (datetime('now','localtime')),
  updated_at   TEXT
);

CREATE TABLE IF NOT EXISTS sys_field (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  collection_name   TEXT NOT NULL,
  name              TEXT NOT NULL,
  title             TEXT NOT NULL,
  type              TEXT NOT NULL DEFAULT 'string',
  required          INTEGER DEFAULT 0,
  unique_flag       INTEGER DEFAULT 0,
  default_value     TEXT DEFAULT '',
  options           TEXT DEFAULT '[]',
  relation_target   TEXT DEFAULT '',
  relation_multiple INTEGER DEFAULT 0,
  placeholder       TEXT DEFAULT '',
  rules             TEXT DEFAULT '{}',
  config            TEXT DEFAULT '{}',
  sort              INTEGER DEFAULT 0,
  UNIQUE(collection_name, name)
);

CREATE TABLE IF NOT EXISTS sys_page (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  title      TEXT NOT NULL,
  icon       TEXT DEFAULT 'Document',
  sort       INTEGER DEFAULT 0,
  is_home    INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_block (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id         INTEGER NOT NULL,
  type            TEXT NOT NULL DEFAULT 'table',
  title           TEXT DEFAULT '',
  collection_name TEXT DEFAULT '',
  config          TEXT DEFAULT '{}',
  sort            INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sys_user (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  username    TEXT UNIQUE NOT NULL,
  password    TEXT NOT NULL,
  name        TEXT NOT NULL,
  role        TEXT NOT NULL DEFAULT 'viewer',
  status      INTEGER DEFAULT 1,
  created_at  TEXT DEFAULT (datetime('now','localtime')),
  last_login  TEXT
);

CREATE TABLE IF NOT EXISTS sys_role (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  key         TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_system   INTEGER DEFAULT 0,
  perms       TEXT DEFAULT '{}',
  created_at  TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_setting (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sys_share (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  page_id     INTEGER NOT NULL,
  token       TEXT UNIQUE NOT NULL,
  expires_at  TEXT,
  created_by  TEXT,
  enabled     INTEGER DEFAULT 1,
  created_at  TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_export_template (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  collection_name TEXT NOT NULL,
  config          TEXT DEFAULT '{}',
  created_at      TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_file (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  file_key   TEXT UNIQUE NOT NULL,
  name       TEXT DEFAULT '',
  mime       TEXT DEFAULT 'application/octet-stream',
  size       INTEGER DEFAULT 0,
  data       BLOB,
  kind       TEXT DEFAULT 'upload',
  created_by TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_file_kind ON sys_file(kind);

CREATE TABLE IF NOT EXISTS sys_flow (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  name             TEXT NOT NULL,
  collection_name  TEXT NOT NULL,
  event            TEXT NOT NULL DEFAULT 'created',
  condition        TEXT DEFAULT '{}',
  actions          TEXT DEFAULT '[]',
  schedule_minutes INTEGER DEFAULT 0,
  enabled          INTEGER DEFAULT 1,
  last_run         TEXT,
  created_at       TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_flow_hit (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  flow_id    INTEGER NOT NULL,
  record_id  INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_flow_hit ON sys_flow_hit(flow_id, record_id);

CREATE TABLE IF NOT EXISTS sys_flow_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  flow_id    INTEGER,
  flow_name  TEXT,
  status     TEXT,
  message    TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sys_operation_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER,
  username    TEXT DEFAULT '',
  name        TEXT DEFAULT '',
  role        TEXT DEFAULT '',
  ip          TEXT DEFAULT '',
  method      TEXT DEFAULT '',
  path        TEXT DEFAULT '',
  summary     TEXT DEFAULT '',
  status      INTEGER DEFAULT 200,
  duration_ms INTEGER DEFAULT 0,
  ua          TEXT DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_oplog_time ON sys_operation_log(created_at);
CREATE INDEX IF NOT EXISTS idx_oplog_user ON sys_operation_log(username);

CREATE TABLE IF NOT EXISTS sys_version (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  version    TEXT,
  note       TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
);
`)

/* 兼容旧库的增量迁移 */
function ensureColumn(table, column, ddl) {
  try {
    const cols = db.prepare(`PRAGMA table_info("${table}")`).all().map((c) => c.name)
    if (!cols.includes(column)) db.exec(`ALTER TABLE "${table}" ADD COLUMN ${ddl}`)
  } catch (e) {
    console.warn('[migrate]', table, column, e.message)
  }
}
ensureColumn('sys_collection', 'datasource', 'datasource TEXT DEFAULT \'default\'')
ensureColumn('sys_field', 'config', "config TEXT DEFAULT '{}'")
/* 导出模板：OnlyOffice 在线设计产出的 .xlsx（存 sys_file，按 key 引用） */
ensureColumn('sys_export_template', 'xlsx_key', "xlsx_key TEXT DEFAULT ''")
ensureColumn('sys_export_template', 'xlsx_rev', 'xlsx_rev INTEGER DEFAULT 0')
ensureColumn('sys_export_template', 'xlsx_at', 'xlsx_at TEXT')

/* -------------------------------------------------------------------------- */
/*  字段类型                                                                   */
/* -------------------------------------------------------------------------- */

export const FIELD_TYPES = {
  string: { sql: 'TEXT', label: '单行文本', icon: 'EditPen' },
  text: { sql: 'TEXT', label: '多行文本', icon: 'Document' },
  number: { sql: 'REAL', label: '数字', icon: 'Odometer' },
  integer: { sql: 'INTEGER', label: '整数', icon: 'Sort' },
  money: { sql: 'REAL', label: '金额', icon: 'Money' },
  percent: { sql: 'REAL', label: '百分比', icon: 'PieChart' },
  boolean: { sql: 'INTEGER', label: '开关', icon: 'Switch' },
  date: { sql: 'TEXT', label: '日期', icon: 'Calendar' },
  datetime: { sql: 'TEXT', label: '日期时间', icon: 'Clock' },
  select: { sql: 'TEXT', label: '单选', icon: 'Select' },
  multiselect: { sql: 'TEXT', label: '多选', icon: 'Operation' },
  json: { sql: 'TEXT', label: 'JSON', icon: 'DataLine' },
  email: { sql: 'TEXT', label: '邮箱', icon: 'Message' },
  url: { sql: 'TEXT', label: '链接', icon: 'Link' },
  relation: { sql: 'TEXT', label: '关联记录', icon: 'Connection' },
  image: { sql: 'TEXT', label: '图片', icon: 'Picture' },
  file: { sql: 'TEXT', label: '附件', icon: 'Files' },
  color: { sql: 'TEXT', label: '颜色', icon: 'Brush' },
  rating: { sql: 'INTEGER', label: '评分', icon: 'Star' },
  phone: { sql: 'TEXT', label: '手机号', icon: 'Iphone' },
  richtext: { sql: 'TEXT', label: '富文本', icon: 'Reading' },
  progress: { sql: 'INTEGER', label: '进度', icon: 'TrendCharts' },
  duration: { sql: 'INTEGER', label: '时长', icon: 'Timer' },
  user: { sql: 'TEXT', label: '成员', icon: 'UserFilled' },
  users: { sql: 'TEXT', label: '成员（多选）', icon: 'Avatar' },
  location: { sql: 'TEXT', label: '地理位置', icon: 'Location' },
  /* 自动编号：新增时由平台生成，不可手填；可自定义列名与前缀 */
  auto_number: { sql: 'TEXT', label: '自动编号', icon: 'Ticket', system: true },
  /* 系统自动字段：由平台写入，不可手填 */
  created_at: { sql: 'TEXT', label: '创建时间', icon: 'Clock', auto: true },
  updated_at: { sql: 'TEXT', label: '更新时间', icon: 'Refresh', auto: true },
  created_by: { sql: 'TEXT', label: '创建人', icon: 'User', auto: true },
  updated_by: { sql: 'TEXT', label: '更新人', icon: 'EditPen', auto: true },
  /* 自动取值：按条件从关联记录 copy 一个字段 */
  lookup: { sql: 'TEXT', label: '自动取值', icon: 'MagicStick' }
}

/** 自动字段物理列名（与建表语句里的系统列一致，不重复建列） */
export const AUTO_COLUMNS = {
  created_at: 'created_at',
  updated_at: 'updated_at',
  created_by: 'created_by',
  updated_by: 'updated_by'
}
export const isAutoType = (t) => !!FIELD_TYPES[t]?.auto

/** 由平台填充、不需要（也不能）手填的字段：必填校验要跳过 */
export const PLATFORM_FILLED = new Set([
  'auto_number',
  'lookup',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by'
])

export const JSON_TYPES = new Set(['multiselect', 'json', 'file', 'users'])
export const NUMERIC_TYPES = new Set(['number', 'money', 'percent', 'integer', 'rating', 'progress', 'duration'])

/* -------------------------------------------------------------------------- */
/*  基础工具                                                                   */
/* -------------------------------------------------------------------------- */

export const quote = (id) => '"' + String(id).replace(/"/g, '""') + '"'
export const tableOf = (name) => `t_${name}`
export const isValidName = (n) => /^[a-z][a-z0-9_]{1,40}$/.test(n || '')

export const all = (sql, params = []) => db.prepare(sql).all(...params)
export const get = (sql, params = []) => db.prepare(sql).get(...params)
export const run = (sql, params = []) => db.prepare(sql).run(...params)

export function parseJSON(v, fallback) {
  if (v === null || v === undefined || v === '') return fallback
  if (typeof v === 'object') return v
  try {
    return JSON.parse(v)
  } catch {
    return fallback
  }
}

/* -------------------------------------------------------------------------- */
/*  数据源                                                                     */
/* -------------------------------------------------------------------------- */

export function listDatasources() {
  return all('SELECT * FROM sys_datasource ORDER BY id').map((d) => ({
    ...d,
    config: parseJSON(d.config, {})
  }))
}

export function getDatasource(name) {
  const ds = get('SELECT * FROM sys_datasource WHERE name = ?', [name || 'default'])
  if (!ds) return { name: 'default', type: 'sqlite', config: { file: DB_FILE } }
  return { ...ds, config: parseJSON(ds.config, {}) }
}

/** 取得集合所属数据源的驱动 */
export async function driverOf(collectionName) {
  const col = get('SELECT datasource FROM sys_collection WHERE name = ?', [collectionName])
  const ds = getDatasource(col?.datasource || 'default')
  return getDriver({ type: ds.type, config: ds.config }, DB_FILE)
}

/* -------------------------------------------------------------------------- */
/*  集合 / 字段（元数据读取是同步的，物理操作是异步的）                        */
/* -------------------------------------------------------------------------- */

export function getFields(collectionName) {
  return all('SELECT * FROM sys_field WHERE collection_name = ? ORDER BY sort, id', [
    collectionName
  ]).map((f) => ({
    ...f,
    required: !!f.required,
    unique_flag: !!f.unique_flag,
    relation_multiple: !!f.relation_multiple,
    options: parseJSON(f.options, []),
    rules: parseJSON(f.rules, {}),
    config: parseJSON(f.config, {})
  }))
}

export function getField(collectionName, fieldName) {
  return getFields(collectionName).find((f) => f.name === fieldName) || null
}

export function getCollection(name) {
  const col = get('SELECT * FROM sys_collection WHERE name = ?', [name])
  if (!col) return null
  col.fields = getFields(name)
  return col
}

export async function countRecords(name) {
  try {
    const drv = await driverOf(name)
    const row = await drv.one(`SELECT COUNT(*) AS n FROM ${drv.quote(tableOf(name))}`)
    return Number(Object.values(row || {})[0] || 0)
  } catch {
    return 0
  }
}

export async function listCollections() {
  const rows = all(`
    SELECT c.*, (SELECT COUNT(*) FROM sys_field f WHERE f.collection_name = c.name) AS field_count
    FROM sys_collection c ORDER BY c.sort, c.id
  `)
  const out = []
  for (const c of rows) out.push({ ...c, record_count: await countRecords(c.name) })
  return out
}

/* -------------------------------------------------------------------------- */
/*  物理表结构                                                                 */
/* -------------------------------------------------------------------------- */

export async function createPhysicalTable(collectionName) {
  const drv = await driverOf(collectionName)
  try {
    await drv.exec(drv.ddl.create(tableOf(collectionName)))
  } catch (e) {
    console.warn('[create table]', e.message)
  }
  await ensureSystemColumns(collectionName)
}

/** 老表补 created_by / updated_by 列 */
export async function ensureSystemColumns(collectionName) {
  const drv = await driverOf(collectionName)
  const table = tableOf(collectionName)
  try {
    const cols = (await drv.columns(table)).map((c) => String(c).toLowerCase())
    for (const col of ['created_by', 'updated_by']) {
      if (!cols.includes(col)) await drv.exec(drv.ddl.add(table, { name: col, type: 'string' }))
    }
  } catch (e) {
    console.warn('[system columns]', e.message)
  }
}

export async function addPhysicalColumn(collectionName, field) {
  if (isAutoType(field.type)) {
    await ensureSystemColumns(collectionName)
    return
  }
  const drv = await driverOf(collectionName)
  const table = tableOf(collectionName)
  const cols = await drv.columns(table)
  if (cols.map((c) => String(c).toLowerCase()).includes(String(field.name).toLowerCase())) return
  await drv.exec(drv.ddl.add(table, field))
  if (field.unique_flag) {
    try {
      await drv.exec(drv.ddl.index(table, `ux_${collectionName}_${field.name}`, field.name))
    } catch (e) {
      console.warn('[unique index]', e.message)
    }
  }
}

export async function dropPhysicalColumn(collectionName, fieldName) {
  const drv = await driverOf(collectionName)
  try {
    await drv.exec(drv.ddl.drop(tableOf(collectionName), fieldName))
  } catch (e) {
    console.warn('[drop column]', e.message)
  }
}

export async function renamePhysicalColumn(collectionName, from, to) {
  const drv = await driverOf(collectionName)
  await drv.exec(drv.ddl.rename(tableOf(collectionName), from, to))
}

export async function dropPhysicalTable(collectionName) {
  const drv = await driverOf(collectionName)
  await drv.exec(`DROP TABLE IF EXISTS ${drv.quote(tableOf(collectionName))}`)
}

/* -------------------------------------------------------------------------- */
/*  值转换                                                                     */
/* -------------------------------------------------------------------------- */

/** 字段配置的小数位（0-6），number/money/percent 生效 */
export function precisionOf(field) {
  const cfg = typeof field?.config === 'string' ? (() => { try { return JSON.parse(field.config) } catch { return {} } })() : field?.config || {}
  const n = Number(cfg.precision)
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : null
}

/** 按小数位四舍五入，避免 18.600000000000001 这种浮点脏值 */
export function roundTo(value, digits) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  if (digits === null || digits === undefined) return num
  const factor = Math.pow(10, digits)
  return Math.round(num * factor) / factor
}

export function toDbValue(field, value) {
  if (value === undefined) return undefined
  if (value === null || value === '') {
    if (field.type === 'boolean') return 0
    if (JSON_TYPES.has(field.type)) return null
    if (field.type === 'relation' && field.relation_multiple) return null
    return null
  }
  switch (field.type) {
    case 'boolean':
      return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0
    case 'number':
    case 'money':
    case 'percent':
      return Number.isFinite(Number(value)) ? roundTo(value, precisionOf(field)) : null
    case 'integer':
    case 'rating':
    case 'duration':
      return Number.isFinite(Number(value)) ? Math.trunc(Number(value)) : null
    case 'progress':
      return Number.isFinite(Number(value)) ? Math.min(100, Math.max(0, Math.trunc(Number(value)))) : null
    case 'multiselect':
    case 'json':
    case 'file':
    case 'users':
      return JSON.stringify(value)
    case 'image': {
      // 图片支持多张：统一存 JSON 数组，兼容只传一张字符串的老数据
      const arr = Array.isArray(value) ? value : value ? [String(value)] : []
      return JSON.stringify(arr.filter(Boolean))
    }
    case 'relation':
      return field.relation_multiple
        ? JSON.stringify(Array.isArray(value) ? value : [value])
        : String(value)
    default:
      return String(value)
  }
}

export function fromDbValue(field, value) {
  if (value === null || value === undefined) {
    if (field.type === 'boolean') return false
    if (field.type === 'file') return []
    if (field.type === 'image') return []
    if (field.type === 'multiselect' || field.type === 'json' || field.type === 'users') return []
    if (field.type === 'relation' && field.relation_multiple) return []
    if (field.type === 'rating' || field.type === 'progress' || field.type === 'duration') return 0
    return ''
  }
  switch (field.type) {
    case 'boolean':
      return !!Number(value)
    case 'multiselect':
    case 'json':
    case 'file':
    case 'users':
      return parseJSON(value, [])
    case 'image': {
      /* 多图：JSON 数组；兼容历史单张路径（"/uploads/x.png"）与旧 JSON 字符串 */
      if (Array.isArray(value)) return value.filter(Boolean)
      if (typeof value !== 'string') return value ? [value] : []
      const raw = value.trim()
      if (!raw) return []
      if (raw.startsWith('[')) {
        const arr = parseJSON(raw, [])
        return (Array.isArray(arr) ? arr : []).map((x) => (x && typeof x === 'object' ? x.url : x)).filter(Boolean)
      }
      if (raw.startsWith('"')) {
        try {
          const one = JSON.parse(raw)
          return one ? [one] : []
        } catch {
          return [raw]
        }
      }
      return [raw]
    }
    case 'relation':
      return field.relation_multiple ? parseJSON(value, []) : value
    case 'rating':
    case 'progress':
    case 'duration':
      return Number(value)
    default:
      return value
  }
}

export function serializeRow(fields, row) {
  if (!row) return null
  const out = {
    id: row.id,
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by: row.created_by ?? '',
    updated_by: row.updated_by ?? ''
  }
  for (const f of fields) out[f.name] = fromDbValue(f, row[f.name])
  return out
}

/* -------------------------------------------------------------------------- */
/*  校验（唯一性检查需要访问数据源，故为异步）                                 */
/* -------------------------------------------------------------------------- */

export async function validateRecord(fields, payload, { partial = false, id = null, collectionName }) {
  const errors = []
  const data = {}
  for (const f of fields) {
    const has = Object.prototype.hasOwnProperty.call(payload, f.name)
    const v = payload[f.name]
    const empty = v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

    // 自动编号 / 自动取值 / 系统字段：不做必填校验；有值（如导入时指定）就带上
    if (isAutoType(f.type) || PLATFORM_FILLED.has(f.type)) {
      if (has && !empty) data[f.name] = v
      continue
    }

    if (!has) {
      if (!partial && f.required) errors.push(`「${f.title}」为必填项`)
      continue
    }
    if (empty) {
      if (f.required) errors.push(`「${f.title}」为必填项`)
      data[f.name] = null
      continue
    }
    if (NUMERIC_TYPES.has(f.type) && !Number.isFinite(Number(v))) {
      errors.push(`「${f.title}」必须是数字`)
      continue
    }
    if (f.type === 'select' && Array.isArray(f.options) && f.options.length) {
      const ok = f.options.some((o) => String(o.value) === String(v))
      if (!ok) errors.push(`「${f.title}」的值不在选项范围内`)
    }
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) {
      errors.push(`「${f.title}」邮箱格式不正确`)
    }
    if (f.type === 'rating') {
      const maxRating = Math.min(Math.max(Number(f.config?.max) || 5, 1), 10)
      if (Number(v) < 0 || Number(v) > maxRating) errors.push(`「${f.title}」评分需在 0-${maxRating} 之间`)
    }
    if (f.type === 'progress' && (Number(v) < 0 || Number(v) > 100)) {
      errors.push(`「${f.title}」需在 0-100 之间`)
    }
    // 图片允许传字符串（自动当作一张），便于老接口与脚本调用
    if ((f.type === 'users' || f.type === 'multiselect' || f.type === 'file') && !Array.isArray(v)) {
      errors.push(`「${f.title}」应为数组`)
    }
    if (f.required === false && v === '' && f.type === 'phone') {
      // no-op，保留扩展
    }
    if (f.type === 'phone' && !/^[0-9+\-\s()]{5,20}$/.test(String(v))) {
      errors.push(`「${f.title}」手机号格式不正确`)
    }
    if (f.unique_flag) {
      const drv = await driverOf(collectionName)
      const sql = `SELECT ${drv.quote('id')} AS id FROM ${drv.quote(tableOf(collectionName))} WHERE ${drv.quote(
        f.name
      )} = ? ${id ? 'AND ' + drv.quote('id') + ' <> ?' : ''}`
      const params = id ? [toDbValue(f, v), id] : [toDbValue(f, v)]
      const rows = await drv.query(sql, params)
      if (rows.length) errors.push(`「${f.title}」已存在，不能重复`)
    }
    // 注意：这里只返回原始值，入库前由 data.js 统一转一次，
    // 否则 JSON 类字段会被 stringify 两次，读出来是字符串而不是数组
    data[f.name] = v
  }
  return { errors, data }
}
