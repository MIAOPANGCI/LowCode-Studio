import { comparableTime, isDynamicTime, dynamicTimeLabel } from './dateExpr.js'

export const OPERATORS = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'contains', label: '包含' },
  { value: 'empty', label: '为空' },
  { value: 'notempty', label: '不为空' },
  { value: 'truthy', label: '为真' },
  { value: 'falsy', label: '为假' }
]
export const NO_VALUE_OPS = new Set(['empty', 'notempty', 'truthy', 'falsy'])

export const RULE_ACTIONS = [
  { value: 'show', label: '显示字段' },
  { value: 'hide', label: '隐藏字段' },
  { value: 'require', label: '设为必填' },
  { value: 'unrequire', label: '设为选填' },
  { value: 'disable', label: '禁用字段' },
  { value: 'enable', label: '启用字段' },
  { value: 'setValue', label: '自动赋值' },
  { value: 'clear', label: '清空字段' }
]

/** 该动作是否可以指定作用字段（默认是本字段） */
export const ACTION_NEEDS_TARGET = new Set([
  'show',
  'hide',
  'require',
  'unrequire',
  'disable',
  'enable',
  'setValue',
  'clear'
])

export const ACTION_LABEL = RULE_ACTIONS.reduce((m, a) => ({ ...m, [a.value]: a.label }), {})
export const OP_LABEL = OPERATORS.reduce((m, o) => ({ ...m, [o.value]: o.label }), {})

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


export function matchCondition(cond, model = {}) {
  // 动态时间（{{today}} / {{today-7d}}）在比较前按当前时间解析
  const v = comparableTime(model[cond.field])
  const t = comparableTime(cond.value)
  switch (cond.op) {
    case 'eq':
      return String(v ?? '') === String(t ?? '')
    case 'ne':
      return String(v ?? '') !== String(t ?? '')
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return compareValues(v, t, cond.op)
    case 'contains':
      if (Array.isArray(v)) return v.map(String).includes(String(t))
      return String(v ?? '').includes(String(t ?? ''))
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

export function matchWhen(when, model = {}) {
  if (!when) return false
  const list = when.conditions || []
  if (!list.length) return false
  const logic = (when.logic || 'and').toLowerCase()
  const rs = list.map((c) => matchCondition(c, model))
  return logic === 'or' ? rs.some(Boolean) : rs.every(Boolean)
}

export function evalExpr(expr, scope) {
  if (!expr || typeof expr !== 'string' || !expr.trim()) return undefined
  try {
    const fn = new Function('$', `with ($) { return (${expr}) }`)
    return fn(scope)
  } catch (e) {
    console.warn('[rule] 表达式执行失败:', expr, e.message)
    return undefined
  }
}

/**
 * 计算字段在当前数据下的状态。
 * 支持两种配置：
 * 1) 可视化规则：rules.list = [{ when:{logic,conditions[]}, action }]
 * 2) 高级表达式：rules.visibleWhen / disabledWhen / requiredWhen
 */
export function fieldState(field, model = {}) {
  const r = field?.rules || {}
  let visible = true
  let disabled = false
  let required = !!field?.required

  if (r.visibleWhen) visible = !!evalExpr(r.visibleWhen, model)
  if (r.disabledWhen) disabled = !!evalExpr(r.disabledWhen, model)
  if (r.requiredWhen) required = !!evalExpr(r.requiredWhen, model)

  const assignments = []
  for (const rule of r.list || []) {
    if (!matchWhen(rule.when, model)) continue
    switch (rule.action) {
      case 'show':
        visible = true
        break
      case 'hide':
        visible = false
        break
      case 'require':
        required = true
        break
      case 'unrequire':
        required = false
        break
      case 'disable':
        disabled = true
        break
      case 'enable':
        disabled = false
        break
      case 'setValue':
        if (rule.target) assignments.push({ field: rule.target, value: rule.value })
        break
      default:
        break
    }
  }
  return { visible, disabled, required, assignments }
}

/**
 * 一次算出整张表单每个字段的状态。
 * 与 fieldState 的区别：支持把动作作用到别的字段（rule.target），并返回需要写入的值。
 */
export function computeFieldStates(fields = [], model = {}) {
  const states = {}
  for (const f of fields) {
    states[f.name] = { visible: true, disabled: false, required: !!f.required }
  }
  for (const f of fields) {
    const r = f.rules || {}
    if (r.visibleWhen) states[f.name].visible = !!evalExpr(r.visibleWhen, model)
    if (r.disabledWhen) states[f.name].disabled = !!evalExpr(r.disabledWhen, model)
    if (r.requiredWhen) states[f.name].required = !!evalExpr(r.requiredWhen, model)
  }

  const assignments = []
  for (const f of fields) {
    for (const rule of f.rules?.list || []) {
      if (!matchWhen(rule.when, model)) continue
      const targetName = rule.target || f.name
      const st = states[targetName]
      if (!st) continue
      switch (rule.action) {
        case 'show':
          st.visible = true
          break
        case 'hide':
          st.visible = false
          break
        case 'require':
          st.required = true
          break
        case 'unrequire':
          st.required = false
          break
        case 'disable':
          st.disabled = true
          break
        case 'enable':
          st.disabled = false
          break
        case 'clear':
          assignments.push({ field: targetName, value: '', blank: true })
          break
        case 'setValue':
          assignments.push({ field: targetName, value: rule.value })
          break
        default:
          break
      }
    }
  }
  return { states, assignments }
}

/** 把规则翻译成一句人话，用于列表与说明 */
export function ruleSummary(field, fields = []) {
  const r = field?.rules || {}
  const labelOf = (name) => fields.find((f) => f.name === name)?.title || name
  const valText = (name, v) => {
    const f = fields.find((x) => x.name === name)
    if (!f) return JSON.stringify(v)
    if (f.options?.length) {
      const o = f.options.find((x) => String(x.value) === String(v))
      return o?.label ?? v
    }
    if (f.type === 'boolean') return v === true || v === 'true' ? '是' : '否'
    if (isDynamicTime(v)) return dynamicTimeLabel(v)
    return String(v ?? '')
  }
  const parts = []
  for (const rule of r.list || []) {
    const conds = (rule.when?.conditions || []).map((c) => {
      const op = OP_LABEL[c.op] || c.op
      const needVal = !NO_VALUE_OPS.has(c.op)
      const val = needVal ? ` ${valText(c.field, c.value)}` : ''
      const joiner = (rule.when?.logic || 'and') === 'or' ? ' 或 ' : ' 且 '
      return `${labelOf(c.field)} ${op}${val}${joiner}`
    })
    if (!conds.length) continue
    const condText = conds.join('').replace(/ (且|或) $/, '')
    const act = ACTION_LABEL[rule.action] || rule.action
    const targetName = rule.target && rule.target !== field.name ? `「${labelOf(rule.target)}」` : '本字段'
    parts.push(`当 ${condText} 时，${act}${targetName}`)
  }
  if (r.visibleWhen) parts.push(`当「${r.visibleWhen}」时显示`)
  if (r.requiredWhen) parts.push(`当「${r.requiredWhen}」时必填`)
  if (r.disabledWhen) parts.push(`当「${r.disabledWhen}」时禁用`)
  return parts.join('；')
}
