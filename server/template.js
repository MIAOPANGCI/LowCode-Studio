import { all, getFields } from './db.js'
import { getRecord } from './data.js'
import { resolveDateExpr } from '../shared/dateExpr.js'

/* -------------------------------------------------------------------------- */
/*  打印版式模板：{{字段}} 取值 → HTML                                          */
/* -------------------------------------------------------------------------- */

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const pad = (n) => String(n).padStart(2, '0')
const fmtDate = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

function fmtDuration(v) {
  const n = Number(v) || 0
  if (!n) return '0s'
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  const s = n % 60
  return [h ? `${h}h` : '', m ? `${m}m` : '', s && !h ? `${s}s` : ''].filter(Boolean).join('')
}

/** 字段值的展示格式（与列表、CSV 尽量一致） */
function display(field, value, userMap) {
  if (value === null || value === undefined || value === '') return ''
  const f = field || {}
  if (['user'].includes(f.type)) return userMap.get(String(value)) || value
  if (f.type === 'users' || f.type === 'multiselect') {
    const arr = Array.isArray(value) ? value : []
    return arr
      .map((v) =>
        f.type === 'users'
          ? userMap.get(String(v)) || v
          : f.options?.find((o) => String(o.value) === String(v))?.label ?? v
      )
      .join('、')
  }
  if (f.type === 'select') return f.options?.find((o) => String(o.value) === String(value))?.label ?? value
  if (f.type === 'boolean') return value ? '是' : '否'
  if (f.type === 'money') return `¥${Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`
  if (f.type === 'percent') return `${Number(value)}%`
  if (f.type === 'progress') return `${Number(value)}%`
  if (f.type === 'duration') return fmtDuration(value)
  if (f.type === 'rating') return '★'.repeat(Math.max(0, Math.min(5, Number(value) || 0)))
  if (f.type === 'file') {
    const arr = Array.isArray(value) ? value : []
    return arr.map((x) => x?.name || x).join('、')
  }
  if (f.type === 'image') return String(value || '')
  if (Array.isArray(value)) return value.join('、')
  return String(value)
}

/** 关联记录的中文标签字段：优先名称类字段 */
function labelFieldOf(collectionName) {
  const fields = getFields(collectionName)
  const prefer = ['name', 'title', 'code']
  for (const key of prefer) {
    const hit = fields.find((f) => f.name === key)
    if (hit) return hit
  }
  return fields.find((f) => ['string', 'text', 'email'].includes(f.type)) || null
}

/**
 * 构造取数器：支持 {{字段}}、{{关联字段.子字段}}、{{today}} / {{today-7d}} 这类动态时间
 */
export function createResolver(collectionName) {
  const fields = getFields(collectionName)
  const fieldMap = new Map(fields.map((f) => [f.name, f]))
  const relCache = new Map()
  const labelCache = new Map()
  const userMap = new Map(
    all("SELECT username, name FROM sys_user").map((u) => [u.username, u.name || u.username])
  )

  async function relatedRecord(target, id) {
    const key = `${target}#${id}`
    if (!relCache.has(key)) {
      try {
        relCache.set(key, await getRecord(target, Number(id)))
      } catch {
        relCache.set(key, null)
      }
    }
    return relCache.get(key)
  }

  async function relationLabel(target, id) {
    const key = `${target}#${id}`
    if (labelCache.has(key)) return labelCache.get(key)
    const rec = await relatedRecord(target, id)
    const lf = labelFieldOf(target)
    const label = rec && lf ? display(lf, rec[lf.name], userMap) : rec ? `#${id}` : ''
    labelCache.set(key, label)
    return label
  }

  async function resolveToken(row, token) {
    // 动态时间
    if (/^(today|now|yesterday|tomorrow|workday|quarter_|last_quarter_|month_|year_|week_)/.test(token) || /^today[+-]\d+d$/.test(token)) {
      const out = resolveDateExpr(`{{${token}}}`, new Date())
      if (out) return out
    }
    const parts = token.split('.')
    const first = parts[0]
    if (first === 'id') return String(row.id ?? '')
    const field = fieldMap.get(first)
    if (!field) return ''

    // 关联字段展开：customer_id.level
    if (parts.length > 1) {
      if (field.type !== 'relation' || !field.relation_target) return ''
      const ids = Array.isArray(row[first]) ? row[first] : row[first] ? [row[first]] : []
      const targetFields = getFields(field.relation_target)
      const sub = targetFields.find((f) => f.name === parts[1])
      const out = []
      for (const id of ids) {
        const rec = await relatedRecord(field.relation_target, id)
        if (rec) out.push(display(sub, rec[parts[1]], userMap))
      }
      return out.join('、')
    }

    // 关联字段本身 → 显示对端名称
    if (field.type === 'relation' && field.relation_target) {
      const ids = Array.isArray(row[first]) ? row[first] : row[first] ? [row[first]] : []
      const out = []
      for (const id of ids) out.push(await relationLabel(field.relation_target, id))
      return out.join('、')
    }

    return display(field, row[first], userMap)
  }

  const renderCell = async function (row, text) {
    const raw = String(text ?? '')
    const matches = [...raw.matchAll(/\{\{\s*([\w.+-]+)\s*\}\}/g)]
    if (!matches.length) return esc(raw)
    let out = ''
    let last = 0
    for (const m of matches) {
      out += esc(raw.slice(last, m.index))
      out += esc(await resolveToken(row, m[1]))
      last = m.index + m[0].length
    }
    out += esc(raw.slice(last))
    return out
  }

  /** 取字段定义，用于判断是不是图片等特殊类型 */
  const fieldOf = (token) => fieldMap.get(String(token || '').split('.')[0]) || null

  /** 纯文本版（Excel 填充用，不做 HTML 转义） */
  const renderText = async function (row, text) {
    const raw = String(text ?? '')
    const matches = [...raw.matchAll(/\{\{\s*([\w.+-]+)\s*\}\}/g)]
    if (!matches.length) return raw
    let out = ''
    let last = 0
    for (const m of matches) {
      out += raw.slice(last, m.index)
      out += await resolveToken(row, m[1])
      last = m.index + m[0].length
    }
    out += raw.slice(last)
    return out
  }

  return { renderCell, renderText, fieldOf, resolveToken, fields }
}

const ROW_LABEL = { title: '标题行', header: '表头行', data: '数据行', footer: '页脚行', sub: '副标题行' }

const cellOf = (raw) => {
  if (raw === null || raw === undefined) return { text: '' }
  if (typeof raw === 'string' || typeof raw === 'number') return { text: String(raw) }
  return { ...raw, text: String(raw.text ?? '') }
}

const cellStyle = (cell) => {
  const parts = []
  if (cell.align) parts.push(`text-align:${cell.align}`)
  if (cell.valign) parts.push(`vertical-align:${cell.valign}`)
  if (cell.bold) parts.push('font-weight:700')
  if (cell.size) parts.push(`font-size:${Number(cell.size)}px`)
  if (cell.bg) parts.push(`background:${cell.bg}`)
  if (cell.color) parts.push(`color:${cell.color}`)
  return parts.length ? ` style="${parts.join(';')}"` : ''
}

/** 把模板渲染成可打印的 HTML（支持合并单元格、列宽比例、行高、图片） */
export async function renderTemplateHTML(template, collectionName, rows) {
  const cfg = template?.config || {}
  const grid = cfg.grid || {}
  const cols = Math.min(Math.max(Number(grid.cols) || 4, 1), 24)
  const list = Array.isArray(grid.rows) && grid.rows.length ? grid.rows : []
  const { renderCell, fieldOf } = createResolver(collectionName)

  const useRows = list.length
    ? list
    : [
        { type: 'title', cells: [cfg.title || template?.name || '数据表'] },
        { type: 'header', cells: getFields(collectionName).slice(0, cols).map((f) => f.title) },
        { type: 'data', cells: getFields(collectionName).slice(0, cols).map((f) => `{{${f.name}}}`) }
      ]

  const hasTitleRow = useRows.some((r) => (r.type || 'data') === 'title')
  const rowsToRender = useRows.slice()
  if (hasTitleRow && cfg.subtitle) {
    const i = rowsToRender.findIndex((r) => (r.type || 'data') === 'title')
    rowsToRender.splice(i + 1, 0, { type: 'sub', cells: [cfg.subtitle] })
  }

  /** 渲染一行里的所有单元格（处理合并与图片） */
  async function renderCells(rawCells, record, isHeader) {
    const arr = Array.isArray(rawCells) ? rawCells : []
    const out = []
    let used = 0
    for (const raw of arr) {
      if (used >= cols) break
      const cell = cellOf(raw)
      const span = Math.min(Math.max(Number(cell.span) || 1, 1), cols - used)
      const only = cell.text.trim().match(/^\{\{\s*([\w.+-]+)\s*\}\}$/)
      let html
      let extra = ''
      if (only && !isHeader) {
        const f = fieldOf(only[1])
        if (f && f.type === 'image') {
          const raw = await renderCell(record || {}, cell.text)
          // 多图：comma / JSON 数组 / 单张都能拆开
          let urls = []
          if (Array.isArray(raw)) urls = raw
          else if (typeof raw === 'string' && raw.trim()) {
            const t = raw.trim()
            if (t.startsWith('[')) urls = parseJsonSafe(t)
            else urls = t.split(',').map((x) => x.trim()).filter(Boolean)
          }
          urls = urls.map((u) => (u && typeof u === 'object' ? u.url : String(u))).filter(Boolean)
          html = urls.length
            ? `<div class="img-wrap">${urls
                .map((u) => `<img class="cell-img" src="${esc(u)}" alt="" />`)
                .join('')}</div>`
            : '<div class="img-empty">无图片</div>'
          extra = ' is-image'
        }
      }
      if (html === undefined) html = await renderCell(record || {}, cell.text)
      const tag = isHeader ? 'th' : 'td'
      out.push(`<${tag} colspan="${span}"${cellStyle(cell)} class="c${extra}">${html}</${tag}>`)
      used += span
    }
    if (used < cols) {
      const tag = isHeader ? 'th' : 'td'
      out.push(`<${tag} colspan="${cols - used}"></${tag}>`)
    }
    return out.join('')
  }

  const body = []
  for (const row of rowsToRender) {
    const type = row.type || 'data'
    const heightStyle = row.height ? ` style="height:${Number(row.height)}px"` : ''
    if (type === 'data') {
      for (const record of rows) {
        body.push(`<tr class="r-data"${heightStyle}>${await renderCells(row.cells, record)}</tr>`)
      }
      if (!rows.length) body.push(`<tr class="r-data"><td colspan="${cols}" class="empty">没有数据</td></tr>`)
      continue
    }
    if (type === 'title') {
      body.push(`<tr class="r-title"${heightStyle}>${await renderCells(row.cells, {}, false)}</tr>`)
      continue
    }
    if (type === 'sub') {
      body.push(`<tr class="r-sub"${heightStyle}>${await renderCells(row.cells, {}, false)}</tr>`)
      continue
    }
    if (type === 'footer') {
      body.push(`<tr class="r-footer"${heightStyle}>${await renderCells(row.cells, {}, false)}</tr>`)
      continue
    }
    body.push(`<tr class="r-head"${heightStyle}>${await renderCells(row.cells, {}, true)}</tr>`)
  }

  // 列宽比例（缺省等分）
  const rawWidths = Array.isArray(grid.widths) ? grid.widths.slice(0, cols) : []
  const weights = Array.from({ length: cols }, (_, i) => Math.max(Number(rawWidths[i]) || 1, 0.1))
  const sum = weights.reduce((a, b) => a + b, 0)
  const colgroup = `<colgroup>${weights.map((w) => `<col style="width:${((w / sum) * 100).toFixed(2)}%" />`).join('')}</colgroup>`

  const title = cfg.title || template?.name || '数据表'
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px 24px 28px; font-family: -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; color: #1f2430; background: #fff; }
  .doc-title { font-size: 19px; font-weight: 700; text-align: center; margin: 0 0 4px; }
  .doc-sub { font-size: 12px; color: #6b7280; text-align: center; margin: 0 0 14px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  td, th { border: 1px solid #b9c0cc; padding: 6px 9px; font-size: ${Number(grid.fontSize) || 12.5}px; word-break: break-word; vertical-align: middle; }
  table.dense td, table.dense th { padding: 4px 6px; }
  .r-title td { text-align: center; font-size: 20px; font-weight: 700; letter-spacing: 6px; border: none; padding: 8px 0; }
  .r-sub td { text-align: center; font-size: 12px; color: #6b7280; border: none; padding: 0 0 8px; }
  .r-head th { background: #f2f4f8; font-weight: 600; text-align: center; }
  .r-data td { height: 28px; }
  .r-footer td { border: none; padding-top: 12px; color: #4b5563; font-size: 12px; }
  .empty { text-align: center; color: #9aa3b2; }
  td.is-image { padding: 4px; text-align: center; vertical-align: middle; }
  .img-wrap { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; }
  .cell-img { display: block; max-width: 100%; max-height: 160px; object-fit: contain; }
  .img-empty { color: #b6becd; font-size: 12px; padding: 16px 0; }
  .meta { margin-top: 10px; font-size: 11px; color: #9aa3b2; text-align: right; }
  @media print {
    body { padding: 0; }
    @page { size: A4 landscape; margin: 10mm; }
  }
</style></head>
<body>
  ${cfg.title && !hasTitleRow ? `<h1 class="doc-title">${esc(cfg.title)}</h1>` : ''}
  ${cfg.subtitle && !hasTitleRow ? `<p class="doc-sub">${esc(cfg.subtitle)}</p>` : ''}
  <table class="${Number(grid.fontSize) && Number(grid.fontSize) <= 12 ? 'dense' : ''}">${colgroup}${body.join('')}</table>
  ${cfg.footer ? `<div class="meta">${esc(cfg.footer)}</div>` : ''}
  <div class="meta">打印时间 ${fmtDate(new Date())} · 共 ${rows.length} 条</div>
</body></html>`
}

export { ROW_LABEL }
