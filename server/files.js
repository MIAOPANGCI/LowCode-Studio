/**
 * 附件与图片：统一存进数据库（sys_file 表，BLOB）。
 *
 * 以前文件落在 data/uploads 目录、库里只存 URL，删数据时文件没人管，越攒越多。
 * 现在：
 *   1. 上传 → 直接写 sys_file，URL 形如 /api/file/<随机 key>（key 不可猜）；
 *   2. 删记录 / 从字段里移除图片 / 删字段 / 删数据表 → 自动清理没人再引用的文件；
 *   3. 备份只需要一个 .db 文件，图片附件跟着一起走；
 *   4. 老的 /uploads/xxx 磁盘文件仍可访问，清理逻辑也兼容。
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { all, get, run, getFields, driverOf, tableOf, DATA_DIR } from './db.js'

const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
export const FILE_TYPES = new Set(['image', 'file'])

/** 公开访问路径（key 随机，不可枚举） */
export const fileUrl = (key) => `/api/file/${key}`

/** 从 URL 里解析出 sys_file.file_key；不是库内文件返回空串 */
export function keyOfUrl(url) {
  const m = /^\/api\/file\/([a-zA-Z0-9_-]{12,64})(?:\?.*)?$/.exec(String(url || '').trim())
  return m ? m[1] : ''
}

export const isLegacyUrl = (url) => /^\/uploads\/[^/]+$/.test(String(url || '').trim())

/** 旧磁盘文件路径（只取 basename，防目录穿越） */
function legacyPath(url) {
  const name = path.basename(String(url || '').replace(/^\/uploads\//, ''))
  return name ? path.join(UPLOAD_DIR, name) : ''
}

export function saveFile({ name = 'file', mime = 'application/octet-stream', buf, kind = 'upload', actor = '' }) {
  const key = crypto.randomBytes(12).toString('hex')
  run(
    'INSERT INTO sys_file (file_key,name,mime,size,data,kind,created_by) VALUES (?,?,?,?,?,?,?)',
    [key, String(name).slice(0, 200), String(mime || 'application/octet-stream').slice(0, 120), buf.length, buf, kind, actor]
  )
  return { key, url: fileUrl(key), name, size: buf.length, mime }
}

export function getFileByKey(key) {
  if (!key) return null
  return get('SELECT * FROM sys_file WHERE file_key = ?', [String(key)])
}

export function deleteFileByKey(key) {
  const r = get('SELECT id FROM sys_file WHERE file_key = ?', [String(key || '')])
  if (!r) return 0
  run('DELETE FROM sys_file WHERE file_key = ?', [String(key)])
  return 1
}

/** 取一条记录里某个图片/附件字段引用的所有 URL */
export function urlsOfValue(field, value) {
  if (value === null || value === undefined || value === '') return []
  const out = []
  const push = (v) => {
    if (!v) return
    if (typeof v === 'object') {
      if (v.url) out.push(String(v.url))
      return
    }
    const s = String(v).trim()
    if (!s) return
    if (s.startsWith('[') || s.startsWith('{')) {
      try {
        const arr = JSON.parse(s)
        if (Array.isArray(arr)) return arr.forEach(push)
        if (arr?.url) return push(arr)
        return
      } catch {
        /* 落回字符串处理 */
      }
    }
    out.push(s)
  }
  if (field.type === 'file' || field.type === 'image') {
    if (Array.isArray(value)) value.forEach(push)
    else push(value)
  }
  return out.map((u) => u.split('?')[0]).filter(Boolean)
}

/** 一条记录（多字段）里引用的所有文件 URL */
export function urlsOfRecord(fields, record, onlyFields = null) {
  const out = []
  for (const f of fields) {
    if (!FILE_TYPES.has(f.type)) continue
    if (onlyFields && !onlyFields.includes(f.name)) continue
    out.push(...urlsOfValue(f, record?.[f.name]))
  }
  return [...new Set(out)]
}

/**
 * 是否还有别处引用这个文件（key 或老路径）。
 * 会扫：所有数据表的图片/附件字段、系统设置（logo / 登录背景）、导出模板的 xlsx。
 */
async function referencedSomewhere(keyOrUrl) {
  const needle = `%${String(keyOrUrl).replace(/[%_]/g, (c) => '\\' + c)}%`
  // 系统设置里的 logo、登录页背景图
  const inSetting = get("SELECT 1 AS x FROM sys_setting WHERE value LIKE ? LIMIT 1", [needle])
  if (inSetting) return true
  // 导出模板的 OnlyOffice 文件
  const inTemplate = get('SELECT 1 AS x FROM sys_export_template WHERE xlsx_key = ? LIMIT 1', [String(keyOrUrl)])
  if (inTemplate) return true

  const cols = all('SELECT name FROM sys_collection')
  for (const c of cols) {
    let fields = []
    try {
      fields = getFields(c.name).filter((f) => FILE_TYPES.has(f.type))
    } catch {
      continue
    }
    if (!fields.length) continue
    try {
      const drv = await driverOf(c.name)
      const where = fields.map((f) => `COALESCE(${drv.quote(f.name)}, '') LIKE ?`).join(' OR ')
      const rows = await drv.query(
        `SELECT 1 AS x FROM ${drv.quote(tableOf(c.name))} WHERE ${where} LIMIT 1`,
        fields.map(() => needle)
      )
      if (rows.length) return true
    } catch {
      /* 数据源连不上就当作没引用，交给人工清理 */
    }
  }
  return false
}

/** 删掉一批 URL 指向的文件（仍被别处引用就跳过） */
export async function purgeUrls(urls) {
  let removed = 0
  for (const url of new Set(urls.filter(Boolean))) {
    const key = keyOfUrl(url)
    if (key) {
      if (await referencedSomewhere(key)) continue
      const f = getFileByKey(key)
      if (!f) continue
      deleteFileByKey(key)
      removed += 1
      continue
    }
    if (isLegacyUrl(url)) {
      if (await referencedSomewhere(url)) continue
      const p = legacyPath(url)
      if (p && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p)
          removed += 1
        } catch {
          /* 文件被占用就算了 */
        }
      }
    }
  }
  return removed
}

/** 统计库里文件占用 */
export function fileStats() {
  const row = get('SELECT COUNT(*) AS n, COALESCE(SUM(size),0) AS bytes FROM sys_file') || {}
  let legacy = 0
  let legacyBytes = 0
  try {
    for (const name of fs.readdirSync(UPLOAD_DIR)) {
      const p = path.join(UPLOAD_DIR, name)
      const st = fs.statSync(p)
      if (st.isFile()) {
        legacy += 1
        legacyBytes += st.size
      }
    }
  } catch {
    /* 目录不存在 */
  }
  return { count: Number(row.n || 0), bytes: Number(row.bytes || 0), legacy, legacyBytes }
}

/**
 * 清理孤儿文件：库里没有任何数据/设置/模板引用的文件。
 * @returns {Promise<{db:number, disk:number, bytes:number}>}
 */
export async function purgeOrphans() {
  let dbCount = 0
  let bytes = 0
  const rows = all("SELECT file_key, size FROM sys_file WHERE kind = 'upload'")
  for (const r of rows) {
    if (await referencedSomewhere(r.file_key)) continue
    bytes += Number(r.size || 0)
    deleteFileByKey(r.file_key)
    dbCount += 1
  }
  let disk = 0
  let names = []
  try {
    names = fs.readdirSync(UPLOAD_DIR).filter((n) => fs.statSync(path.join(UPLOAD_DIR, n)).isFile())
  } catch {
    names = []
  }
  for (const name of names) {
    const url = `/uploads/${name}`
    if (await referencedSomewhere(url)) continue
    try {
      bytes += fs.statSync(legacyPath(url)).size
      fs.unlinkSync(legacyPath(url))
      disk += 1
    } catch {
      /* ignore */
    }
  }
  return { db: dbCount, disk, bytes }
}

/** 把老 /uploads 文件迁进数据库（可选的一次性动作） */
export async function migrateLegacyUploads() {
  let moved = 0
  let names = []
  try {
    names = fs.readdirSync(UPLOAD_DIR)
  } catch {
    return { moved: 0 }
  }
  for (const name of names) {
    const p = path.join(UPLOAD_DIR, name)
    try {
      if (!fs.statSync(p).isFile()) continue
      const buf = fs.readFileSync(p)
      if (buf.length > 32 * 1024 * 1024) continue
      const mime = guessMime(name)
      const saved = saveFile({ name, mime, buf, kind: 'upload', actor: 'migrate' })
      const oldUrl = `/uploads/${name}`
      for (const c of all('SELECT name FROM sys_collection')) {
        let fields = []
        try {
          fields = getFields(c.name).filter((f) => FILE_TYPES.has(f.type))
        } catch {
          continue
        }
        if (!fields.length) continue
        const drv = await driverOf(c.name)
        for (const f of fields) {
          await drv.run(
            `UPDATE ${drv.quote(tableOf(c.name))} SET ${drv.quote(f.name)} = REPLACE(${drv.quote(f.name)}, ?, ?) WHERE ${drv.quote(f.name)} LIKE ?`,
            [oldUrl, saved.url, `%${oldUrl}%`]
          )
        }
      }
      fs.unlinkSync(p)
      moved += 1
    } catch {
      /* 跳过个别文件 */
    }
  }
  return { moved }
}

function guessMime(name) {
  const ext = path.extname(String(name || '')).toLowerCase()
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.zip': 'application/zip'
  }
  return map[ext] || 'application/octet-stream'
}
