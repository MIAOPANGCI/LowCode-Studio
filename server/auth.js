import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { db, all, get, run, DATA_DIR, parseJSON } from './db.js'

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
/*  权限模型                                                                   */
/* -------------------------------------------------------------------------- */

export const MENU_KEYS = ['dashboard', 'modeling', 'designer', 'flows']
export const MENU_LABEL = {
  dashboard: '工作台',
  modeling: '数据建模',
  designer: '页面设计',
  flows: '自动化流程',
  users: '用户与权限',
  settings: '系统设置'
}

export const FULL_PERMS = {
  menus: ['dashboard', 'modeling', 'designer', 'flows', 'users', 'settings'],
  canDesign: true,
  canWrite: true,
  canExport: true,
  pages: '*'
}

export const READONLY_PERMS = {
  menus: ['dashboard'],
  canDesign: false,
  canWrite: false,
  canExport: false,
  pages: '*'
}

export const DEFAULT_ROLES = [
  {
    key: 'admin',
    name: '管理员',
    desc: '全部权限：建模、设计、数据、用户与系统设置',
    is_system: 1,
    perms: FULL_PERMS
  },
  {
    key: 'manager',
    name: '编辑者',
    desc: '可建模、设计页面、增删改数据与导出，不能管理用户与系统',
    is_system: 1,
    perms: {
      menus: ['dashboard', 'modeling', 'designer', 'flows'],
      canDesign: true,
      canWrite: true,
      canExport: true,
      pages: '*'
    }
  },
  {
    key: 'viewer',
    name: '查看者',
    desc: '只读：浏览页面与查询数据，不能修改任何配置与数据',
    is_system: 1,
    perms: READONLY_PERMS
  }
]

export function listRoles() {
  return all('SELECT * FROM sys_role ORDER BY is_system DESC, id').map((r) => ({
    ...r,
    is_system: !!r.is_system,
    perms: normalizePerms(parseJSON(r.perms, {}), r.key)
  }))
}

export function getRole(key) {
  const row = get('SELECT * FROM sys_role WHERE key = ?', [key])
  if (!row) return null
  return { ...row, is_system: !!row.is_system, perms: normalizePerms(parseJSON(row.perms, {}), row.key) }
}

function normalizePerms(raw, roleKey) {
  const base = roleKey === 'admin' ? { ...FULL_PERMS } : { ...READONLY_PERMS }
  const p = { ...base, ...(raw || {}) }
  if (!Array.isArray(p.menus)) p.menus = base.menus
  if (roleKey === 'admin') {
    p.menus = FULL_PERMS.menus
    p.canDesign = true
    p.canWrite = true
    p.canExport = true
    p.pages = '*'
  }
  return p
}

export function ensureDefaultRoles() {
  let created = false
  for (const r of DEFAULT_ROLES) {
    const exists = get('SELECT id FROM sys_role WHERE key = ?', [r.key])
    if (!exists) {
      run('INSERT INTO sys_role (key,name,description,is_system,perms) VALUES (?,?,?,?,?)', [
        r.key,
        r.name,
        r.desc,
        r.is_system,
        JSON.stringify(r.perms)
      ])
      created = true
    }
  }
  // 兼容旧库：用户表里出现了角色但 sys_role 没有，补一个只读角色
  for (const u of all('SELECT DISTINCT role FROM sys_user')) {
    if (u.role && !get('SELECT id FROM sys_role WHERE key = ?', [u.role])) {
      run('INSERT INTO sys_role (key,name,description,is_system,perms) VALUES (?,?,?,0,?)', [
        u.role,
        u.role,
        '历史角色（自动创建）',
        JSON.stringify(READONLY_PERMS)
      ])
    }
  }
  return created
}

export function saveRole(payload, key = null) {
  const perms = normalizePerms(payload.perms || {}, key || payload.key)
  if (key) {
    const role = getRole(key)
    if (!role) throw new Error('角色不存在')
    if (role.key === 'admin' && payload.perms && payload.perms.canWrite === false) {
      throw new Error('管理员角色不允许降级')
    }
    run('UPDATE sys_role SET name=?, description=?, perms=? WHERE key=?', [
      payload.name ?? role.name,
      payload.description ?? role.description,
      JSON.stringify(perms),
      key
    ])
    return getRole(key)
  }
  const newKey = String(payload.key || '').trim()
  if (!/^[a-z][a-z0-9_]{1,20}$/.test(newKey)) throw new Error('角色标识需小写字母开头，2-20 位')
  if (getRole(newKey)) throw new Error('角色标识已存在')
  run('INSERT INTO sys_role (key,name,description,is_system,perms) VALUES (?,?,?,0,?)', [
    newKey,
    payload.name || newKey,
    payload.description || '',
    JSON.stringify(perms)
  ])
  return getRole(newKey)
}

export function deleteRole(key) {
  const role = getRole(key)
  if (!role) throw new Error('角色不存在')
  if (role.is_system) throw new Error('系统内置角色不可删除')
  const used = get('SELECT COUNT(*) AS n FROM sys_user WHERE role = ?', [key])?.n || 0
  if (used) throw new Error(`还有 ${used} 个账号在使用该角色`)
  run('DELETE FROM sys_role WHERE key = ?', [key])
}

/* -------------------------------------------------------------------------- */
/*  权限判定                                                                   */
/* -------------------------------------------------------------------------- */

export function permsOf(user) {
  if (!user) return { ...READONLY_PERMS, menus: [] }
  const role = getRole(user.role)
  return role ? role.perms : { ...READONLY_PERMS, menus: [] }
}

export const isAdmin = (user) => user?.role === 'admin'
export const canWrite = (user) => isAdmin(user) || !!permsOf(user).canWrite
export const canDesign = (user) => isAdmin(user) || !!permsOf(user).canDesign
export const canExport = (user) => isAdmin(user) || !!permsOf(user).canExport
export const allowedMenus = (user) => (isAdmin(user) ? FULL_PERMS.menus : permsOf(user).menus || [])

/** 该角色对某页面的授权：'*' 表示全部；对象表示细粒度；null 表示无权访问 */
export function pagePerm(user, pageId) {
  const p = permsOf(user)
  if (p.pages === '*') return '*'
  if (!p.pages || typeof p.pages !== 'object') return null
  return p.pages[String(pageId)] ?? null
}

export function canSeePage(user, pageId) {
  return pagePerm(user, pageId) !== null
}

/** 过滤区块与区块内的操作按钮 */
export function filterBlocksForUser(user, pageId, blocks) {
  const perm = pagePerm(user, pageId)
  if (perm === null) return []
  if (perm === '*') return blocks.map((b) => filterActions(user, b, '*'))
  const allowedBlocks = perm.blocks || []
  return blocks
    .filter((b) => allowedBlocks.includes('*') || allowedBlocks.map(String).includes(String(b.id)))
    .map((b) => filterActions(user, b, perm.actions || []))
}

function filterActions(user, block, allowActions) {
  const cfg = block.config || {}
  if (!Array.isArray(cfg.actions)) return { ...block, config: cfg }
  const write = canWrite(user)
  const exportOk = canExport(user)
  const actions = cfg.actions.filter((a) => {
    if (!write && ['create', 'edit', 'delete', 'bulkDelete', 'script', 'request'].includes(a.type)) return false
    if (!exportOk && a.type === 'export') return false
    if (allowActions === '*') return true
    return Array.isArray(allowActions) && allowActions.includes(a.type)
  })
  return { ...block, config: { ...cfg, actions } }
}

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

export const publicUser = (u) => {
  if (!u) return null
  const role = getRole(u.role)
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    role_name: role?.name || u.role,
    status: !!u.status,
    last_login: u.last_login,
    perms: permsOf(u)
  }
}

export function findUser(username) {
  return get('SELECT * FROM sys_user WHERE username = ?', [username])
}

export function listUsers() {
  return all('SELECT * FROM sys_user ORDER BY id').map((u) => {
    const role = getRole(u.role)
    return {
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      role_name: role?.name || u.role,
      status: !!u.status,
      last_login: u.last_login
    }
  })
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

export function requireWrite(req, res, next) {
  if (!canWrite(req.user)) return res.status(403).json({ error: '当前角色为只读，无权修改数据' })
  next()
}

export function requireDesign(req, res, next) {
  if (!canDesign(req.user)) return res.status(403).json({ error: '当前角色没有设计与建模权限' })
  next()
}

export function requireAdmin(req, res, next) {
  if (!isAdmin(req.user)) return res.status(403).json({ error: '需要管理员权限' })
  next()
}
