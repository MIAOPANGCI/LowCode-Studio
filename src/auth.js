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
export const canWrite = () => roleLevel(auth.user?.role) >= 1
export const isLogged = () => !!auth.token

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
