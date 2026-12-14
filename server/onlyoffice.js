/**
 * OnlyOffice Document Server 对接。
 *
 * 用途：导出模板不再靠自研的格子编辑器，直接在真正的 Excel 里排版（合并单元格、
 * 边框、字号、列宽、插图都能用），保存回服务器后：
 *   · 导出 Excel = 把 {{字段}} 换成数据，原样输出 .xlsx
 *   · 导出 / 打印 PDF = 交给 Document Server 转 PDF
 *
 * 服务端只做三件事：签 JWT、把文件喂给 DS、把 DS 存回来的文件收下。
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { get, run, DATA_DIR } from './db.js'
import { readServerConfig } from './config.js'

const SETTING_KEY = 'onlyoffice'
const SECRET_FILE = path.join(DATA_DIR, '.secret')

function appSecret() {
  try {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim()
  } catch {
    return 'lowcode-studio'
  }
}

/* ------------------------------- 配置读写 -------------------------------- */

export function ooSettings() {
  const row = get('SELECT value FROM sys_setting WHERE key = ?', [SETTING_KEY])
  let saved = {}
  try {
    saved = row?.value ? JSON.parse(row.value) : {}
  } catch {
    saved = {}
  }
  const port = readServerConfig().port
  const url = String(saved.url || 'http://127.0.0.1').replace(/\/+$/, '')
  return {
    url,
    secret: String(saved.secret || ''),
    /* 文档服务器访问本服务用的地址（同机就是 127.0.0.1:<端口>） */
    publicBase: String(saved.publicBase || `http://127.0.0.1:${port}`).replace(/\/+$/, ''),
    enabled: saved.enabled !== false
  }
}

export function saveOoSettings(patch = {}) {
  const cur = ooSettings()
  const next = {
    url: String(patch.url ?? cur.url).trim().replace(/\/+$/, ''),
    secret: patch.secret === undefined ? cur.secret : String(patch.secret),
    publicBase: String(patch.publicBase ?? cur.publicBase).trim().replace(/\/+$/, ''),
    enabled: patch.enabled === undefined ? cur.enabled : !!patch.enabled
  }
  run('INSERT INTO sys_setting (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [
    SETTING_KEY,
    JSON.stringify(next)
  ])
  return next
}

/* --------------------------------- JWT ---------------------------------- */

const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')

export function signJwt(payload, secret = ooSettings().secret) {
  const head = b64url({ alg: 'HS256', typ: 'JWT' })
  const body = b64url(payload)
  const sig = crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${sig}`
}

export function verifyJwt(token, secret = ooSettings().secret) {
  if (!token || !secret) return null
  const parts = String(token).split('.')
  if (parts.length !== 3) return null
  const expect = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest('base64url')
  if (expect !== parts[2]) return null
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

/** 自己用的链接签名（文档下载、回调校验），和登录 token 分开 */
export function linkSig(text) {
  return crypto.createHmac('sha256', appSecret()).update(String(text)).digest('base64url').slice(0, 32)
}
export function checkLinkSig(text, sig) {
  if (!sig) return false
  const expect = linkSig(text)
  return expect.length === String(sig).length && crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(String(sig)))
}

/* ------------------------------ 临时文件托管 ------------------------------ */
/* 转 PDF 时 DS 需要一个能下载的 URL，这里在内存里放一会儿 */

const tmpFiles = new Map()

export function putTempFile(buf, { name = 'file.xlsx', mime = 'application/octet-stream', ttl = 10 * 60 * 1000 } = {}) {
  const key = crypto.randomBytes(12).toString('hex')
  tmpFiles.set(key, { buf, name, mime, expire: Date.now() + ttl })
  return key
}

export function getTempFile(key) {
  const f = tmpFiles.get(String(key || ''))
  if (!f) return null
  if (f.expire < Date.now()) {
    tmpFiles.delete(String(key))
    return null
  }
  return f
}

setInterval(() => {
  const now = Date.now()
  for (const [k, v] of tmpFiles) if (v.expire < now) tmpFiles.delete(k)
}, 60 * 1000).unref?.()

/* ------------------------------- 与 DS 通信 ------------------------------- */

const jsonPost = async (url, body, timeout = 60000) => {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeout)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal
    })
    const text = await res.text()
    let data = null
    try {
      data = JSON.parse(text)
    } catch {
      /* 有些版本返回 XML */
      const m = /<FileUrl>([^<]+)<\/FileUrl>/.exec(text || '')
      if (m) data = { fileUrl: m[1].replace(/&amp;/g, '&') }
      else data = { raw: text }
    }
    return { ok: res.ok, data }
  } finally {
    clearTimeout(timer)
  }
}

export async function ooHealth() {
  const { url } = ooSettings()
  try {
    const res = await fetch(`${url}/healthcheck`, { signal: AbortSignal.timeout(6000) })
    const text = (await res.text()).trim()
    let version = ''
    try {
      const idx = await fetch(`${url}/index.html`, { signal: AbortSignal.timeout(6000) })
      const html = await idx.text()
      const m = /Version:\s*([\d.]+)/i.exec(html)
      version = m ? m[1] : ''
    } catch {
      version = ''
    }
    return { ok: res.ok && /true/i.test(text), version: version ? `Document Server ${version}` : 'healthcheck: true', url }
  } catch (e) {
    return { ok: false, error: e.message, url }
  }
}

/**
 * 用 DS 做格式转换（xlsx → pdf 等）。
 * @returns {Promise<Buffer>}
 */
export async function ooConvert(buffer, { filetype = 'xlsx', outputtype = 'pdf', title = 'file.xlsx' } = {}) {
  const cfg = ooSettings()
  if (!cfg.enabled) throw new Error('OnlyOffice 未启用')
  const key = putTempFile(buffer, { name: title })
  const body = {
    async: false,
    filetype,
    outputtype,
    key: crypto.randomBytes(8).toString('hex'),
    title,
    url: `${cfg.publicBase}/api/oo/tmp/${key}`
  }
  if (cfg.secret) body.token = signJwt(body, cfg.secret)
  const { ok, data } = await jsonPost(`${cfg.url}/ConvertService.ashx`, body, 90000)
  if (data?.error) throw new Error(`OnlyOffice 转换失败（code ${data.error}）：${describeCode(data.error)}`)
  if (!ok || !data?.fileUrl) throw new Error('OnlyOffice 转换失败：没有返回文件地址')
  const fileUrl = String(data.fileUrl).startsWith('http') ? data.fileUrl : `${cfg.url}${data.fileUrl}`
  const res = await fetch(fileUrl, { signal: AbortSignal.timeout(60000) })
  if (!res.ok) throw new Error(`OnlyOffice 转换结果下载失败（${res.status}）`)
  const ab = await res.arrayBuffer()
  return Buffer.from(ab)
}

/** 强制保存正在编辑的文档（关闭编辑器时调一次，防止最后一次改动丢失） */
export async function ooForcesave(key) {
  const cfg = ooSettings()
  if (!cfg.enabled || !key) return { ok: false }
  const body = { c: 'forcesave', key }
  if (cfg.secret) body.token = signJwt(body, cfg.secret)
  try {
    const { data } = await jsonPost(`${cfg.url}/coauthoring/CommandService.ashx`, body, 15000)
    return { ok: !data?.error, error: data?.error }
  } catch (e) {
    return { ok: false, error: e.message }
  }
}

function describeCode(code) {
  const map = {
    '-1': '参数错误',
    '-2': '转换超时',
    '-3': '转换失败',
    '-4': '下载源文件失败（文档服务器访问不到本服务地址）',
    '-6': 'token 校验失败，请检查密钥',
    '-8': '文件太大'
  }
  return map[String(code)] || '未知错误'
}

/* --------------------------- 编辑器配置（前端用） ------------------------- */

export function docKey(templateId, rev) {
  return `tpl${templateId}_${rev}`
}

export function buildEditorConfig({ templateId, rev, title, userName = '', mode = 'edit' }) {
  const cfg = ooSettings()
  const key = docKey(templateId, rev)
  const docUrl = `${cfg.publicBase}/api/oo/doc/${templateId}?rev=${rev}&sig=${linkSig(`doc:${templateId}:${rev}`)}`
  const callbackUrl = `${cfg.publicBase}/api/oo/callback?tpl=${templateId}&rev=${rev}&sig=${linkSig(
    `cb:${templateId}:${rev}`
  )}`
  const config = {
    documentType: 'cell',
    type: 'desktop',
    document: {
      fileType: 'xlsx',
      key,
      title: `${String(title || 'template').slice(0, 60)}.xlsx`,
      url: docUrl,
      permissions: { edit: mode === 'edit', download: true, print: true }
    },
    editorConfig: {
      mode,
      lang: 'zh',
      callbackUrl,
      user: { id: String(userName || 'admin'), name: userName || '管理员' },
      customization: {
        autosave: true,
        forcesave: true,
        compactHeader: false,
        hideRightMenu: false,
        help: false,
        about: false,
        feedback: false,
        chat: false,
        comments: false,
        plugins: false,
        toolbarNoTabs: false,
        logo: { image: '', imageEmbedded: '', url: '' }
      }
    },
    width: '100%',
    height: '100%'
  }
  if (cfg.secret) config.token = signJwt(config, cfg.secret)
  return { config, apiJs: `${cfg.url}/web-apps/apps/api/documents/api.js`, key }
}
