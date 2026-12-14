/**
 * 导出模板 × Excel：
 *   · gridToXlsx —— 把老的「格子版式」转成 .xlsx，好让人接着在 OnlyOffice 里改
 *   · fillXlsx   —— 把 {{字段}} 换成数据；数据行可以重复，也可以一条记录一页
 */
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import fs from 'node:fs'
import path from 'node:path'
import { get, run, getFields, DATA_DIR } from './db.js'
import { saveFile, getFileByKey, deleteFileByKey } from './files.js'
import { createResolver } from './template.js'

const NUMERIC = new Set(['number', 'money', 'percent', 'integer', 'rating', 'progress', 'duration'])
const THIN = { style: 'thin', color: { argb: 'FFB9C0CC' } }
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN }

/* 合并区里主格为空的单元格，exceljs 的 cell.text 会抛错，统一兜一下 */
const safeText = (cell) => {
  try {
    return String(cell?.text ?? '')
  } catch {
    const v = cell?.value
    if (v && typeof v === 'object' && 'formula' in v) return String(v.result ?? '')
    return ''
  }
}

const clone = (v) => (v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)))

const colLetter = (n) => {
  let s = ''
  let x = Number(n)
  while (x > 0) {
    const m = (x - 1) % 26
    s = String.fromCharCode(65 + m) + s
    x = Math.floor((x - 1) / 26)
  }
  return s
}
const colNumber = (letters) => {
  let n = 0
  for (const ch of String(letters).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}
const parseRange = (range) => {
  const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i.exec(String(range || '').trim())
  if (!m) return null
  return { c1: colNumber(m[1]), r1: Number(m[2]), c2: colNumber(m[3]), r2: Number(m[4]) }
}

/* -------------------------------------------------------------------------- */
/*  格子版式 → xlsx                                                            */
/* -------------------------------------------------------------------------- */

/**
 * @param {object} grid 版式 JSON（rows/cols/widths/fontSize）
 * @param {object} meta { title, cols: 字段数 }
 * @returns {Promise<Buffer>}
 */
export async function gridToXlsx(grid = {}, meta = {}) {
  const cols = Math.min(Math.max(Number(grid.cols) || 4, 1), 24)
  const rows = Array.isArray(grid.rows) && grid.rows.length ? grid.rows : []
  const fontSize = Number(grid.fontSize) || 11
  /* 图片字段的格子默认居中，照片贴着左边不好看 */
  const imageFields = new Set((meta.fields || []).filter((f) => f.type === 'image').map((f) => f.name))

  const wb = new ExcelJS.Workbook()
  wb.creator = 'LowCode Studio'
  const ws = wb.addWorksheet(String(meta.title || '模板').slice(0, 30), {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } }
  })

  const weights = Array.from({ length: cols }, (_, i) => Math.max(Number(grid.widths?.[i]) || 1, 0.1))
  const total = weights.reduce((a, b) => a + b, 0)
  weights.forEach((w, i) => {
    ws.getColumn(i + 1).width = Math.max(6, Math.round((w / total) * cols * 14))
  })

  let r = 1
  for (const row of rows) {
    const type = row.type || 'data'
    const xlRow = ws.getRow(r)
    /* 格子版式的行高是 px，Excel 里是 pt，换算一下别把表撑出两页 */
    if (row.height) xlRow.height = Math.round(Number(row.height) * 0.75)
    const cells = Array.isArray(row.cells) ? row.cells : []
    let used = 0
    for (const raw of cells) {
      if (used >= cols) break
      const cell = typeof raw === 'string' || typeof raw === 'number' ? { text: String(raw) } : raw || { text: '' }
      const span = Math.min(Math.max(Number(cell.span) || 1, 1), cols - used)
      const target = xlRow.getCell(used + 1)
      target.value = String(cell.text ?? '')
      const onlyToken = String(cell.text ?? '').trim().match(/^\{\{\s*([\w.+-]+)\s*\}\}$/)
      const isImageCell = !!(onlyToken && imageFields.has(onlyToken[1]))
      target.font = { size: Number(cell.size) || fontSize, bold: !!cell.bold, color: cell.color ? { argb: argbOf(cell.color) } : undefined }
      target.alignment = {
        horizontal:
          cell.align ||
          (isImageCell || type === 'title' || type === 'header' ? 'center' : 'left'),
        vertical: cell.valign || 'middle',
        wrapText: true
      }
      if (type === 'title') target.font = { size: Number(cell.size) || 16, bold: true }
      if (type === 'header') target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F4F8' } }
      if (cell.bg) target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argbOf(cell.bg) } }
      if (type !== 'title' && type !== 'footer') target.border = BORDER
      if (span > 1) {
        ws.mergeCells(r, used + 1, r, used + span)
        for (let c = used + 2; c <= used + span; c += 1) {
          const m = xlRow.getCell(c)
          m.border = BORDER
          if (target.fill) m.fill = clone(target.fill)
        }
      }
      used += span
    }
    if (type === 'title' && used < cols) {
      ws.mergeCells(r, 1, r, cols)
      const t = xlRow.getCell(1)
      t.alignment = { horizontal: 'center', vertical: 'middle' }
      t.font = { size: Number(cells[0]?.size) || 16, bold: true }
    }
    r += 1
  }

  if (!rows.length) {
    ws.getCell('A1').value = meta.title || '模板'
    ws.getCell('A1').font = { size: 16, bold: true }
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

function argbOf(color) {
  const s = String(color || '').trim()
  if (/^[0-9a-f]{6}$/i.test(s)) return `FF${s.toUpperCase()}`
  if (/^#[0-9a-f]{6}$/i.test(s)) return `FF${s.slice(1).toUpperCase()}`
  if (/^[0-9a-f]{8}$/i.test(s)) return s.toUpperCase()
  return 'FFFFFFFF'
}

/* -------------------------------------------------------------------------- */
/*  用数据填充 xlsx 模板                                                       */
/* -------------------------------------------------------------------------- */

const tokenRowsOf = (ws) => {
  const rows = []
  ws.eachRow({ includeEmpty: false }, (row, rn) => {
    let hit = false
    row.eachCell({ includeEmpty: false }, (cell) => {
      if (hasToken(cell)) hit = true
    })
    if (hit) rows.push(rn)
  })
  return rows
}
const hasToken = (cell) => {
  const v = cell?.value
  if (typeof v === 'string') return v.includes('{{')
  if (v && typeof v === 'object' && typeof v.richText?.map === 'function') {
    return v.richText.map((t) => t.text || '').join('').includes('{{')
  }
  return false
}
const textOf = (cell) => {
  const v = cell?.value
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v && typeof v === 'object' && Array.isArray(v.richText)) return v.richText.map((t) => t.text || '').join('')
  if (v && typeof v === 'object' && v.formula) return v.result ?? ''
  return safeText(cell)
}

/**
 * 把模板里的 {{字段}} 换成数据。
 * @param {Buffer} buffer 模板 .xlsx
 * @param {object} opts { collectionName, rows, layout: 'rows' | 'sheet', title }
 */

export async function fillXlsx(buffer, { collectionName, rows = [], layout = 'rows', title = '' } = {}) {
  const lap = (l) => {
  }
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const fields = getFields(collectionName)
  const { renderText, resolveToken, fieldOf } = createResolver(collectionName)
  /* 图片字段的单元格：等文字填完后单独插图 */
  const imageJobs = []
  const imageSeen = new Set()

  const renderCellValue = async (text, record, spot) => {
    const raw = String(text ?? '')
    const only = raw.trim().match(/^\{\{\s*([\w.+-]+)\s*\}\}$/)
    if (only) {
      const val = await resolveToken(record || {}, only[1])
      const f = fieldOf(only[1])
      if (f && f.type === 'image' && spot) {
        /* 合并单元格的每个格子都会读到同一个占位符，只按合并区左上角算一次 */
        const m = mergeMasterOf(spot.sheet, spot.r, spot.c)
        const key = `${spot.sheet.id}:${m.r}:${m.c}`
        if (!imageSeen.has(key)) {
          imageSeen.add(key)
          imageJobs.push({
            sheet: spot.sheet,
            r: m.r,
            c: m.c,
            urls: imageUrlsOf(record, f),
            /* 字段配置的「最多几张」决定了导出时怎么排格子 */
            limit: Number(f?.config?.maxCount) || 9
          })
        }
        return ''
      }
      if (f && NUMERIC.has(f.type) && val !== '' && Number.isFinite(Number(val))) return Number(val)
      return val
    }
    if (!raw.includes('{{')) return raw
    return renderText(record || {}, raw)
  }

  const recordName = (rec, i) => {
    const f = fields.find((x) => ['string', 'auto_number', 'email'].includes(x.type)) || fields[0]
    const v = f ? rec?.[f.name] : ''
    return String(v || `第${i + 1}条`).slice(0, 24)
  }

  const safeSheetName = (wb2, base) => {
    let name = String(base || 'Sheet').replace(/[[\]:*?/\\]/g, ' ').slice(0, 28) || 'Sheet'
    let n = 1
    let out = name
    while (wb2.getWorksheet(out)) out = `${name.slice(0, 26)}_${++n}`
    return out
  }

  const src = wb.worksheets[0]
  if (!src) return finish(wb)

  if (layout === 'sheet') {
    /* 一条记录一页：文档服务器转 PDF 时**只转第一张工作表**（多 sheet 只会出一页），
       所以改成「单张工作表里纵向堆叠每块内容 + 分页符」，一块就是一页 */
    const tpl = src
    const list = (rows.length ? rows : [{}]).map((r, i) => ({ ...r, __seq: i + 1, __total: rows.length }))
    const area = parseRange(String(tpl.pageSetup?.printArea || ''))
    const blockRows = Math.max(area?.r2 || 0, tpl.rowCount || 0, 1)
    const blockCols = Math.max(area?.c2 || 0, tpl.columnCount || 0, 1)
    const blockMerges = (tpl.model.merges || [])
      .map(parseRange)
      .filter((rg) => rg && rg.r1 >= 1 && rg.r2 <= blockRows && rg.c2 <= blockCols)
    const snap = snapshotRows(tpl, blockRows, blockCols)

    for (let i = 0; i < list.length; i += 1) {
      const base = i * blockRows + 1
      if (i > 0) {
        pasteRows(tpl, snap, base, blockMerges, i * blockRows)
      }
      await renderSheet(tpl, list[i], renderCellValue, base, base + blockRows - 1)
    }

    /* 打印区域铺到所有块，每块前面插一条横向分页符 */
    const lastRow = blockRows * list.length
    tpl.pageSetup.printArea = `A1:${colLetter(blockCols)}${lastRow}`
    /* 沿用模板里「将工作表调整为一页」的参数，只把页高改成「记录数」：
       每块正好一页，缩放比例与单条打印完全一致（都是 fit 算出来的，不自己拍数） */
    tpl.pageSetup.fitToPage = true
    tpl.pageSetup.fitToWidth = 1
    tpl.pageSetup.fitToHeight = Math.max(1, list.length)
    tpl.pageSetup.scale = undefined
    tpl.rowBreaks = []

    await placeImages(wb, imageJobs)
    return finish(wb)
  }

  // layout = rows：把含 {{}} 的行当作数据行，按记录重复
  const tokenRows = tokenRowsOf(src)
  if (!tokenRows.length) {
    return finish(wb)
  }
  const min = Math.min(...tokenRows)
  const max = Math.max(...tokenRows)
  /* 第一条到最后一条占位符行之间整块按记录重复（中间夹静态说明行也一起重复，符合「一张单据」的直觉） */
  const blockLen = max - min + 1
  const list = rows.length ? rows : [{}]

  // 记录模板块内容（值 + 样式）
  const snapshot = []
  for (let r = min; r <= max; r += 1) {
    const row = src.getRow(r)
    const cells = []
    row.eachCell({ includeEmpty: false }, (cell, c) => {
      cells.push({ c, value: clone(cell.value), style: clone(cell.style) })
    })
    snapshot.push({ height: row.height, cells })
  }

  const merges = (src.model.merges || []).slice()
  const extra = (list.length - 1) * blockLen

  if (extra > 0) {
    src.spliceRows(max + 1, 0, ...Array.from({ length: extra }, () => []))
  }

  // 写入每个记录（从下往上写，避免相互覆盖：其实行号已固定，正序即可）
  for (let i = 0; i < list.length; i += 1) {
    for (let b = 0; b < blockLen; b += 1) {
      const r = min + i * blockLen + b
      const row = src.getRow(r)
      const tpl = snapshot[b]
      if (tpl.height) row.height = tpl.height
      for (const item of tpl.cells) {
        const cell = row.getCell(item.c)
        cell.style = clone(item.style)
        if (item.value === null || item.value === undefined) {
          cell.value = null
          continue
        }
        const text = typeof item.value === 'string' ? item.value : textOf({ value: item.value })
        cell.value = text.includes('{{')
          ? await renderCellValue(text, list[i], { sheet: src, r, c: item.c })
          : clone(item.value)
      }
    }
  }

  // 重建合并区域：块内合并按记录复制，块下方整体下移
  for (const range of merges) {
    try {
      src.unMergeCells(range)
    } catch {
      /* ignore */
    }
  }
  for (const range of merges) {
    const rg = parseRange(range)
    if (!rg) continue
    if (rg.r2 < min) {
      safeMerge(src, rg.c1, rg.r1, rg.c2, rg.r2)
    } else if (rg.r1 > max) {
      safeMerge(src, rg.c1, rg.r1 + extra, rg.c2, rg.r2 + extra)
    } else if (rg.r1 >= min && rg.r2 <= max) {
      for (let i = 0; i < list.length; i += 1) {
        safeMerge(src, rg.c1, rg.r1 + i * blockLen, rg.c2, rg.r2 + i * blockLen)
      }
    } else {
      const start = rg.r1 < min ? rg.r1 : rg.r1
      const end = rg.r2 > max ? rg.r2 + extra : rg.r2
      safeMerge(src, rg.c1, start, rg.c2, end)
    }
  }

  if (title) src.name = String(title).slice(0, 30)
  await placeImages(wb, imageJobs)
  return finish(wb)
}

/** 统一收尾：按内容收打印区域 + 把图片裁切写进 drawing */
async function finish(wb) {
  for (const sheet of wb.worksheets) fitPrintArea(sheet)
  const out = Buffer.from(await wb.xlsx.writeBuffer())
  return applySrcRect(out, wb.worksheets.map((w) => w.__crops || []))
}

/** 按内容算 A1:最后一行/列，并给一个「一页宽」的兜底缩放 */
function fitPrintArea(ws) {
  if (!ws) return
  const setup = ws.pageSetup || {}
  let maxRow = 0
  let maxCol = 0
  /* 合并区里的从属格子会重复报主格的值（标题横跨几十列时会把范围撑爆），只认主格 */
  const isSlaveCell = (cell) => {
    try {
      return !!(cell.isMerged && cell.master && cell.master.address !== cell.address)
    } catch {
      return false
    }
  }
  ws.eachRow({ includeEmpty: false }, (row, rn) => {
    row.eachCell({ includeEmpty: false }, (cell, cn) => {
      if (isSlaveCell(cell)) return
      const v = cell.value
      /* 空字符串也算空，不然贴进来的空行会把打印区域撑出几十行 */
      const hasValue =
        v !== null &&
        v !== undefined &&
        !(typeof v === 'string' && v.trim() === '') &&
        safeText(cell).trim() !== ''
      if (hasValue || (ws._media || []).some((m) => m.range?.tl?.nativeRow === rn - 1 && m.range?.tl?.nativeCol === cn - 1)) {
        maxRow = Math.max(maxRow, rn)
        maxCol = Math.max(maxCol, cn)
      }
    })
  })
  /* 图片是浮在格子上的，也要算进范围 */
  for (const m of ws._media || []) {
    const tl = m.range?.tl
    if (!tl) continue
    maxRow = Math.max(maxRow, Number(tl.nativeRow || 0) + 1)
    maxCol = Math.max(maxCol, Number(tl.nativeCol || 0) + 1)
  }
  if (!maxRow || !maxCol) return
  /* 模板里已经设了打印区域就原样用：那是用户在 OnlyOffice 里调的，
     我们只负责照抄，绝不能自己「收敛/扩张」——一改就和打印预览对不上了 */
  if (setup.printArea) return
  if (setup.fitToPage === undefined || setup.fitToPage === null) {
    ws.pageSetup.fitToPage = true
    ws.pageSetup.fitToWidth = 1
    ws.pageSetup.fitToHeight = 0
  }
}

/* ------------------------------- 图片嵌入 -------------------------------- */

function imageUrlsOf(record, field) {
  const v = record?.[field.name]
  const list = Array.isArray(v) ? v : v ? [v] : []
  return list.map((x) => (x && typeof x === 'object' ? x.url : x)).filter(Boolean)
}

function readImageBuffer(url) {
  const s = String(url || '')
  const key = /^\/api\/file\/([a-zA-Z0-9_-]+)/.exec(s)
  if (key) {
    const f = getFileByKey(key[1])
    if (!f) return null
    return Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data || [])
  }
  if (s.startsWith('/uploads/')) {
    /* 支持二级目录（种子图在 /uploads/seed/xxx.png） */
    const rel = s.replace(/^\/uploads\//, '').split('?')[0]
    if (rel.includes('..')) return null
    try {
      return fs.readFileSync(path.join(DATA_DIR, 'uploads', rel))
    } catch {
      return null
    }
  }
  return null
}

function extOf(buf) {
  if (!buf || buf.length < 12) return ''
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png'
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpeg'
  if (buf.slice(0, 3).toString() === 'GIF') return 'gif'
  return ''
}

function imageSize(buf) {
  try {
    if (extOf(buf) === 'png') return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
    if (extOf(buf) === 'gif') return [buf.readUInt16LE(6), buf.readUInt16LE(8)]
    if (extOf(buf) === 'jpeg') {
      let i = 2
      while (i < buf.length - 8) {
        if (buf[i] !== 0xff) {
          i += 1
          continue
        }
        const marker = buf[i + 1]
        const len = buf.readUInt16BE(i + 2)
        if (marker >= 0xc0 && marker <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
        i += 2 + len
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

/**
 * 把图片摆进单元格：按格子现有大小等比缩放，多张自动排成网格。
 * 网格列数跟着「字段配置的最大张数」走（9 张 → 3×3，4 张 → 2×2），
 * 水平按单元格对齐、整体垂直居中；绝不改行高列宽，导出与打印预览一致。
 */
async function placeImages(wb, jobs) {
  for (const job of jobs || []) {
    const ws = job.sheet
    if (!ws || !job.urls?.length) continue
    const area = mergeAreaOf(ws, job.r, job.c)
    /* 格子内留白：图和边框、图和图之间都要有间距，不然会糊成一片 */
    const PAD = 12
    const GAP = 24
    const colW = area.widthPx
    const boxW = Math.max(16, colW - PAD * 2)
    /* 高度按整个合并区算（图片格常常是纵向合并几十行，只看第一行会把图压成一条） */
    const availH = Math.max(16, area.heightPx - PAD * 2)

    /* 先把能读的图读出来（读不到就跳过，不影响其它列）；上限只为防呆 */
    const items = job.urls
      .slice(0, 48)
      .map((u) => {
        const buf = readImageBuffer(u)
        const ext = extOf(buf)
        if (!buf || !ext) return null
        const size = imageSize(buf) || [4, 3]
        return { buf, ext, w: size[0], h: size[1] }
      })
      .filter(Boolean)
    if (!items.length) continue

    /* 一格多图统一「竖排」：横向并排在某些渲染器里会重叠，纵向偏移才可靠；
       格子够高时每张能占满宽度，不够高就等比缩小，至少不会叠在一起 */
    const gap = GAP
    const cols = 1
    const rows = items.length
    const tileW = Math.max(8, boxW)
    const tileH = Math.max(8, (availH - gap * (rows - 1)) / rows)
    const rowHeightFit = []
    for (let rr = 0; rr < rows; rr += 1) {
      const it = items[rr]
      rowHeightFit[rr] = Math.max(6, Math.floor(Math.min(tileH, tileW / (it.w / it.h))))
    }
    const blockW = cols * tileW + (cols - 1) * gap
    const blockH = rows * tileH + (rows - 1) * gap

    const blockStartY = PAD + (availH - blockH) / 2
    /* 一律从左边距起排：居中/靠右最容易因为列宽估算误差把图推到右边 */
    const cursorX = PAD

    items.forEach((it, i) => {
      const col = i % cols
      const rowIdx = Math.floor(i / cols)
      /* 最后一行数量不足时，整行在格子内居中，别挤在最左边 */
      const inRow = Math.min(cols, items.length - rowIdx * cols)
      const rowPad = inRow < cols ? ((cols - inRow) * (tileW + gap)) / 2 : 0
      /* 等比完整显示（不裁切、不拉伸）；同一行的图统一高度，四周与图之间都留白 */
      const commonH = rowHeightFit[rowIdx] || Math.min(tileH, tileW / (it.w / it.h))
      const height = Math.max(8, Math.round(commonH))
      const width = Math.max(8, Math.round(it.w * (height / it.h)))
      const x = cursorX + rowPad + col * (tileW + gap) + Math.max(0, (tileW - width) / 2)
      const y = blockStartY + rowIdx * (tileH + gap) + Math.max(0, (tileH - height) / 2)
      try {
        const id = wb.addImage({ buffer: it.buf, extension: it.ext })
        ws.addImage(id, {
          /* 横向用像素偏移（列宽估算容易把图推偏，不能再按列走）；
             纵向要落到「具体的行」上，否则渲染器会把行偏移截断、图全堆到格子顶上 */
          tl: rowAnchor(ws, job.r, job.c, x, y),
          ext: { width, height },
          editAs: 'oneCell'
        })
      } catch {
        /* 单张失败不影响导出 */
      }
    })
  }
}

/** 单元格横向对齐（合并区以左上角的样式为准）；没设过就按居中放图，照片居中更好看 */
function alignOf(cell) {
  const a = cell?.alignment?.horizontal
  if (a === 'center' || a === 'centerContinuous') return 'center'
  if (a === 'right') return 'right'
  if (a === 'left') return 'left'
  return 'center'
}

/** 该单元格横向合并了几列（含自身），没有合并就是 1 */
function mergeSpanAt(ws, r, c) {
  const m = mergeMasterOf(ws, r, c)
  return m.span
}

/** 横向锚在合并区首列（用像素偏移），纵向走到具体行，避免行偏移被截断 */
function rowAnchor(ws, r, c, dx, dy) {
  let row = r
  let y = dy
  for (let guard = 0; guard < 200; guard += 1) {
    const h = ((ws.getRow(row).height || 15) * 4) / 3
    if (y < h) break
    y -= h
    row += 1
  }
  return {
    nativeCol: c - 1,
    nativeColOff: Math.round(Math.max(0, dx) * 9525),
    nativeRow: row - 1,
    nativeRowOff: Math.round(Math.max(0, y) * 9525)
  }
}

/** 把「像素偏移」换算成 anchor：走到具体列/行，偏移落在格子内部，避免被截断 */
function anchorAt(ws, r, c, dx, dy) {
  let col = c
  let x = dx
  while (x >= (ws.getColumn(col).width || 10) * 7 + 5) {
    x -= (ws.getColumn(col).width || 10) * 7 + 5
    col += 1
  }
  let row = r
  let y = dy
  while (y >= ((ws.getRow(row).height || 15) * 4) / 3) {
    y -= ((ws.getRow(row).height || 15) * 4) / 3
    row += 1
  }
  return {
    nativeCol: col - 1,
    nativeColOff: Math.round(Math.max(0, x) * 9525),
    nativeRow: row - 1,
    nativeRowOff: Math.round(Math.max(0, y) * 9525)
  }
}

/** 合并区（含跨行）的实际像素尺寸：图要按整块区域自适应，不能只看第一行 */
function mergeAreaOf(ws, r, c) {
  const m = mergeMasterOf(ws, r, c)
  const rg = parseRange(rangeOf(ws, r, c))
  const r2 = rg ? rg.r2 : r
  let widthPx = 0
  for (let i = m.c; i < m.c + m.span; i += 1) widthPx += (ws.getColumn(i).width || 10) * 7 + 5
  let heightPx = 0
  for (let row = r; row <= r2; row += 1) heightPx += ((ws.getRow(row).height || 15) * 4) / 3
  return { r, c, c1: m.c, span: m.span, r2, widthPx: Math.max(24, widthPx), heightPx: Math.max(16, heightPx) }
}

/** 找到覆盖该单元格的合并区字符串 */
function rangeOf(ws, r, c) {
  for (const range of ws.model.merges || []) {
    const rg = parseRange(range)
    if (rg && r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2) return range
  }
  return null
}

/** 找到单元格所在的合并区，返回左上角与跨列数 */
function mergeMasterOf(ws, r, c) {
  for (const range of ws.model.merges || []) {
    const rg = parseRange(range)
    if (!rg) continue
    if (r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2) {
      return { r: rg.r1, c: rg.c1, span: Math.max(1, rg.c2 - rg.c1 + 1) }
    }
  }
  return { r, c, span: 1 }
}

function safeMerge(ws, c1, r1, c2, r2) {
  if (c1 === c2 && r1 === r2) return
  try {
    ws.mergeCells(r1, c1, r2, c2)
  } catch {
    /* 区域冲突就跳过，不影响数据 */
  }
}

async function renderSheet(ws, record, renderCellValue, from = 0, to = 0) {
  const jobs = []
  ws.eachRow({ includeEmpty: false }, (row, rn) => {
    if (from && rn < from) return
    if (to && rn > to) return
    row.eachCell({ includeEmpty: false }, (cell, c) => {
      /* 合并区里每个从属格都重复报主格的占位符，之前 1490 个 job、单块要 20 秒；
         只认主格后降到几十个 */
      if (isMergeSlave(cell)) return
      if (!hasToken(cell)) return
      jobs.push({ cell, text: textOf(cell), spot: { sheet: ws, r: rn, c } })
    })
  })
  for (const job of jobs) {
    job.cell.value = await renderCellValue(job.text, record, job.spot)
  }
}

/** 常见纸张（pt）——只用于算「一块能否落在一页里」，认不出就按 A4 */
const PAPER_PT = { 9: [842, 595], 8: [1191, 842], 11: [1224, 792], 1: [792, 612] }

function paperPt(paperSize, orientation) {
  const p = PAPER_PT[Number(paperSize)] || PAPER_PT[9]
  return orientation === 'portrait' ? [p[1], p[0]] : [p[0], p[1]]
}

function colPt(ws, c) {
  const w = ws.getColumn(c).width || ws.properties?.defaultColWidth || 8.43
  return (Math.round(w * 7) + 5) * 0.75
}

/** 让「一整块」正好放进一页所需的缩放（宽、高都要满足，留 2% 余量） */
function blockScale(ws, blockRows, blockCols) {
  const ps = ws.pageSetup || {}
  const [pw, ph] = paperPt(ps.paperSize, ps.orientation)
  const mg = ps.margins || {}
  const availW = pw - (Number(mg.left) || 0.7) * 72 - (Number(mg.right) || 0.7) * 72
  const availH = ph - (Number(mg.top) || 0.75) * 72 - (Number(mg.bottom) || 0.75) * 72
  let w = 0
  for (let c = 1; c <= blockCols; c += 1) w += colPt(ws, c)
  let h = 0
  for (let r = 1; r <= blockRows; r += 1) {
    h += Number(ws.getRow(r).height) || Number(ws.properties?.defaultRowHeight) || 15
  }
  if (!w || !h) return 1
  return Math.max(0.1, Math.min(1, Math.min(availW / w, availH / h) * 0.98))
}

/** 合并区里的从属格：它的值是主格的副本，重复处理会极慢（且没意义） */
function isMergeSlave(cell) {
  try {
    return !!(cell.isMerged && cell.master && cell.master.address !== cell.address)
  } catch {
    return false
  }
}

/** 把 1..rows 的「一块」内容拍成快照（值 + 样式 + 行高），空值但有边框的格子也要留 */
function snapshotRows(ws, rows, cols) {
  const out = []
  for (let r = 1; r <= rows; r += 1) {
    const row = ws.getRow(r)
    const cells = []
    for (let c = 1; c <= cols; c += 1) {
      const cell = row.getCell(c)
      const style = cell.style || {}
      const hasStyle = Object.keys(style).length > 0
      if ((cell.value === null || cell.value === undefined) && !hasStyle) continue
      cells.push({ c, value: cell.value === undefined ? null : clone(cell.value), style: hasStyle ? clone(style) : {} })
    }
    out.push({ height: row.height, cells })
  }
  return out
}

/** 把快照贴到 atRow 开始的位置，并平移合并区（dy 为行偏移） */
function pasteRows(ws, snap, atRow, blockMerges, dy) {
  snap.forEach((rowSnap, i) => {
    const row = ws.getRow(atRow + i)
    if (rowSnap.height) row.height = rowSnap.height
    for (const it of rowSnap.cells) {
      const cell = row.getCell(it.c)
      cell.style = clone(it.style || {})
      cell.value = it.value === null ? null : clone(it.value)
    }
  })
  for (const rg of blockMerges) safeMerge(ws, rg.c1, rg.r1 + dy, rg.c2, rg.r2 + dy)
  /* 合并会把区域里的样式统一成主格，右/下框线（记在边角格上）会被吃掉，按快照补回来 */
  for (const rg of blockMerges) {
    const borderOf = (r, c) => snap[r - 1]?.cells.find((x) => x.c === c)?.style?.border
    const box = {}
    const put = (side, b) => {
      if (b && b[side] && b[side].style) box[side] = clone(b[side])
    }
    put('left', borderOf(rg.r1, rg.c1) || borderOf(rg.r2, rg.c1))
    put('right', borderOf(rg.r1, rg.c2) || borderOf(rg.r2, rg.c2))
    put('top', borderOf(rg.r1, rg.c1) || borderOf(rg.r1, rg.c2))
    put('bottom', borderOf(rg.r2, rg.c1) || borderOf(rg.r2, rg.c2))
    if (Object.keys(box).length) {
      const master = ws.getCell(rg.r1 + dy, rg.c1)
      master.border = { ...clone(master.border || {}), ...box }
    }
  }
}

async function copySheet(src, dst) {
  const maxRow = src.rowCount || 0
  const maxCol = src.columnCount || 0
  for (let r = 1; r <= maxRow; r += 1) {
    const srow = src.getRow(r)
    const drow = dst.getRow(r)
    if (srow.height) drow.height = srow.height
    for (let c = 1; c <= maxCol; c += 1) {
      const s = srow.getCell(c)
      const d = drow.getCell(c)
      if (s.value !== null && s.value !== undefined) d.value = clone(s.value)
      if (s.style) d.style = clone(s.style)
    }
  }
  for (let c = 1; c <= maxCol; c += 1) {
    const w = src.getColumn(c).width
    if (w) dst.getColumn(c).width = w
  }
  for (const range of src.model.merges || []) {
    const rg = parseRange(range)
    if (rg) safeMerge(dst, rg.c1, rg.r1, rg.c2, rg.r2)
  }
  /* exceljs 合并时会把区域里所有格子的样式统一成主格的样式，
     于是合并区右/下边那条框线（原本记在边角格上）就被吃掉了 —— 打印出来右侧没框线。
     这里按源表把合并区四条边重新补到主格上 */
  for (const range of src.model.merges || []) {
    const rg = parseRange(range)
    if (!rg) continue
    const cellAt = (r, c) => {
      try {
        return src.getCell(r, c)
      } catch {
        return null
      }
    }
    const tl = cellAt(rg.r1, rg.c1)
    const tr = cellAt(rg.r1, rg.c2)
    const bl = cellAt(rg.r2, rg.c1)
    const br = cellAt(rg.r2, rg.c2)
    const master = dst.getCell(rg.r1, rg.c1)
    const box = clone(master.border || {})
    const take = (side, ...cands) => {
      for (const c of cands) {
        const sd = c?.border?.[side]
        if (sd?.style) {
          box[side] = clone(sd)
          return
        }
      }
    }
    take('left', tl, bl)
    take('right', tr, br)
    take('top', tl, tr)
    take('bottom', bl, br)
    master.border = box
  }
  /* 打印设置要逐项搬过去：JSON 克隆会丢掉 printArea / 打印标题这类挂在表上的属性，
     丢了就会出现「编辑器里打印正常、页面导出排版全变」 */
  const ps = src.pageSetup || {}
  /* 「将工作表调整为一页」时 pageSetup 里常同时留着旧的手动缩放比例（scale="89"），
     文档服务器会拿 scale 当准、把 fitToWidth/fitToHeight 当无效，结果打印溢出到页外；
     这里在 fit 生效时把 scale 去掉，逼它按「一页」算缩放 */
  const useFit = !!(ps.fitToPage || ps.fitToWidth || ps.fitToHeight)
  dst.pageSetup = {
    ...clone(ps),
    margins: clone(ps.margins || { left: 0.7, right: 0.7, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 }),
    paperSize: ps.paperSize,
    orientation: ps.orientation,
    fitToPage: useFit ? true : ps.fitToPage,
    fitToWidth: ps.fitToWidth,
    fitToHeight: ps.fitToHeight,
    scale: useFit ? undefined : ps.scale,
    horizontalDpi: ps.horizontalDpi,
    verticalDpi: ps.verticalDpi
  }
  /* 默认列宽/行高也照抄：默认行高 15 会让 39 行整体高出一截 */
  if (src.properties) {
    dst.properties.defaultRowHeight = src.properties.defaultRowHeight
    dst.properties.defaultColWidth = src.properties.defaultColWidth
    dst.properties.dyDescent = src.properties.dyDescent
    dst.properties.outlineLevelCol = src.properties.outlineLevelCol
  }
  if (ps.printArea) dst.pageSetup.printArea = ps.printArea
  if (ps.printTitlesRow) dst.pageSetup.printTitlesRow = ps.printTitlesRow
  if (src.views?.length) dst.views = clone(src.views)
}

/* -------------------------------------------------------------------------- */
/*  模板文件存取（xlsx 存在 sys_file 里）                                       */
/* -------------------------------------------------------------------------- */

export function templateXlsx(template) {
  if (!template?.xlsx_key) return null
  const f = getFileByKey(template.xlsx_key)
  if (!f) return null
  return Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data || [])
}

/** 没有格子版式时的起手式：表头 + 一行占位符（取前 6 个字段） */
function starterGrid(collectionName, title) {
  const fields = getFields(collectionName).filter((f) => !['created_at', 'updated_at'].includes(f.type))
  const picked = fields.slice(0, 6)
  const cols = Math.max(2, picked.length || 3)
  const pad = (arr) => Array.from({ length: cols }, (_, i) => arr[i] || { text: '' })
  return {
    cols,
    widths: null,
    fontSize: 11.5,
    rows: [
      { type: 'title', cells: [{ text: title || '单据' }] },
      { type: 'header', cells: pad(picked.map((f) => ({ text: f.title }))) },
      { type: 'data', cells: pad(picked.map((f) => ({ text: `{{${f.name}}}` }))) }
    ]
  }
}

/** 没有 xlsx 就先从格子版式生成一份，保证打开编辑器时有内容 */
export async function ensureTemplateXlsx(template, actor = '') {
  const exist = templateXlsx(template)
  if (exist) return exist
  const cfg = template.config || {}
  const grid = cfg.grid?.rows?.length ? cfg.grid : starterGrid(template.collection_name, cfg.title || template.name)
  const buf = await gridToXlsx(grid, { title: template.name, fields: getFields(template.collection_name) })
  storeTemplateXlsx(template, buf, actor)
  return buf
}

/** 存回模板 xlsx（同时清掉旧文件） */
export function storeTemplateXlsx(template, buf, actor = '') {
  const saved = saveFile({
    name: `${template.name || 'template'}.xlsx`,
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buf,
    kind: 'template',
    actor
  })
  const old = template.xlsx_key
  const rev = Number(template.xlsx_rev || 0) + 1
  run("UPDATE sys_export_template SET xlsx_key=?, xlsx_rev=?, xlsx_at=datetime('now','localtime') WHERE id=?", [
    saved.key,
    rev,
    template.id
  ])
  if (old && old !== saved.key) {
    try {
      deleteFileByKey(old)
    } catch {
      /* ignore */
    }
  }
  return { key: saved.key, rev }
}

export function dropTemplateXlsx(template) {
  if (!template?.xlsx_key) return 0
  try {
    deleteFileByKey(template.xlsx_key)
    return 1
  } catch {
    return 0
  }
}

/** 校验并读出工作表名（导入用户自己做好的 Excel 时用） */
export async function inspectXlsx(buf) {
  if (!buf || buf.length < 4 || buf.slice(0, 2).toString() !== 'PK') throw new Error('请上传 .xlsx 文件')
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf)
  } catch {
    throw new Error('这个文件打不开，确认是 .xlsx（不是 .xls / .et）')
  }
  const sheets = wb.worksheets.map((w) => w.name)
  if (!sheets.length) throw new Error('文件里没有工作表')
  return { sheets, sheet: sheets[0] }
}

export function readTemplate(id) {  const t = get('SELECT * FROM sys_export_template WHERE id = ?', [id])
  if (!t) return null
  try {
    t.config = t.config ? JSON.parse(t.config) : {}
  } catch {
    t.config = {}
  }
  return t
}

/** 按内容重设打印区域（忽略已存的 Print_Area），返回新的区域写法 */
export async function refitPrintArea(buffer) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const info = []
  for (const ws of wb.worksheets) {
    const before = ws.pageSetup?.printArea || ''
    /* 先清掉，fitPrintArea 才会重算 */
    ws.pageSetup.printArea = ''
    fitPrintArea(ws)
    info.push({ sheet: ws.name, before, after: ws.pageSetup.printArea })
  }
  const first = info[0] || { before: '', after: '' }
  return { buf: Buffer.from(await wb.xlsx.writeBuffer()), area: first.after, before: first.before }
}

/**
 * 把裁切比例写进 drawing XML 的 <a:srcRect>：
 * 图片按格子铺满（ext = 格子大小），再裁掉溢出部分，视觉上就是「自适应格子」。
 */
async function applySrcRect(buffer, cropsBySheet) {
  const plans = (cropsBySheet || []).filter((c) => c && c.length)
  if (!plans.length) return buffer
  try {
    const zip = await JSZip.loadAsync(buffer)
    /* exceljs 按工作表顺序生成 drawing1/2/...，这里按编号排序后用同样的顺序对号入座 */
    const drawings = Object.keys(zip.files)
      .filter((f) => /^xl\/drawings\/drawing\d+\.xml$/.test(f))
      .sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
    for (let i = 0; i < drawings.length && i < plans.length; i += 1) {
      const crops = plans[i]
      const drawXml = await zip.file(drawings[i]).async('string')
      let cursor = 0
      const patched = drawXml.replace(/<a:blip\b[^>]*\/>/g, (tag) => {
        if (cursor >= crops.length) return tag
        const c = crops[cursor]
        cursor += 1
        if (!c) return tag
        const f = (n) => Math.round(Math.min(0.49, Math.max(0, n)) * 100000) / 100000
        return `${tag}<a:srcRect l="${f(c.l)}" t="${f(c.t)}" r="${f(c.r)}" b="${f(c.b)}"/>`
      })
      zip.file(drawings[i], patched)
    }
    return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  } catch (e) {
    return buffer
  }
}
