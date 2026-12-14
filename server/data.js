import {
  getFields,
  getCollection,
  serializeRow,
  toDbValue,
  JSON_TYPES,
  parseJSON,
  tableOf,
  get,
  all,
  run as metaRun,
  driverOf,
  isAutoType
} from './db.js'
import { urlsOfRecord, purgeUrls } from './files.js'

const SYSTEM_COLUMNS = ['id', 'created_at', 'updated_at']
const OPS = new Set([
  'eq',
  'ne',
  'like',
  'notlike',
  'contains',
  'in',
  'notin',
  'gt',
  'gte',
  'lt',
  'lte',
  'between',
  'isnull',
  'notnull',
  'empty',
  'notempty',
  'truthy',
  'falsy'
])
const TEXTUAL = new Set([
  'string',
  'text',
  'email',
  'url',
  'select',
  'multiselect',
  'json',
  'relation',
  'phone',
  'color'
])

/* ------------------------------- 事件钩子 ------------------------------- */
const eventHooks = []
export const onRecordEvent = (fn) => eventHooks.push(fn)
let hookDepth = 0

async function emit(collection, event, payload) {
  if (hookDepth > 3) return
  hookDepth++
  try {
    for (const hook of eventHooks) {
      try {
        await hook(collection, event, payload)
      } catch (e) {
        console.error('[hook]', e.message)
      }
    }
  } finally {
    hookDepth--
  }
}

/* ------------------------------- 查询构造 ------------------------------- */

async function fieldMap(collectionName) {
  const map = new Map()
  for (const f of getFields(collectionName)) map.set(f.name, f)
  return map
}

export async function buildWhere(collectionName, filter, q, drv) {
  const clauses = []
  const params = []
  const fields = await fieldMap(collectionName)
  const qid = (id) => drv.quote(id)

  let f = filter
  if (typeof f === 'string' && f.trim()) {
    try {
      f = JSON.parse(f)
    } catch {
      f = null
    }
  }
  if (f && typeof f === 'object' && !Array.isArray(f)) {
    for (const [key, raw] of Object.entries(f)) {
      if (!fields.has(key) && !SYSTEM_COLUMNS.includes(key)) continue
      if (raw === '' || raw === null || raw === undefined) continue
      const spec =
        raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : { op: 'eq', value: raw }
      let op = String(spec.op || 'eq').toLowerCase()
      if (!OPS.has(op)) op = 'eq'
      const v = spec.value
      const col = qid(key)
      const fdef = fields.get(key)
      switch (op) {
        /* 前端「包含」：多选/附件/关联按 JSON 值匹配，文本按子串 */
        case 'contains': {
          const jsonLike = fdef && ['multiselect', 'users', 'file', 'relation', 'json'].includes(fdef.type)
          clauses.push(`${col} LIKE ?`)
          params.push(jsonLike ? `%"${v ?? ''}"%` : `%${v ?? ''}%`)
          break
        }
        case 'empty':
          clauses.push(`(${col} IS NULL OR ${col} = '' OR ${col} = '[]')`)
          break
        case 'notempty':
          clauses.push(`(${col} IS NOT NULL AND ${col} <> '' AND ${col} <> '[]')`)
          break
        case 'truthy':
          clauses.push(`(${col} = 1 OR ${col} = '1' OR ${col} = 'true')`)
          break
        case 'falsy':
          clauses.push(`(${col} IS NULL OR ${col} = 0 OR ${col} = '0' OR ${col} = '' OR ${col} = 'false')`)
          break
        case 'isnull':
        case 'notnull':
          clauses.push(`(${col} IS NOT NULL AND ${col} <> '')`)
          break
        case 'like':
        case 'notlike':
          clauses.push(`${col} ${op === 'like' ? 'LIKE' : 'NOT LIKE'} ?`)
          params.push(`%${v ?? ''}%`)
          break
        case 'in':
        case 'notin': {
          const arr = Array.isArray(v) ? v : [v]
          if (!arr.length) {
            clauses.push(op === 'in' ? '1=0' : '1=1')
            break
          }
          clauses.push(`${col} ${op === 'in' ? 'IN' : 'NOT IN'} (${arr.map(() => '?').join(',')})`)
          params.push(...arr.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)))
          break
        }
        case 'between': {
          const arr = Array.isArray(v) ? v : []
          if (arr.length === 2) {
            clauses.push(`${col} BETWEEN ? AND ?`)
            params.push(arr[0], arr[1])
          }
          break
        }
        default: {
          const sqlOp = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' }[op] || '='
          clauses.push(`${col} ${sqlOp} ?`)
          params.push(v === true ? 1 : v === false ? 0 : v)
        }
      }
    }
  }

  if (q && String(q).trim()) {
    const kw = `%${String(q).trim()}%`
    const searchable = [...fields.values()].filter((x) => TEXTUAL.has(x.type)).map((x) => x.name)
    if (searchable.length) {
      clauses.push(`(${searchable.map((n) => `${qid(n)} LIKE ?`).join(' OR ')})`)
      params.push(...searchable.map(() => kw))
    }
  }

  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params }
}

/* --------------------------------- 读 ---------------------------------- */

export async function listRecords(collectionName, query = {}) {
  const fields = getFields(collectionName)
  const drv = await driverOf(collectionName)
  const names = new Set([...fields.map((f) => f.name), ...SYSTEM_COLUMNS])
  let { where, params } = await buildWhere(collectionName, query.filter, query.q, drv)
  // 数据范围：仅本人创建（created_by 存的是姓名，兼容用户名与姓名两种写法）
  ;({ where, params } = applyOwnScope(where, params, drv, query.ownBy))

  let order = `${drv.quote('id')} DESC`
  if (query.sort && names.has(query.sort)) {
    const dir = String(query.order || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC'
    order = `${drv.quote(query.sort)} ${dir}`
  }

  const page = Math.max(1, Number(query.page) || 1)
  const pageSize = Math.min(500, Math.max(1, Number(query.pageSize) || 10))
  const offset = (page - 1) * pageSize

  const countRow = await drv.one(
    `SELECT COUNT(*) AS n FROM ${drv.quote(tableOf(collectionName))} ${where}`,
    params
  )
  const total = Number(countRow?.n ?? countRow?.N ?? 0)

  const limitSql = drv.limitClause()
  const limitParams = drv.limitParams(pageSize, offset)
  let rows
  if (drv.dialect === 'oracle') {
    // Oracle 的 OFFSET/FETCH 用字面量更稳妥
    rows = await drv.query(
      `SELECT * FROM ${drv.quote(tableOf(collectionName))} ${where} ORDER BY ${order} OFFSET ${offset} ROWS FETCH NEXT ${pageSize} ROWS ONLY`,
      params
    )
  } else {
    rows = await drv.query(
      `SELECT * FROM ${drv.quote(tableOf(collectionName))} ${where} ORDER BY ${order}${limitSql}`,
      [...params, ...limitParams]
    )
  }

  return { rows: rows.map((r) => serializeRow(fields, normalizeRow(r))), total, page, pageSize }
}

/** MySQL/Oracle 可能返回大写列名，统一成小写键 */
function normalizeRow(row) {
  if (!row) return row
  const out = {}
  for (const [k, v] of Object.entries(row)) {
    const key = String(k)
    out[key] = v
    if (key === key.toUpperCase()) out[key.toLowerCase()] = v
  }
  return out
}

export async function getRecord(collectionName, id) {
  const fields = getFields(collectionName)
  const drv = await driverOf(collectionName)
  const row = await drv.one(
    `SELECT * FROM ${drv.quote(tableOf(collectionName))} WHERE ${drv.quote('id')} = ?`,
    [id]
  )
  return serializeRow(fields, normalizeRow(row))
}

/* ------------------------------ 自动编号 ------------------------------- */

/** 把 YYYY/YY/MM/DD 按当前日期渲染成字符串（允许 - _ / . 作分隔） */
export function renderDateFormat(fmt, date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  const source = String(fmt || '').trim()
  return source
    .replace(/YYYY/gi, String(date.getFullYear()))
    .replace(/YY/gi, p(date.getFullYear() % 100))
    .replace(/MM/gi, p(date.getMonth() + 1))
    .replace(/DD/gi, p(date.getDate()))
    .replace(/[^0-9\-_/.\s]/g, '')
    .trim()
}

/**
 * 生成自动编号。配置项（字段 config）：
 *   prefix   前缀，字母/数字/下划线，默认 NO
 *   digits   序号位数，不足补零，默认 4
 *   dateFormat 日期段格式：YYYYMMDD（默认）/ YYYYMM / YYYY / YYMMDD / YYMM / MMDD / 空=不含日期
 *             也兼容旧的 dateMode：yyyymmdd / yyyymm / yyyy / none
 * 例：prefix=HT, digits=3, dateMode=yyyymmdd → HT-20261211-001
 */
async function nextAutoNumber(collectionName, field, drv) {
  const cfg = typeof field.config === 'string' ? parseJSON(field.config, {}) : field.config || {}
  const prefix = String(cfg.prefix || 'NO')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '') || 'NO'
  const digits = Math.min(Math.max(Number(cfg.digits) || 4, 1), 10)
  const legacyMode = { yyyymmdd: 'YYYYMMDD', yyyymm: 'YYYYMM', yyyy: 'YYYY', none: '' }[cfg.dateMode]
  // 显式配置 dateFormat（包括空字符串=不要日期）优先，其次兼容旧的 dateMode
  const hasFormat = Object.prototype.hasOwnProperty.call(cfg, 'dateFormat') && typeof cfg.dateFormat === 'string'
  const dateFormat = hasFormat ? cfg.dateFormat : legacyMode !== undefined ? legacyMode : 'YYYYMMDD'

  const datePart = renderDateFormat(dateFormat)

  const head = datePart ? `${prefix}-${datePart}-` : `${prefix}-`
  const table = drv.quote(tableOf(collectionName))
  const col = drv.quote(field.name)
  const castType = drv.dialect === 'mysql' ? 'UNSIGNED' : drv.dialect === 'oracle' ? 'NUMBER' : 'INTEGER'

  let maxSeq = 0
  try {
    // 直接取序号的数值最大值，位数变化也不会算错
    const rows = await drv.query(
      `SELECT MAX(CAST(SUBSTR(${col}, ?) AS ${castType})) AS m FROM ${table} WHERE ${col} LIKE ?`,
      [head.length + 1, `${head}%`]
    )
    maxSeq = Number(rows[0]?.m ?? rows[0]?.M ?? 0) || 0
  } catch {
    maxSeq = 0
  }

  const seq = maxSeq + 1
  return head + String(seq).padStart(digits, '0')
}

/* --------------------------------- 写 ---------------------------------- */

/** 自动取值字段：按条件从关联表取一条记录的字段值 */
async function resolveLookups(collectionName, fields, data) {
  for (const f of fields) {
    if (f.type !== 'lookup') continue
    const cfg = typeof f.config === 'string' ? parseJSON(f.config, {}) : f.config || {}
    const { source, matchLocal, matchTarget, sourceField } = cfg
    if (!source || !matchLocal || !matchTarget || !sourceField) continue
    const localValue = data[matchLocal]
    if (localValue === undefined || localValue === null || localValue === '') continue
    try {
      const drv = await driverOf(source)
      const target = await drv.one(
        `SELECT * FROM ${drv.quote(tableOf(source))} WHERE ${drv.quote(matchTarget)} = ? ${
          drv.dialect === 'oracle' ? 'FETCH FIRST 1 ROWS ONLY' : 'LIMIT 1'
        }`,
        [localValue]
      )
      if (target) {
        const raw = target[sourceField] ?? target[String(sourceField).toUpperCase()]
        if (raw !== undefined) data[f.name] = raw
      }
    } catch (e) {
      console.warn('[lookup]', f.name, e.message)
    }
  }
}

export async function insertRecord(collectionName, data, options = {}) {
  const fields = getFields(collectionName)
  const drv = await driverOf(collectionName)
  const finalData = { ...data }
  for (const f of fields) {
    if (
      (finalData[f.name] === undefined || finalData[f.name] === null) &&
      f.default_value !== '' &&
      f.default_value !== undefined
    ) {
      let dv = f.default_value
      if (f.type === 'boolean') dv = dv === 'true' || dv === '1'
      else if (['number', 'money', 'percent', 'integer', 'rating'].includes(f.type)) dv = Number(dv)
      else if (JSON_TYPES.has(f.type)) dv = parseJSON(dv, [])
      finalData[f.name] = dv
    }
  }

  await resolveLookups(collectionName, fields, finalData)

  for (const f of fields) {
    if (f.type !== 'auto_number') continue
    if (finalData[f.name]) continue
    finalData[f.name] = await nextAutoNumber(collectionName, f, drv)
  }

  const cols = []
  const holders = []
  const params = []
  for (const f of fields) {
    if (isAutoType(f.type)) continue
    if (finalData[f.name] === undefined) continue
    cols.push(drv.quote(f.name))
    holders.push('?')
    params.push(toDbValue(f, finalData[f.name]))
  }
  const actor = options.actor || ''
  if (actor) {
    cols.push(drv.quote('created_by'))
    holders.push('?')
    params.push(actor)
    cols.push(drv.quote('updated_by'))
    holders.push('?')
    params.push(actor)
  }

  const table = drv.quote(tableOf(collectionName))
  const nowCol = drv.now
  let id = 0
  if (cols.length) {
    if (drv.dialect === 'oracle') {
      const sql = `INSERT INTO ${table} (${cols.join(',')}, ${drv.quote(
        'updated_at'
      )}) VALUES (${holders.join(',')}, ${nowCol}) RETURNING ${drv.quote('id')} INTO :rid`
      id = await drv.insertReturning(sql, params)
    } else {
      const sql = `INSERT INTO ${table} (${cols.join(',')}, ${drv.quote(
        'updated_at'
      )}) VALUES (${holders.join(',')}, ${nowCol})`
      const r = await drv.run(sql, params)
      id = r.lastId
    }
  } else {
    const sql = `INSERT INTO ${table} (${drv.quote('updated_at')}) VALUES (${nowCol})`
    const r = await drv.run(sql, [])
    id = r.lastId
  }

  const record = await getRecord(collectionName, id)
  if (!options.silent) emit(collectionName, 'created', { record, before: null })
  return record
}

export async function updateRecord(collectionName, id, data, options = {}) {
  const fields = getFields(collectionName)
  const drv = await driverOf(collectionName)
  const before = options.before ?? (await getRecord(collectionName, id))
  await resolveLookups(collectionName, fields, data)
  const sets = []
  const params = []
  for (const f of fields) {
    if (isAutoType(f.type)) continue
    if (!Object.prototype.hasOwnProperty.call(data, f.name)) continue
    sets.push(`${drv.quote(f.name)} = ?`)
    params.push(toDbValue(f, data[f.name]))
  }
  if (options.actor) {
    sets.push(`${drv.quote('updated_by')} = ?`)
    params.push(options.actor)
  }
  if (!sets.length) return before
  await drv.run(
    `UPDATE ${drv.quote(tableOf(collectionName))} SET ${sets.join(', ')}, ${drv.quote(
      'updated_at'
    )} = ${drv.now} WHERE ${drv.quote('id')} = ?`,
    [...params, id]
  )
  const record = await getRecord(collectionName, id)
  /* 换图/删附件：把被移除的文件一起清掉（仍被别处引用则保留） */
  try {
    const removed = urlsOfRecord(fields, before).filter((u) => !urlsOfRecord(fields, record).includes(u))
    if (removed.length) await purgeUrls(removed)
  } catch (e) {
    console.warn('[files] 清理被移除的附件失败：', e.message)
  }
  if (!options.silent) emit(collectionName, 'updated', { record, before })
  return record
}

export async function deleteRecords(collectionName, ids, options = {}) {
  const drv = await driverOf(collectionName)
  const list = (Array.isArray(ids) ? ids : [ids]).map(Number).filter((n) => Number.isFinite(n))
  if (!list.length) return 0
  const records = []
  for (const id of list) {
    const r = await getRecord(collectionName, id)
    if (r) records.push(r)
  }
  const r = await drv.run(
    `DELETE FROM ${drv.quote(tableOf(collectionName))} WHERE ${drv.quote('id')} IN (${list
      .map(() => '?')
      .join(',')})`,
    list
  )
  /* 记录没了，图片/附件也不该留在库里 */
  try {
    const fields = getFields(collectionName)
    const urls = records.flatMap((rec) => urlsOfRecord(fields, rec))
    if (urls.length) await purgeUrls(urls)
  } catch (e) {
    console.warn('[files] 清理被删除记录的附件失败：', e.message)
  }
  if (!options.silent) emit(collectionName, 'deleted', { record: records[0] || null, records })
  return Number(r.changes || 0)
}

/* --------------------------------- 导出 --------------------------------- */

/** 把「仅本人」范围条件拼进 where（列表、导出共用） */
function applyOwnScope(where, params, drv, ownBy) {
  const owners = (Array.isArray(ownBy) ? ownBy : [ownBy]).filter(Boolean)
  if (!owners.length) return { where, params }
  const marks = owners.map(() => '?').join(', ')
  return {
    where: where
      ? `${where} AND ${drv.quote('created_by')} IN (${marks})`
      : `WHERE ${drv.quote('created_by')} IN (${marks})`,
    params: [...params, ...owners]
  }
}

/** 按查询条件取一批已序列化的记录（导出、打印模板、预览共用） */
export async function fetchRows(collectionName, query = {}, limit = 5000) {
  const fields = getFields(collectionName)
  const drv = await driverOf(collectionName)
  let { where, params } = await buildWhere(collectionName, query.filter, query.q, drv)
  ;({ where, params } = applyOwnScope(where, params, drv, query.ownBy))
  /* 指定记录导出：ids=1,2,3（勾选后只导这几条） */
  const idList = (Array.isArray(query.ids) ? query.ids : String(query.ids || '').split(','))
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x) && x > 0)
  if (idList.length) {
    where = `${where ? `${where} AND` : 'WHERE'} ${drv.quote('id')} IN (${idList.map(() => '?').join(',')})`
    params = [...params, ...idList]
  }
  let order = `${drv.quote('id')} DESC`
  if (query.sort && fields.some((f) => f.name === query.sort)) {
    order = `${drv.quote(query.sort)} ${String(query.order).toLowerCase() === 'desc' ? 'DESC' : 'ASC'}`
  }
  const rows = (
    await drv.query(
      `SELECT * FROM ${drv.quote(tableOf(collectionName))} ${where} ORDER BY ${order}${
        drv.dialect === 'oracle'
          ? ` FETCH FIRST ${Number(limit) || 5000} ROWS ONLY`
          : ` LIMIT ${Number(limit) || 5000}`
      }`,
      params
    )
  ).map((r) => serializeRow(fields, normalizeRow(r)))
  return rows
}

/** 导出前把关联字段的 ID 换成人能看懂的名称（CSV / Excel 共用） */
export async function resolveRelationValues(collectionName, fields, rows) {
  const rels = fields.filter((f) => f.type === 'relation' && f.relation_target)
  if (!rels.length) return rows
  for (const f of rels) {
    const tFields = getFields(f.relation_target)
    if (!tFields.length) continue
    const labelField =
      tFields.find((x) => ['name', 'title', 'code'].includes(x.name)) ||
      tFields.find((x) => ['string', 'text'].includes(x.type))
    if (!labelField) continue

    const ids = new Set()
    for (const r of rows) {
      const v = r[f.name]
      if (Array.isArray(v)) v.forEach((x) => x && ids.add(String(x)))
      else if (v !== null && v !== undefined && v !== '') ids.add(String(v))
    }
    if (!ids.size) continue

    try {
      const drv = await driverOf(f.relation_target)
      const list = [...ids]
      const marks = list.map(() => '?').join(',')
      const recs = await drv.query(
        `SELECT ${drv.quote('id')} AS id, ${drv.quote(labelField.name)} AS label FROM ${drv.quote(tableOf(f.relation_target))} WHERE ${drv.quote('id')} IN (${marks})`,
        list
      )
      const map = new Map(recs.map((r) => [String(r.id ?? r.ID), r.label ?? r.LABEL ?? '']))
      for (const r of rows) {
        const v = r[f.name]
        if (Array.isArray(v)) r[f.name] = v.map((x) => map.get(String(x)) ?? x)
        else if (v !== null && v !== undefined && v !== '') r[f.name] = map.get(String(v)) ?? v
      }
    } catch {
      /* 目标表不可用时保留原值 */
    }
  }
  return rows
}

export async function exportRows(collectionName, query = {}, template = null) {
  const fields = getFields(collectionName)
  const rows = await resolveRelationValues(collectionName, fields, await fetchRows(collectionName, query))

  const tmpl = template?.config || {}
  const colSpecs =
    Array.isArray(tmpl.columns) && tmpl.columns.length
      ? tmpl.columns
          .map((c) => {
            const f = fields.find((x) => x.name === (c.field || c))
            return f ? { field: f, title: c.title || f.title } : null
          })
          .filter(Boolean)
      : fields.map((f) => ({ field: f, title: f.title }))

  const lines = []
  if (tmpl.title) lines.push([tmpl.title])
  if (tmpl.subtitle) lines.push([tmpl.subtitle])
  lines.push(['ID', ...colSpecs.map((c) => c.title)])
  for (const r of rows) {
    lines.push([
      r.id,
      ...colSpecs.map(({ field: f }) => formatCell(f, r[f.name]))
    ])
  }
  if (tmpl.footer) {
    lines.push([])
    lines.push([tmpl.footer])
  }

  const esc = (s) => {
    const str = String(s ?? '')
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
  }
  return '\uFEFF' + lines.map((l) => l.map(esc).join(',')).join('\r\n')
}

export function formatCell(f, v) {
  if (v === null || v === undefined || v === '') return ''
  if (Array.isArray(v)) {
    if (['select', 'multiselect'].includes(f.type)) {
      return v.map((x) => f.options?.find((o) => String(o.value) === String(x))?.label ?? x).join('、')
    }
    if (f.type === 'file') return v.map((x) => x?.name || x).join('、')
    return v.join('、')
  }
  if (f.type === 'boolean') return v ? '是' : '否'
  if (f.type === 'select') return f.options?.find((o) => String(o.value) === String(v))?.label ?? v
  if (f.type === 'image') return v
  return v
}

/* --------------------------------- 操作 --------------------------------- */

export async function runAction(collectionName, action, ctx = {}) {
  const type = action?.type || 'noop'
  const ids = ctx.ids?.length ? ctx.ids.map(Number) : ctx.recordId ? [Number(ctx.recordId)] : []
  const messages = []

  if (type === 'delete' || type === 'bulkDelete') {
    const n = await deleteRecords(collectionName, ids)
    return { ok: true, affected: n, message: `已删除 ${n} 条记录` }
  }

  if (type === 'request') {
    const cfg = parseJSON(action.config, {})
    if (!cfg.url) throw new Error('该操作未配置请求地址')
    const res = await fetch(cfg.url, {
      method: cfg.method || 'POST',
      headers: { 'Content-Type': 'application/json', ...(cfg.headers || {}) },
      body: cfg.method === 'GET' ? undefined : JSON.stringify({ ids, payload: ctx.payload })
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`请求失败 ${res.status}: ${text.slice(0, 200)}`)
    return { ok: true, message: cfg.successMessage || '请求已完成', data: text.slice(0, 2000) }
  }

  if (type === 'script') {
    const cfg = parseJSON(action.config, {})
    const code = cfg.code || ''
    if (!code.trim()) throw new Error('该操作未编写脚本')
    const { runInNewContext } = await import('node:vm')
    const sandbox = {
      ids,
      recordId: ids[0] ?? null,
      payload: ctx.payload || {},
      collection: collectionName,
      console: { log: (...a) => console.log('[script]', ...a) },
      message: (m) => messages.push(String(m)),
      log: (m) => messages.push(String(m)),
      db: {
        query: (sql, params = []) => queryOn(collectionName, sql, params),
        one: (sql, params = []) => oneOn(collectionName, sql, params),
        run: (sql, params = []) => runOn(collectionName, sql, params),
        insert: (name, obj) => insertRecord(name, obj),
        update: (name, id, obj) => updateRecord(name, id, obj),
        remove: (name, ids2) => deleteRecords(name, ids2)
      }
    }
    const fn = runInNewContext(`(async () => { ${code} })()`, sandbox, {
      timeout: 8000,
      displayErrors: true
    })
    const result = await fn
    return {
      ok: true,
      message: messages.join('；') || '脚本执行完成',
      data: result === undefined ? null : result,
      showResult: !!cfg.showResult
    }
  }

  if (type === 'noop') {
    return { ok: true, message: action.successMessage || '操作已执行' }
  }

  throw new Error(`不支持的操作类型：${type}`)
}

async function queryOn(collectionName, sql, params) {
  const drv = await driverOf(collectionName)
  return drv.query(sql, params)
}
async function oneOn(collectionName, sql, params) {
  const drv = await driverOf(collectionName)
  return drv.one(sql, params)
}
async function runOn(collectionName, sql, params) {
  const drv = await driverOf(collectionName)
  return drv.run(sql, params)
}

export { getCollection }
