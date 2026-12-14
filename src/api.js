import { auth, clearAuth } from './auth.js'

const request = async (url, options = {}) => {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
  if (auth.token) headers.Authorization = `Bearer ${auth.token}`
  const res = await fetch(url, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  })
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (res.status === 401 && !url.includes('/auth/login')) {
    clearAuth()
    if (!location.pathname.startsWith('/s/') && location.pathname !== '/login') {
      location.href = '/login'
    }
    throw new Error('登录已过期，请重新登录')
  }
  if (!res.ok) throw new Error(data?.error || `请求失败（${res.status}）`)
  return data
}

/** 把「哪个页面、哪个区块、哪个操作」带给后端做操作级鉴权 */
const ctxHeader = (ctx) => (ctx ? { 'X-LC-Context': JSON.stringify(ctx) } : {})

const qs = (params = {}) => {
  const q = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return
    q.set(k, typeof v === 'object' ? JSON.stringify(v) : v)
  })
  return q.toString()
}

export const api = {
  /* 认证 */
  health: () => request('/api/health'),
  login: (body) => request('/api/auth/login', { method: 'POST', body }),
  me: () => request('/api/auth/me'),
  publicSettings: () => request('/api/public/settings'),

  /* 元信息 */
  meta: () => request('/api/meta'),
  stats: () => request('/api/stats'),
  fieldTypes: () => request('/api/field-types'),

  /* 集合 */
  listCollections: () => request('/api/meta').then((m) => m.collections),
  createCollection: (body) => request('/api/collections', { method: 'POST', body }),
  updateCollection: (name, body) => request(`/api/collections/${name}`, { method: 'PUT', body }),
  deleteCollection: (name) => request(`/api/collections/${name}`, { method: 'DELETE' }),
  collection: (name) => request(`/api/collections/${name}`),

  /* 字段 */
  fields: (name) => request(`/api/collections/${name}/fields`),
  createField: (name, body) => request(`/api/collections/${name}/fields`, { method: 'POST', body }),
  updateField: (name, field, body) => request(`/api/collections/${name}/fields/${field}`, { method: 'PUT', body }),
  deleteField: (name, field) => request(`/api/collections/${name}/fields/${field}`, { method: 'DELETE' }),
  reorderFields: (name, ids) => request(`/api/collections/${name}/fields-order`, { method: 'PUT', body: { ids } }),

  /* 页面 */
  pages: () => request('/api/pages'),
  page: (id) => request(`/api/pages/${id}`),
  createPage: (body) => request('/api/pages', { method: 'POST', body }),
  updatePage: (id, body) => request(`/api/pages/${id}`, { method: 'PUT', body }),
  deletePage: (id) => request(`/api/pages/${id}`, { method: 'DELETE' }),
  createBlock: (pageId, body) => request(`/api/pages/${pageId}/blocks`, { method: 'POST', body }),
  updateBlock: (id, body) => request(`/api/blocks/${id}`, { method: 'PUT', body }),
  deleteBlock: (id) => request(`/api/blocks/${id}`, { method: 'DELETE' }),
  reorderBlocks: (pageId, ids) => request(`/api/pages/${pageId}/blocks-order`, { method: 'PUT', body: { ids } }),

  /* 数据 */
  listData: (name, params = {}) => request(`/api/data/${name}?${qs(params)}`),
  getRecord: (name, id) => request(`/api/data/${name}/${id}`),
  createRecord: (name, body, ctx) =>
    request(`/api/data/${name}`, { method: 'POST', body, headers: ctxHeader(ctx) }),
  updateRecord: (name, id, body, ctx) =>
    request(`/api/data/${name}/${id}`, { method: 'PUT', body, headers: ctxHeader(ctx) }),
  deleteRecord: (name, id, ctx) =>
    request(`/api/data/${name}/${id}`, { method: 'DELETE', headers: ctxHeader(ctx) }),
  bulkDelete: (name, ids, ctx) =>
    request(`/api/data/${name}/bulk-delete`, { method: 'POST', body: { ids }, headers: ctxHeader(ctx) }),
  runAction: (name, body, ctx) =>
    request(`/api/data/${name}/action`, { method: 'POST', body, headers: ctxHeader(ctx) }),
  options: (name, labelField) => request(`/api/data/${name}/options${labelField ? `?labelField=${labelField}` : ''}`),
  exportUrl: (name, params = {}) => {
    const q = qs(params)
    return `/api/data/${name}/export${q ? '?' + q : ''}${auth.token ? '&' : '?'}token=${auth.token}`
  },

  /* 上传 */
  upload: (filename, dataUrl) => request('/api/upload', { method: 'POST', body: { filename, data: dataUrl } }),

  /* 导出模板 */
  templates: () => request('/api/templates'),
  createTemplate: (body) => request('/api/templates', { method: 'POST', body }),
  updateTemplate: (id, body) => request(`/api/templates/${id}`, { method: 'PUT', body }),
  deleteTemplate: (id) => request(`/api/templates/${id}`, { method: 'DELETE' }),
  previewTemplate: (body) => request('/api/templates/preview', { method: 'POST', body }),
  previewTemplateById: (id) => request(`/api/templates/${id}/preview`),
  /* 模板 PDF / Excel（打印预览、导出用，走 query token 便于新窗口打开） */
  templatePdfUrl: (id, params = {}) =>
    `/api/templates/${id}/preview?${qs({ ...params, token: auth.token })}`,
  templateFileUrl: (id) => `/api/templates/${id}/file?token=${auth.token}`,
  convertTemplateToExcel: (id) => request(`/api/templates/${id}/convert-to-excel`, { method: 'POST' }),
  importTemplateXlsx: (id, body) => request(`/api/templates/${id}/import-xlsx`, { method: 'POST', body }),
  refitPrintArea: (id) => request(`/api/templates/${id}/refit-print-area`, { method: 'POST' }),

  /* OnlyOffice 在线设计 */
  ooSettings: () => request('/api/onlyoffice'),
  saveOoSettings: (body) => request('/api/onlyoffice', { method: 'PUT', body }),
  testOnlyOffice: () => request('/api/onlyoffice/test', { method: 'POST' }),
  designTemplate: (id) => request(`/api/templates/${id}/design`),
  forceSaveTemplate: (id) => request(`/api/templates/${id}/oo/forcesave`, { method: 'POST' }),

  /* 附件占用 */
  filesStats: () => request('/api/files/stats'),
  purgeFiles: () => request('/api/files/purge', { method: 'POST' }),
  migrateLegacyFiles: () => request('/api/files/migrate-legacy', { method: 'POST' }),

  /* 分享 */
  shares: () => request('/api/shares'),
  createShare: (body) => request('/api/shares', { method: 'POST', body }),
  updateShare: (id, body) => request(`/api/shares/${id}`, { method: 'PUT', body }),
  deleteShare: (id) => request(`/api/shares/${id}`, { method: 'DELETE' }),
  sharePage: (token) => request(`/api/share/${token}`),
  shareData: (token, name, params = {}) => request(`/api/share/${token}/data/${name}?${qs(params)}`),
  shareExportUrl: (token, name, params = {}) => `/api/share/${token}/export/${name}?${qs(params)}`,
  shareStatus: (token) => request(`/api/share/${token}/status`),
  shareFields: (token, name) => request(`/api/share/${token}/fields/${name}`),
  shareOptions: (token, name) => request(`/api/share/${token}/options/${name}`),

  /* 自动化 */
  flows: () => request('/api/flows'),
  flowLogs: (limit = 100) => request(`/api/flows/logs?limit=${limit}`),
  flowFields: (collection) => request(`/api/flows/fields/${collection}`),
  createFlow: (body) => request('/api/flows', { method: 'POST', body }),
  updateFlow: (id, body) => request(`/api/flows/${id}`, { method: 'PUT', body }),
  deleteFlow: (id) => request(`/api/flows/${id}`, { method: 'DELETE' }),
  runFlow: (id, body) => request(`/api/flows/${id}/run`, { method: 'POST', body }),
  scanFlow: (id) => request(`/api/flows/${id}/scan`, { method: 'POST' }),

  /* 角色与权限 */
  roles: () => request('/api/roles'),
  createRole: (body) => request('/api/roles', { method: 'POST', body }),
  updateRole: (key, body) => request(`/api/roles/${key}`, { method: 'PUT', body }),
  deleteRole: (key) => request(`/api/roles/${key}`, { method: 'DELETE' }),
  permissionsCatalog: () => request('/api/permissions/catalog'),

  /* 用户 */
  users: () => request('/api/users'),
  createUser: (body) => request('/api/users', { method: 'POST', body }),
  updateUser: (id, body) => request(`/api/users/${id}`, { method: 'PUT', body }),
  deleteUser: (id) => request(`/api/users/${id}`, { method: 'DELETE' }),

  /* 设置 / 备份 / 系统 */
  settings: () => request('/api/settings'),
  saveSettings: (body) => request('/api/settings', { method: 'PUT', body }),
  backupExportUrl: () => `/api/backup/export?token=${auth.token}`,
  backupExport: () => request('/api/backup/export'),
  backupImport: (data) => request('/api/backup/import', { method: 'POST', body: { data, mode: 'replace' } }),
  systemInfo: () => request('/api/system/info'),
  changelog: () => request('/api/system/changelog'),
  checkUpdate: () => request('/api/system/check-update'),
  applyUpdate: () => request('/api/system/update', { method: 'POST' }),

  /* 成员选项 */
  userOptions: () => request('/api/options/users'),

  /* 操作日志 */
  operationLogs: (params = {}) => request(`/api/logs/operations?${qs(params)}`),
  operationSummary: () => request('/api/logs/operations/summary'),
  operationExportUrl: (params = {}) => `/api/logs/operations/export?${qs({ ...params, token: auth.token })}`,
  clearOperationLogs: (before) => request(`/api/logs/operations${before ? `?before=${before}` : ''}`, { method: 'DELETE' }),

  /* 服务地址 */
  serverConfig: () => request('/api/server/config'),
  saveServerConfig: (body) => request('/api/server/config', { method: 'PUT', body }),

  /* 数据源 */
  datasources: () => request('/api/datasources'),
  createDatasource: (body) => request('/api/datasources', { method: 'POST', body }),
  updateDatasource: (name, body) => request(`/api/datasources/${name}`, { method: 'PUT', body }),
  deleteDatasource: (name) => request(`/api/datasources/${name}`, { method: 'DELETE' }),
  testDatasource: (body) => request('/api/datasources/test', { method: 'POST', body })
}

export default api
