/**
 * Excel（.xlsx）导出：用 exceljs 生成带表头样式、列宽、冻结首行、筛选器的表格。
 * 与 CSV 导出共用同一份数据（fetchRows / exportRows 的模板列配置）。
 */
import ExcelJS from 'exceljs'
import { getFields } from './db.js'
import { formatCell } from './data.js'

const NUMERIC = new Set(['number', 'money', 'percent', 'integer', 'rating', 'progress', 'duration'])

/** 把导出模板的列配置归一化：没有模板就用全部字段 */
function pickColumns(fields, template) {
  const tplCols = Array.isArray(template?.config?.columns) ? template.config.columns : null
  if (tplCols && tplCols.length) {
    return tplCols
      .map((c) => {
        const f = fields.find((x) => x.name === c.field)
        return f ? { field: f, title: c.title || f.title } : null
      })
      .filter(Boolean)
  }
  return fields.map((f) => ({ field: f, title: f.title }))
}

/** 单元格取值：数字给 number（便于在 Excel 里求和），其它给文本 */
function cellValue(field, value) {
  if (value === null || value === undefined || value === '') return ''
  if (field.type === 'boolean') return value ? '是' : '否'
  if (NUMERIC.has(field.type) && Number.isFinite(Number(value)) && !Array.isArray(value)) return Number(value)
  return formatCell(field, value) ?? ''
}

/**
 * @param {object} col 集合元数据 { name, title }
 * @param {Array} rows 已序列化的记录
 * @param {object|null} template 导出模板
 * @returns {Promise<Buffer>}
 */
export async function buildXlsx(col, rows, template = null) {
  const fields = getFields(col.name)
  const cols = pickColumns(fields, template)
  const cfg = template?.config || {}

  const wb = new ExcelJS.Workbook()
  wb.creator = 'LowCode Studio'
  wb.created = new Date()
  const ws = wb.addWorksheet((cfg.title || col.title || '数据').slice(0, 30), {
    views: [{ state: 'frozen', ySplit: cfg.title ? 2 : 1 }]
  })

  // 标题行（可选）
  if (cfg.title) {
    const r = ws.addRow([cfg.title])
    r.font = { bold: true, size: 14 }
    r.alignment = { horizontal: 'center', vertical: 'middle' }
    ws.mergeCells(r.number, 1, r.number, Math.max(cols.length, 1))
    r.height = 26
  }

  // 表头
  const header = ws.addRow(cols.map((c) => c.title))
  header.font = { bold: true }
  header.alignment = { horizontal: 'center', vertical: 'middle' }
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F4F8' } }
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFB9C0CC' } },
      left: { style: 'thin', color: { argb: 'FFB9C0CC' } },
      bottom: { style: 'thin', color: { argb: 'FFB9C0CC' } },
      right: { style: 'thin', color: { argb: 'FFB9C0CC' } }
    }
  })

  // 数据行
  for (const row of rows) {
    ws.addRow(cols.map((c) => cellValue(c.field, row[c.field.name])))
  }

  // 页脚（可选）
  if (cfg.footer) {
    ws.addRow([])
    const r = ws.addRow([cfg.footer])
    r.font = { color: { argb: 'FF6B7280' }, size: 10 }
    ws.mergeCells(r.number, 1, r.number, Math.max(cols.length, 1))
  }

  // 列宽：按表头与内容长度估算（中文按 2 个字符宽）
  const widthOf = (v) => {
    const s = String(v ?? '')
    let w = 0
    for (const ch of s) w += /[\u4e00-\u9fa5]/.test(ch) ? 2 : 1
    return w
  }
  cols.forEach((c, i) => {
    let max = widthOf(c.title)
    for (const row of rows.slice(0, 200)) {
      max = Math.max(max, widthOf(cellValue(c.field, row[c.field.name])))
    }
    ws.getColumn(i + 1).width = Math.min(Math.max(max + 2, 9), 46)
  })

  // 自动筛选（表头行）
  if (rows.length) {
    const headerRow = cfg.title ? 2 : 1
    ws.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow, column: Math.max(cols.length, 1) }
    }
  }

  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}
