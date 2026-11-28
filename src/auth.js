import { reactive } from 'vue'

const KEY = 'lowcode.auth'

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null')
  } catch {
    return null
  }
}

export const auth = reactive({
  token: read()?.token || '',
  user: read()?.user || null
})

export function setAuth(token, user) {
  auth.token = token
  auth.user = user
  localStorage.setItem(KEY, JSON.stringify({ token, user }))
}

export function clearAuth() {
  auth.token = ''
  auth.user = null
  localStorage.removeItem(KEY)
}

export const roleLevel = (r) => ({ viewer: 0, manager: 1, admin: 2 }[r] ?? -1)
export const isAdmin = () => auth.user?.role === 'admin'
export const canWrite = () => isAdmin() || !!auth.user?.perms?.canWrite
export const canDesign = () => isAdmin() || !!auth.user?.perms?.canDesign
export const canExport = () => isAdmin() || !!auth.user?.perms?.canExport
export const isLogged = () => !!auth.token
export const allowedMenus = () =>
  isAdmin()
    ? ['dashboard', 'modeling', 'designer', 'flows', 'users', 'logs', 'settings']
    : auth.user?.perms?.menus || ['dashboard']
export const hasMenu = (key) => allowedMenus().includes(key)

/** 用 /api/meta 返回的最新权限刷新本地缓存（角色被改后无需重新登录） */
export function syncPerms(me) {
  if (!me || !auth.user) return
  auth.user = {
    ...auth.user,
    role: me.role || auth.user.role,
    role_name: me.roleName || auth.user.role_name,
    perms: me.perms || auth.user.perms
  }
  localStorage.setItem(KEY, JSON.stringify({ token: auth.token, user: auth.user }))
}

export const ROLES = {
  admin: { label: '管理员', desc: '全部权限：建模、设计、数据、用户、备份与更新' },
  manager: { label: '编辑者', desc: '可建模、设计页面、增删改数据与导出' },
  viewer: { label: '查看者', desc: '只读：浏览页面与查询数据' }
}
export const ROLE_LABEL = { admin: ROLES.admin.label, manager: ROLES.manager.label, viewer: ROLES.viewer.label }
export const ROLE_DESC = {
  admin: ROLES.admin.desc,
  manager: ROLES.manager.desc,
  viewer: ROLES.viewer.desc
}
