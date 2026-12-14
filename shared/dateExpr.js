/**
 * 动态时间表达式（前后端共用一份，避免两端语义不一致）
 *
 * 写法：{{today}}、{{today-7d}}、{{quarter_start}}、{{next_workday}} …
 * 求值时按传入的 now 解析成字符串，日期型字段直接用字符串比较即可。
 */

const pad = (n) => String(n).padStart(2, '0')
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const fmtDateTime = (d) =>
  `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6

/** 以“工作日（周一至周五）”为单位移动，不含起点当天 */
function shiftWorkday(d, n) {
  const step = n >= 0 ? 1 : -1
  let left = Math.abs(n)
  while (left > 0) {
    d.setDate(d.getDate() + step)
    if (!isWeekend(d)) left--
  }
  return d
}

/** 今天若为周末，回退到最近的上一个工作日 */
function nearestWorkday(d) {
  while (isWeekend(d)) d.setDate(d.getDate() - 1)
  return d
}

function quarterStart(d, offset = 0) {
  const q = Math.floor(d.getMonth() / 3) + offset
  const year = d.getFullYear() + Math.floor(q / 4)
  const month = ((q % 4) + 4) % 4
  return new Date(year, month * 3, 1)
}

function quarterEnd(d, offset = 0) {
  const start = quarterStart(d, offset + 1)
  return new Date(start.getFullYear(), start.getMonth(), 0)
}

export const DYNAMIC_DATE_GROUPS = [
  {
    name: '常用',
    options: [
      { value: '{{today}}', label: '今天' },
      { value: '{{yesterday}}', label: '昨天' },
      { value: '{{tomorrow}}', label: '明天' },
      { value: '{{now}}', label: '此刻（含时分秒）' }
    ]
  },
  {
    name: '本周 / 本月 / 季度 / 年',
    options: [
      { value: '{{week_start}}', label: '本周一' },
      { value: '{{week_end}}', label: '本周日' },
      { value: '{{month_start}}', label: '本月 1 号' },
      { value: '{{month_end}}', label: '本月最后一天' },
      { value: '{{quarter_start}}', label: '本季度第一天' },
      { value: '{{quarter_end}}', label: '本季度最后一天' },
      { value: '{{last_quarter_start}}', label: '上季度第一天' },
      { value: '{{last_quarter_end}}', label: '上季度最后一天' },
      { value: '{{year_start}}', label: '今年 1 月 1 日' },
      { value: '{{year_end}}', label: '今年 12 月 31 日' }
    ]
  },
  {
    name: '相对天数',
    options: [
      { value: '{{today-30d}}', label: '30 天前' },
      { value: '{{today-7d}}', label: '7 天前' },
      { value: '{{today-1d}}', label: '1 天前' },
      { value: '{{today+1d}}', label: '1 天后' },
      { value: '{{today+7d}}', label: '7 天后' },
      { value: '{{today+30d}}', label: '30 天后' },
      { value: '{{today+90d}}', label: '90 天后' }
    ]
  },
  {
    name: '工作日（周一至周五，不含节假日）',
    options: [
      { value: '{{workday}}', label: '最近工作日（周末回退到上周五）' },
      { value: '{{next_workday}}', label: '下一个工作日' },
      { value: '{{prev_workday}}', label: '上一个工作日' },
      { value: '{{workday+3d}}', label: '3 个工作日后' },
      { value: '{{workday-3d}}', label: '3 个工作日前' }
    ]
  }
]

export const DYNAMIC_DATE_OPTIONS = DYNAMIC_DATE_GROUPS.flatMap((g) => g.options)
export const DYNAMIC_DATE_MAP = DYNAMIC_DATE_OPTIONS.reduce((m, o) => ({ ...m, [o.value]: o.label }), {})

const DYNAMIC_RE =
  /\{\{\s*(today|now|yesterday|tomorrow|week_start|week_end|month_start|month_end|quarter_start|quarter_end|last_quarter_start|last_quarter_end|year_start|year_end|workday|next_workday|prev_workday|today[+-]\d+d|workday[+-]\d+d)\s*\}\}/

export const isDynamicTime = (v) => typeof v === 'string' && DYNAMIC_RE.test(v)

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
      case 'week_end': {
        const day = d.getDay() || 7
        d.setDate(d.getDate() + (7 - day))
        return fmtDate(d)
      }
      case 'month_start':
        d.setDate(1)
        return fmtDate(d)
      case 'month_end':
        d.setMonth(d.getMonth() + 1, 0)
        return fmtDate(d)
      case 'quarter_start':
        return fmtDate(quarterStart(d))
      case 'quarter_end':
        return fmtDate(quarterEnd(d))
      case 'last_quarter_start':
        return fmtDate(quarterStart(d, -1))
      case 'last_quarter_end':
        return fmtDate(quarterEnd(d, -1))
      case 'year_start':
        d.setMonth(0, 1)
        return fmtDate(d)
      case 'year_end':
        d.setMonth(11, 31)
        return fmtDate(d)
      case 'date':
        return fmtDate(d)
      case 'datetime':
        return fmtDateTime(d)
      case 'yyyy':
        return String(d.getFullYear())
      case 'MM':
        return pad(d.getMonth() + 1)
      case 'dd':
        return pad(d.getDate())
      case 'HH':
        return pad(d.getHours())
      case 'mm':
        return pad(d.getMinutes())
      case 'ss':
        return pad(d.getSeconds())
      case 'yyyy-MM':
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
      case 'yyyy-MM-dd':
        return fmtDate(d)
      case 'yyyy-MM-dd HH:mm:ss':
        return fmtDateTime(d)
      case 'year_month':
        return `${d.getFullYear()}年${pad(d.getMonth() + 1)}月`
      case 'workday':
        return fmtDate(nearestWorkday(d))
      case 'next_workday':
        return fmtDate(shiftWorkday(d, 1))
      case 'prev_workday':
        return fmtDate(shiftWorkday(d, -1))
      default: {
        const m = /^today([+-])(\d+)d$/.exec(key)
        if (m) {
          const n = Number(m[2]) * (m[1] === '-' ? -1 : 1)
          d.setDate(d.getDate() + n)
          return fmtDate(d)
        }
        const w = /^workday([+-])(\d+)d$/.exec(key)
        if (w) {
          const n = Number(w[2]) * (w[1] === '-' ? -1 : 1)
          return fmtDate(shiftWorkday(nearestWorkday(d), n))
        }
        return raw
      }
    }
  })
}

export const dynamicTimeLabel = (v) => DYNAMIC_DATE_MAP[v] || v

export function comparableTime(v, now = new Date()) {
  if (typeof v !== 'string') return v
  if (!isDynamicTime(v)) return v
  return resolveDateExpr(v, now)
}
