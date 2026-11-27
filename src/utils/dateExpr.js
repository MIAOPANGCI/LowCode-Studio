/**
 * 条件里的「动态时间」：存成 {{today}}、{{today-7d}} 这样的表达式，
 * 在求值时按当前时间解析，保证规则长期有效，不用手改日期。
 */

export const DYNAMIC_DATE_OPTIONS = [
  { value: '{{today}}', label: '今天' },
  { value: '{{yesterday}}', label: '昨天' },
  { value: '{{tomorrow}}', label: '明天' },
  { value: '{{week_start}}', label: '本周一' },
  { value: '{{month_start}}', label: '本月 1 号' },
  { value: '{{month_end}}', label: '本月最后一天' },
  { value: '{{year_start}}', label: '今年 1 月 1 日' },
  { value: '{{today-30d}}', label: '30 天前' },
  { value: '{{today-7d}}', label: '7 天前' },
  { value: '{{today+7d}}', label: '7 天后' },
  { value: '{{today+30d}}', label: '30 天后' },
  { value: '{{now}}', label: '此刻（含时分秒）' }
]

export const DYNAMIC_DATE_MAP = DYNAMIC_DATE_OPTIONS.reduce((m, o) => ({ ...m, [o.value]: o.label }), {})

export const isDynamicTime = (v) => typeof v === 'string' && /\{\{\s*(today|now|yesterday|tomorrow|week_start|month_start|month_end|year_start|today[+-]\d+d)\s*\}\}/.test(v)

const pad = (n) => String(n).padStart(2, '0')
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fmtDateTime = (d) =>
  `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

export function resolveDateExpr(expr, now = new Date()) {
  if (typeof expr !== 'string') return expr
  return expr.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (raw, key) => {
    const d = new Date(now.getTime())
    switch (key) {
      case 'today':
        return fmtDate(d)
      case 'now':
        return fmtDateTime(d)
      case 'yesterday':
        d.setDate(d.getDate() - 1)
        return fmtDate(d)
      case 'tomorrow':
        d.setDate(d.getDate() + 1)
        return fmtDate(d)
      case 'week_start': {
        const day = d.getDay() || 7
        d.setDate(d.getDate() - day + 1)
        return fmtDate(d)
      }
      case 'month_start':
        d.setDate(1)
        return fmtDate(d)
      case 'month_end':
        d.setMonth(d.getMonth() + 1, 0)
        return fmtDate(d)
      case 'year_start':
        d.setMonth(0, 1)
        return fmtDate(d)
      default: {
        const m = /^today([+-])(\d+)d$/.exec(key)
        if (m) {
          const n = Number(m[2]) * (m[1] === '-' ? -1 : 1)
          d.setDate(d.getDate() + n)
          return fmtDate(d)
        }
        return raw
      }
    }
  })
}

/** 用于界面展示：{{today-7d}} → 7 天前 */
export const dynamicTimeLabel = (v) => DYNAMIC_DATE_MAP[v] || v

/** 把动态表达式解析成可比较的字符串（日期型字段统一补成同长度） */
export function comparableTime(v, now = new Date()) {
  if (typeof v !== 'string') return v
  if (!isDynamicTime(v)) return v
  return resolveDateExpr(v, now)
}
