import { all, get, run, parseJSON, getFields } from './db.js'
import { onRecordEvent, updateRecord, getRecord } from './data.js'
import { resolveDateExpr } from '../shared/dateExpr.js'

/* -------------------------------------------------------------------------- */
/*  CRUD                                                                       */
/* -------------------------------------------------------------------------- */

const decode = (f) => ({
  ...f,
  actions: parseJSON(f.actions, []),
  condition: parseJSON(f.condition, { logic: 'and', conditions: [] }),
  enabled: !!f.enabled
})

/** 与「当前时间」比较的操作符（时间字段触发专用） */
const TIME_OPS = ['beforeNow', 'afterNow', 'beforeNowDay', 'afterNowDay']

export function listFlows() {
  return all('SELECT * FROM sys_flow ORDER BY id DESC').map(decode)
}

export function getFlow(id) {
  const f = get('SELECT * FROM sys_flow WHERE id = ?', [id])
  return f ? decode(f) : null
}

export function saveFlow(payload, id = null) {
  const data = {
    name: payload.name || '未命名流程',
    collection_name: payload.collection_name || '',
    event: payload.event || 'created',
    condition: JSON.stringify(payload.condition || { logic: 'and', conditions: [] }),
    actions: JSON.stringify(payload.actions || []),
    schedule_minutes: Number(payload.schedule_minutes) || 0,
    enabled: payload.enabled === false || payload.enabled === 0 ? 0 : 1
  }
  if (id) {
    run(
      'UPDATE sys_flow SET name=?, collection_name=?, event=?, `condition`=?, actions=?, schedule_minutes=?, enabled=? WHERE id=?',
      [data.name, data.collection_name, data.event, data.condition, data.actions, data.schedule_minutes, data.enabled, id]
    )
    return getFlow(id)
  }
  const r = run(
    'INSERT INTO sys_flow (name,collection_name,event,`condition`,actions,schedule_minutes,enabled) VALUES (?,?,?,?,?,?,?)',
    [data.name, data.collection_name, data.event, data.condition, data.actions, data.schedule_minutes, data.enabled]
  )
  return getFlow(Number(r.lastInsertRowid))
}

export function deleteFlow(id) {
  run('DELETE FROM sys_flow WHERE id = ?', [id])
  run('DELETE FROM sys_flow_log WHERE flow_id = ?', [id])
}

export function listLogs(limit = 100) {
  return all('SELECT * FROM sys_flow_log ORDER BY id DESC LIMIT ?', [Math.min(500, Number(limit) || 100)])
}

function logRun(flow, status, message) {
  run('INSERT INTO sys_flow_log (flow_id,flow_name,status,message) VALUES (?,?,?,?)', [
    flow.id,
    flow.name,
    status,
    String(message).slice(0, 2000)
  ])
}

/* -------------------------------------------------------------------------- */
/*  条件求值                                                                   */
/* -------------------------------------------------------------------------- */

const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

/* 日期与数字的通用比较：日期按字符串比较（同格式天然有序），数字按数值比较 */
const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

function normalizeCompare(a, b) {
  let x = a === null || a === undefined ? '' : a
  let y = b === null || b === undefined ? '' : b
  if (typeof x === 'string' && typeof y === 'string' && DATE_PREFIX.test(x) && DATE_PREFIX.test(y)) {
    // 一方是纯日期时，另一方截到同一天再比，避免 "2026-11-27 15:00" > "2026-11-27"
    const len = DATE_ONLY.test(x) || DATE_ONLY.test(y) ? 10 : 19
    x = x.slice(0, len)
    y = y.slice(0, len)
  }
  return [x, y]
}

function compareValues(a, b, op) {
  const [x, y] = normalizeCompare(a, b)
  const isDate = typeof x === 'string' && DATE_PREFIX.test(x)
  const nx = Number(x)
  const ny = Number(y)
  const useNum = !isDate && x !== '' && y !== '' && !Number.isNaN(nx) && !Number.isNaN(ny)
  const A = useNum ? nx : x
  const B = useNum ? ny : y
  switch (op) {
    case 'gt':
      return A > B
    case 'gte':
      return A >= B
    case 'lt':
      return A < B
    case 'lte':
      return A <= B
    default:
      return false
  }
}


/** 取条件左值：支持「本表字段」与「通过关联字段取目标表字段」 */
async function conditionValue(c, record) {
  if (c.via) {
    const targetId = record?.[c.via]
    if (targetId === undefined || targetId === null || targetId === '') return undefined
    if (!c.collection) return undefined
    try {
      const related = await getRecord(c.collection, Number(targetId))
      return related?.[c.field]
    } catch (e) {
      console.warn('[flow] 跨表取值失败:', c.collection, targetId, e.message)
      return undefined
    }
  }
  return record?.[c.field]
}

function compareOne(op, raw, value) {
  const v = resolveDateExpr(raw)
  const target = resolveDateExpr(value)
  switch (op) {
    /* 与「当前时间」比较：定时检查用，记录里的时间早于/晚于此刻 */
    case 'beforeNow':
      return !isEmpty(v) && String(v) <= resolveDateExpr('{{now}}')
    case 'afterNow':
      return !isEmpty(v) && String(v) >= resolveDateExpr('{{now}}')
    case 'beforeNowDay':
      return !isEmpty(v) && String(v).slice(0, 10) <= resolveDateExpr('{{today}}')
    case 'afterNowDay':
      return !isEmpty(v) && String(v).slice(0, 10) >= resolveDateExpr('{{today}}')
    case 'eq':
      return String(v ?? '') === String(target ?? '')
    case 'ne':
      return String(v ?? '') !== String(target ?? '')
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return compareValues(v, target, op)
    case 'contains':
      return String(v ?? '').includes(String(target ?? ''))
    case 'in':
      return (Array.isArray(target) ? target : String(target).split(',')).map(String).includes(String(v))
    case 'empty':
      return isEmpty(v)
    case 'notempty':
      return !isEmpty(v)
    case 'truthy':
      return !!v
    case 'falsy':
      return !v
    default:
      return true
  }
}

export async function matchConditions(condition, record = {}) {
  if (!condition) return true
  const list = Array.isArray(condition) ? condition : condition.conditions || []
  const logic = (condition.logic || 'and').toLowerCase()

  const results = []
  // 时间字段触发（condition.timeField + timeOp）也要参与判断，否则空条件会放行所有记录
  if (!Array.isArray(condition) && condition.timeField && TIME_OPS.includes(condition.timeOp)) {
    results.push(compareOne(condition.timeOp, record?.[condition.timeField]))
  }
  for (const c of list) {
    const raw = await conditionValue(c, record)
    results.push(compareOne(c.op, raw, c.value))
  }
  if (!results.length) return true
  return logic === 'or' ? results.some(Boolean) : results.every(Boolean)
}

/* -------------------------------------------------------------------------- */
/*  执行                                                                       */
/* -------------------------------------------------------------------------- */

const interpolate = (value, record) => {
  if (typeof value !== 'string') return value
  // 先解析动态时间，再替换记录字段，二者可混用
  return resolveDateExpr(value).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => {
    const v = record?.[k]
    return v === undefined || v === null ? '' : String(v)
  })
}

async function executeActions(flow, record) {
  const outputs = []
  for (const action of flow.actions) {
    const type = action.type
    if (type === 'update') {
      if (!record?.id) {
        outputs.push('跳过更新：没有触发记录')
        continue
      }
      const patch = { [action.field]: interpolate(action.value, record) }
      await updateRecord(flow.collection_name, record.id, patch, { silent: true })
      outputs.push(`更新字段 ${action.field} = ${JSON.stringify(patch[action.field])}`)
    } else if (type === 'updateRelated') {
      const targetId = record?.[action.localField]
      if (targetId === undefined || targetId === null || targetId === '') {
        outputs.push('跳过更新关联表：触发记录没有关联值')
        continue
      }
      if (!action.collection || !action.field) {
        outputs.push('跳过更新关联表：未配置目标表或字段')
        continue
      }
      const patch = { [action.field]: interpolate(action.value, record) }
      await updateRecord(action.collection, Number(targetId), patch, { silent: true })
      outputs.push(`更新 ${action.collection}#${targetId} 的 ${action.field} = ${JSON.stringify(patch[action.field])}`)
    } else if (type === 'script') {
      const { runInNewContext } = await import('node:vm')
      const messages = []
      const sandbox = {
        record: record || {},
        collection: flow.collection_name,
        console: { log: (...a) => console.log('[flow]', ...a) },
        message: (m) => messages.push(String(m)),
        db: {
          insert: (name, obj) => import('./data.js').then((m) => m.insertRecord(name, obj)),
          update: (name, id, obj) => import('./data.js').then((m) => m.updateRecord(name, id, obj)),
          remove: (name, ids) => import('./data.js').then((m) => m.deleteRecords(name, ids)),
          query: (sql, params = []) =>
            import('./db.js').then((m) => m.driverOf(flow.collection_name)).then((d) => d.query(sql, params))
        }
      }
      const fn = runInNewContext(`(async () => { ${action.code || ''} })()`, sandbox, {
        timeout: 8000
      })
      const r = await fn
      outputs.push(`脚本执行完成${messages.length ? '：' + messages.join('；') : ''}${r !== undefined ? ' → ' + JSON.stringify(r) : ''}`)
    } else if (type === 'request') {
      const url = interpolate(action.url, record)
      const res = await fetch(url, {
        method: action.method || 'POST',
        headers: { 'Content-Type': 'application/json' },
        body:
          (action.method || 'POST') === 'GET'
            ? undefined
            : JSON.stringify({ record, collection: flow.collection_name })
      })
      outputs.push(`请求 ${url} → HTTP ${res.status}`)
    } else if (type === 'notify') {
      outputs.push(`通知：${interpolate(action.message || '流程已触发', record)}`)
    } else {
      outputs.push(`未知动作：${type}`)
    }
  }
  return outputs.join('；')
}

export async function runFlow(flow, record = null, { manual = false } = {}) {
  if (!flow) throw new Error('流程不存在')
  try {
    // 有具体记录时一定校验条件（含手动测试运行），无记录（定时任务）时无法判断则直接执行
    if (record && !(await matchConditions(flow.condition, record))) {
      return { skipped: true, message: '条件不满足，已跳过' }
    }
    const message = await executeActions(flow, record)
    run("UPDATE sys_flow SET last_run = datetime('now','localtime') WHERE id = ?", [flow.id])
    logRun(flow, 'success', message || '执行完成')
    return { ok: true, message: message || '执行完成' }
  } catch (e) {
    logRun(flow, 'error', e.message)
    return { ok: false, message: e.message }
  }
}

/* -------------------------------------------------------------------------- */
/*  触发                                                                       */
/* -------------------------------------------------------------------------- */

const EVENT_MAP = {
  created: 'created',
  updated: 'updated',
  deleted: 'deleted'
}

async function handleEvent(collection, event, payload) {
  const flows = listFlows().filter(
    (f) => f.enabled && f.collection_name === collection && EVENT_MAP[f.event] === event
  )
  for (const flow of flows) {
    const record = payload.record || (payload.records ? payload.records[0] : null)
    await runFlow(flow, record)
  }
}

onRecordEvent(handleEvent)

/* -------------------------------------------------------------------------- */
/*  定时流程                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * 「时间字段到达」的触发配置。
 * 新写法：condition.timeField + condition.timeOp；
 * 兼容旧写法：时间比较条件写在 conditions 里。
 */
function timeRulesOf(flow) {
  const c = flow.condition
  if (c && !Array.isArray(c) && c.timeField && TIME_OPS.includes(c.timeOp)) {
    return [{ field: c.timeField, op: c.timeOp }]
  }
  const list = Array.isArray(c) ? c : c?.conditions || []
  return list.filter((x) => TIME_OPS.includes(x.op) && x.field)
}

/**
 * 时间字段触发：扫描满足「字段早于/晚于当前时间」且从未触发过的记录，逐条执行。
 * 命中的记录写入 sys_flow_hit，保证同一条记录只触发一次。
 */
export async function scanTimeFlow(flow) {
  const rules = timeRulesOf(flow)
  if (!rules.length) return 0
  const { driverOf, tableOf, getFields } = await import('./db.js')
  const fields = getFields(flow.collection_name)
  const drv = await driverOf(flow.collection_name)
  const q = (n) => drv.quote(n)

  const clauses = []
  const params = []
  for (const r of rules) {
    if (!fields.some((f) => f.name === r.field)) continue
    const col = q(r.field)
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    const day = iso.slice(0, 10)
    const cmp = { beforeNow: '<=', afterNow: '>=', beforeNowDay: '<=', afterNowDay: '>=' }[r.op]
    const val = r.op.endsWith('Day') ? day : iso
    // 时间字段与空值比较：跳过空值
    clauses.push(`(${col} IS NOT NULL AND ${col} <> '' AND ${col} ${cmp} ?)`)
    params.push(val)
  }
  if (!clauses.length) return 0
  const where = clauses.join(' AND ')
  const limit = drv.dialect === 'oracle' ? 'FETCH FIRST 200 ROWS ONLY' : 'LIMIT 200'
  const sql = `SELECT * FROM ${q(tableOf(flow.collection_name))} WHERE ${where} AND id NOT IN (SELECT record_id FROM sys_flow_hit WHERE flow_id = ?) ORDER BY id ${limit}`
  let rows = []
  try {
    rows = await drv.query(sql, [...params, flow.id])
  } catch (e) {
    logRun(flow, 'error', '时间检查失败：' + e.message)
    return 0
  }
  let n = 0
  for (const row of rows) {
    const record = row
    const res = await runFlow(flow, record, { manual: true })
    if (!res.skipped) {
      try {
        run('INSERT OR IGNORE INTO sys_flow_hit (flow_id, record_id) VALUES (?,?)', [flow.id, record.id])
      } catch {
        run('INSERT INTO sys_flow_hit (flow_id, record_id) VALUES (?,?)', [flow.id, record.id])
      }
      n += 1
    }
  }
  return n
}

let timer = null
/** 每个流程上次扫描时间（内存），避免依赖 last_run 导致「1 分钟要等 2 分钟」 */
const lastScanAt = new Map()

/** 调度状态：给前端显示「上次/下次检查」 */
export function schedulerStatus() {
  const out = {}
  for (const [id, ts] of lastScanAt.entries()) out[id] = ts
  return out
}

export function startScheduler() {
  if (timer) return
  const tick = async () => {
    const flows = listFlows()

    // 按计划定时执行
    const due = flows.filter((f) => f.enabled && f.event === 'schedule' && Number(f.schedule_minutes) > 0)
    for (const flow of due) {
      const last = flow.last_run ? new Date(flow.last_run.replace(' ', 'T')) : new Date(0)
      const minutes = (Date.now() - last.getTime()) / 60000
      if (minutes >= Number(flow.schedule_minutes)) {
        await runFlow(flow, null, { manual: true })
      }
    }

    // 时间字段到达（到期未处理 / 还没到时间）
    const timeFlows = flows.filter(
      (f) => f.enabled && f.event === 'timeReached' && Number(f.schedule_minutes) > 0
    )
    const now = Date.now()
    for (const flow of timeFlows) {
      const interval = Math.max(Number(flow.schedule_minutes) || 5, 1) * 60000
      const last = lastScanAt.get(flow.id) || 0
      // 首次运行（last=0）立即扫一次，之后按间隔
      if (last && now - last < interval - 1500) continue
      lastScanAt.set(flow.id, now)
      try {
        await scanTimeFlow(flow)
      } catch (e) {
        console.error('[time-flow]', e.message)
      }
    }
  }
  timer = setInterval(() => tick().catch((e) => console.error('[scheduler]', e.message)), 10 * 1000)
  setTimeout(() => tick().catch(() => {}), 2000)
  timer.unref?.()
}

/* 供条件编辑器展示可用字段 */
export function flowFields(collection) {
  return getFields(collection).map((f) => ({
    name: f.name,
    title: f.title,
    type: f.type,
    options: f.options,
    /* 关联字段要带上目标表，否则前端「经哪个关联字段」下拉是空的 */
    relation_target: f.relation_target || '',
    relation_multiple: !!f.relation_multiple,
    config: typeof f.config === 'string' ? undefined : f.config
  }))
}
