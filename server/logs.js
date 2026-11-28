import { all, get, run } from './db.js'

/** 取客户端真实 IP（兼容反向代理） */
export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'] || req.headers['x-real-ip']
  if (fwd) {
    const first = String(fwd).split(',')[0].trim()
    if (first) return first.replace(/^::ffff:/, '')
  }
  const raw = req.socket?.remoteAddress || req.connection?.remoteAddress || ''
  return String(raw).replace(/^::ffff:/, '')
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** 把 「方法 + 路径」翻译成一句人能看懂的操作描述 */
export function describeAction(method, pathname) {
  const m = method.toUpperCase()
  const path = pathname.replace(/^\/api/, '')
  const seg = path.split('/').filter(Boolean)
  const tail = seg[seg.length - 1] || ''
  const isId = /^\d+$/.test(tail)
  const label = {
    login: '登录',
    logout: '退出登录',
    data: '数据',
    collections: '数据表',
    fields: '字段',
    pages: '页面',
    blocks: '区块',
    users: '用户',
    roles: '角色',
    flows: '自动化流程',
    templates: '导出模板',
    shares: '分享链接',
    backup: '备份',
    settings: '系统设置',
    upload: '上传文件',
    datasources: '数据源',
    system: '系统维护',
    logs: '操作日志'
  }

  if (path === '/auth/login') return '登录系统'
  if (path === '/auth/logout') return '退出登录'
  if (path.startsWith('/data/') && seg.length >= 2) {
    const table = seg[1]
    if (m === 'POST') return `新增「${table}」记录`
    if (isId) return `${m === 'DELETE' ? '删除' : m === 'GET' ? '查看' : '修改'}「${table}」记录 #${tail}`
    if (seg[2] === 'export') return `导出「${table}」数据`
    if (seg[2] === 'options') return `读取「${table}」下拉选项`
    if (m === 'DELETE') return `批量删除「${table}」记录`
    return `查看「${table}」列表`
  }
  if (path.startsWith('/backup/import')) return '导入整站备份'
  if (path.startsWith('/backup/export')) return '导出整站备份'
  if (path.startsWith('/system/update')) return '执行系统更新'
  if (path.startsWith('/system/check-update')) return '检查更新'
  if (path.startsWith('/server')) return '修改服务地址'
  const head = label[seg[0]] || seg[0] || '接口'
  const verb = { POST: '新增', PUT: '修改', PATCH: '修改', DELETE: '删除', GET: '查看' }[m] || m
  if (isId) return `${verb}${head} #${tail}`
  if (seg.length === 1) return `${verb}${head}`
  return `${verb}${head}（${seg.slice(1).join('/')}）`
}

/** 是否值得记录：写操作全记，读操作只记少数关键接口，避免日志被列表轮询淹没 */
export function shouldLog(req) {
  const path = req.path || req.originalUrl || ''
  if (!path.startsWith('/api/')) return false
  if (path === '/api/health' || path === '/api/meta' || path === '/api/stats') return false
  if (path.startsWith('/api/public/')) return false
  if (path.startsWith('/api/system/log-')) return false
  if (path.startsWith('/api/logs')) return false
  if (WRITE_METHODS.has(req.method)) return true
  // 读操作只记「单条记录详情」和导出
  if (req.method === 'GET' && (/\/api\/data\/[^/]+\/\d+$/.test(path) || /\/export(\?|$)/.test(path))) return true
  return false
}

let writeCount = 0
const MAX_ROWS = 20000

export function recordOperation({ req, user, status, durationMs, summary }) {
  try {
    const u = user || {}
    run(
      `INSERT INTO sys_operation_log (user_id,username,name,role,ip,method,path,summary,status,duration_ms,ua)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        u.id || null,
        u.username || '',
        u.name || '',
        u.role || '',
        clientIp(req),
        req.method,
        (req.originalUrl || req.path || '').slice(0, 300),
        summary || describeAction(req.method, req.path || ''),
        Number(status) || 200,
        Math.round(Number(durationMs) || 0),
        String(req.headers['user-agent'] || '').slice(0, 300)
      ]
    )
    // 轻量保留策略：每 200 条检查一次总量
    if (++writeCount % 200 === 0) {
      const n = get('SELECT COUNT(*) AS n FROM sys_operation_log')?.n || 0
      if (n > MAX_ROWS) {
        run(
          `DELETE FROM sys_operation_log WHERE id IN (
             SELECT id FROM sys_operation_log ORDER BY id ASC LIMIT ?
           )`,
          [n - MAX_ROWS]
        )
      }
    }
  } catch (e) {
    console.warn('[oplog]', e.message)
  }
}

/** 记录请求的中间件：挂在鉴权之后（未登录的登录尝试单独记） */
export function operationLogger(req, res, next) {
  if (!shouldLog(req)) return next()
  const started = Date.now()
  res.on('finish', () => {
    recordOperation({
      req,
      user: req.user,
      status: res.statusCode,
      durationMs: Date.now() - started
    })
  })
  next()
}

export function listOperationLogs({ page = 1, pageSize = 20, username = '', ip = '', method = '', q = '', from = '', to = '' } = {}) {
  const where = []
  const params = []
  if (username) {
    where.push('(username LIKE ? OR name LIKE ?)')
    params.push(`%${username}%`, `%${username}%`)
  }
  if (ip) {
    where.push('ip LIKE ?')
    params.push(`%${ip}%`)
  }
  if (method) {
    where.push('method = ?')
    params.push(String(method).toUpperCase())
  }
  if (q) {
    where.push('(path LIKE ? OR summary LIKE ?)')
    params.push(`%${q}%`, `%${q}%`)
  }
  if (from) {
    where.push('created_at >= ?')
    params.push(from)
  }
  if (to) {
    where.push('created_at <= ?')
    params.push(to.length === 10 ? `${to} 23:59:59` : to)
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const size = Math.min(Math.max(Number(pageSize) || 20, 1), 200)
  const p = Math.max(Number(page) || 1, 1)
  const total = get(`SELECT COUNT(*) AS n FROM sys_operation_log ${clause}`, params)?.n || 0
  const rows = all(
    `SELECT * FROM sys_operation_log ${clause} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, size, (p - 1) * size]
  )
  return { total, rows, page: p, pageSize: size }
}

export function clearOperationLogs(before) {
  if (before) {
    run('DELETE FROM sys_operation_log WHERE created_at < ?', [before])
  } else {
    run('DELETE FROM sys_operation_log')
  }
  return { ok: true }
}

export function operationSummary() {
  return {
    total: get('SELECT COUNT(*) AS n FROM sys_operation_log')?.n || 0,
    users: all(
      `SELECT username, name, COUNT(*) AS n, MAX(created_at) AS last_at
       FROM sys_operation_log WHERE username <> '' GROUP BY username ORDER BY n DESC LIMIT 8`
    ),
    ips: all(
      `SELECT ip, COUNT(*) AS n, MAX(created_at) AS last_at
       FROM sys_operation_log GROUP BY ip ORDER BY n DESC LIMIT 8`
    )
  }
}
