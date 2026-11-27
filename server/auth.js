import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { db, all, get, run, DATA_DIR } from './db.js'

/* -------------------------------------------------------------------------- */
/*  Token 密钥                                                                 */
/* -------------------------------------------------------------------------- */

const SECRET_FILE = path.join(DATA_DIR, '.secret')
function loadSecret() {
  if (process.env.LOWCODE_SECRET) return process.env.LOWCODE_SECRET
  try {
    if (fs.existsSync(SECRET_FILE)) return fs.readFileSync(SECRET_FILE, 'utf8').trim()
  } catch {}
  const s = crypto.randomBytes(32).toString('hex')
  try {
    fs.writeFileSync(SECRET_FILE, s, 'utf8')
  } catch {}
  return s
}
const SECRET = loadSecret()

/* -------------------------------------------------------------------------- */
/*  角色                                                                       */
/* -------------------------------------------------------------------------- */

export const ROLES = {
  admin: {
    key: 'admin',
    label: '管理员',
    desc: '全部权限：建模、设计、数据、用户管理、备份、系统更新'
  },
  manager: {
    key: 'manager',
    label: '编辑者',
    desc: '可建模、设计页面、增删改数据与导出；不能管理用户与系统'
  },
  viewer: {
    key: 'viewer',
    label: '查看者',
    desc: '只读：浏览页面与查询数据，不能修改任何配置与数据'
  }
}
export const ROLE_ORDER = ['viewer', 'manager', 'admin']
export const roleLevel = (r) => ROLE_ORDER.indexOf(r)

/* -------------------------------------------------------------------------- */
/*  密码                                                                       */
/* -------------------------------------------------------------------------- */

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(String(plain), salt, 32).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(plain, stored) {
  try {
    const [salt, hash] = String(stored).split(':')
    const calc = crypto.scryptSync(String(plain), salt, 32).toString('hex')
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calc, 'hex'))
  } catch {
    return false
  }
}

/* -------------------------------------------------------------------------- */
/*  Token（无状态 HMAC，默认 7 天）                                            */
/* -------------------------------------------------------------------------- */

const b64 = (buf) => Buffer.from(buf).toString('base64url')

export function signToken(payload, ttlSeconds = 7 * 24 * 3600) {
  const body = { ...payload, exp: Date.now() + ttlSeconds * 1000 }
  const data = b64(JSON.stringify(body))
  const sig = crypto.createHmac('sha256', SECRET).update(data).digest('base64url')
  return `${data}.${sig}`
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null
  const [data, sig] = token.split('.')
  const expect = crypto.createHmac('sha256', SECRET).update(data).digest('base64url')
  if (sig !== expect) return null
  try {
    const payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'))
    if (!payload.exp || payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

/* -------------------------------------------------------------------------- */
/*  用户                                                                       */
/* -------------------------------------------------------------------------- */

export const publicUser = (u) =>
  u && { id: u.id, username: u.username, name: u.name, role: u.role, status: !!u.status, last_login: u.last_login }

export function findUser(username) {
  return get('SELECT * FROM sys_user WHERE username = ?', [username])
}

export function listUsers() {
  return all('SELECT * FROM sys_user ORDER BY id').map(publicUser)
}

export function ensureDefaultUsers() {
  const count = get('SELECT COUNT(*) AS n FROM sys_user')?.n || 0
  if (count > 0) return false
  const defaults = [
    { username: 'admin', password: 'admin123', name: '系统管理员', role: 'admin' },
    { username: 'manager', password: 'manager123', name: '业务编辑', role: 'manager' },
    { username: 'viewer', password: 'viewer123', name: '只读访客', role: 'viewer' }
  ]
  for (const u of defaults) {
    run('INSERT INTO sys_user (username,password,name,role,status) VALUES (?,?,?,?,1)', [
      u.username,
      hashPassword(u.password),
      u.name,
      u.role
    ])
  }
  return true
}

/* -------------------------------------------------------------------------- */
/*  中间件                                                                     */
/* -------------------------------------------------------------------------- */

export function authenticate(req) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query?.token
  const payload = verifyToken(token)
  if (!payload) return null
  const user = get('SELECT * FROM sys_user WHERE id = ?', [payload.uid])
  if (!user || !user.status) return null
  return publicUser(user)
}

export function authRequired(req, res, next) {
  const user = authenticate(req)
  if (!user) return res.status(401).json({ error: '未登录或登录已过期' })
  req.user = user
  next()
}

export const canWrite = (user) => roleLevel(user?.role) >= roleLevel('manager')
export const isAdmin = (user) => user?.role === 'admin'

export function requireWrite(req, res, next) {
  if (!canWrite(req.user)) return res.status(403).json({ error: '当前角色为只读，无权修改数据' })
  next()
}

export function requireAdmin(req, res, next) {
  if (!isAdmin(req.user)) return res.status(403).json({ error: '需要管理员权限' })
  next()
}
