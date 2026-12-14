import fs from 'node:fs'
import path from 'node:path'
import {
  db,
  all,
  get,
  run,
  driverOf,
  tableOf,
  getFields,
  serializeRow,
  toDbValue,
  createPhysicalTable,
  addPhysicalColumn,
  dropPhysicalTable,
  isValidName,
  DATA_DIR
} from './db.js'
import { hashPassword, ensureDefaultUsers } from './auth.js'

const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'))

/* -------------------------------------------------------------------------- */
/*  导出                                                                       */
/* -------------------------------------------------------------------------- */

export async function exportAll() {
  const collections = all('SELECT * FROM sys_collection ORDER BY id')
  const fields = all('SELECT * FROM sys_field ORDER BY id')
  const pages = all('SELECT * FROM sys_page ORDER BY id')
  const blocks = all('SELECT * FROM sys_block ORDER BY id')
  const users = all('SELECT id,username,name,role,status,created_at FROM sys_user ORDER BY id')
  const settings = all('SELECT * FROM sys_setting')
  const datasources = all('SELECT * FROM sys_datasource ORDER BY id')
  const templates = all('SELECT * FROM sys_export_template ORDER BY id')
  const shares = all('SELECT * FROM sys_share ORDER BY id')
  const flows = all('SELECT * FROM sys_flow ORDER BY id')
  const roles = all('SELECT * FROM sys_role ORDER BY id')

  /* 图片/附件存在库里，备份时一并带出（超过 60MB 的先跳过，避免备份文件过大） */
  const files = []
  let fileBytes = 0
  const FILE_LIMIT = 60 * 1024 * 1024
  for (const f of all('SELECT file_key,name,mime,size,kind,data FROM sys_file ORDER BY id')) {
    const buf = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data || [])
    if (fileBytes + buf.length > FILE_LIMIT) continue
    fileBytes += buf.length
    files.push({
      key: f.file_key,
      name: f.name,
      mime: f.mime,
      size: f.size,
      kind: f.kind,
      base64: buf.toString('base64')
    })
  }

  const records = {}
  for (const c of collections) {
    try {
      const drv = await driverOf(c.name)
      const fs2 = getFields(c.name)
      const rows = await drv.query(`SELECT * FROM ${drv.quote(tableOf(c.name))} ORDER BY ${drv.quote('id')}`)
      records[c.name] = rows.map((r) => serializeRow(fs2, r))
    } catch (e) {
      records[c.name] = []
    }
  }

  return {
    app: 'LowCode-Studio',
    version: pkg.version,
    exportedAt: new Date().toISOString(),
    datasources,
    collections,
    fields,
    pages,
    blocks,
    users,
    settings,
    templates,
    shares,
    flows,
    roles,
    files,
    records
  }
}

/* -------------------------------------------------------------------------- */
/*  导入                                                                       */
/* -------------------------------------------------------------------------- */

export async function importAll(payload, { mode = 'replace' } = {}) {
  if (!payload || payload.app !== 'LowCode-Studio' || !Array.isArray(payload.collections)) {
    throw new Error('备份文件格式不正确（缺少 collections 或 app 标识）')
  }

  /* 1. 清理现有业务表 */
  const existing = all('SELECT name FROM sys_collection')
  for (const c of existing) {
    await dropPhysicalTable(c.name)
  }
  if (mode === 'replace') {
    run('DELETE FROM sys_block')
    run('DELETE FROM sys_page')
    run('DELETE FROM sys_field')
    run('DELETE FROM sys_collection')
    run('DELETE FROM sys_export_template')
    run('DELETE FROM sys_share')
    run('DELETE FROM sys_flow')
    run('DELETE FROM sys_flow_log')
    run('DELETE FROM sys_file')
  }

  /* 2. 数据源 */
  for (const ds of payload.datasources || []) {
    if (!ds?.name) continue
    const exists = get('SELECT id FROM sys_datasource WHERE name = ?', [ds.name])
    if (!exists) {
      run('INSERT INTO sys_datasource (name,title,type,config) VALUES (?,?,?,?)', [
        ds.name,
        ds.title || ds.name,
        ds.type || 'sqlite',
        typeof ds.config === 'string' ? ds.config : JSON.stringify(ds.config || {})
      ])
    }
  }
  if (!get('SELECT id FROM sys_datasource WHERE name = ?', ['default'])) {
    run('INSERT INTO sys_datasource (name,title,type,config) VALUES (?,?,?,?)', [
      'default',
      '本地 SQLite',
      'sqlite',
      JSON.stringify({ file: path.join(DATA_DIR, 'lowcode.db') })
    ])
  }

  /* 3. 集合与字段 */
  let created = 0
  for (const c of payload.collections) {
    if (!isValidName(c.name)) continue
    run(
      'INSERT INTO sys_collection (name,title,description,icon,sort,datasource) VALUES (?,?,?,?,?,?)',
      [c.name, c.title || c.name, c.description || '', c.icon || 'Grid', c.sort || 0, c.datasource || 'default']
    )
    created++
  }

  /* 4. 物理表 + 字段 */
  for (const f of payload.fields || []) {
    if (!get('SELECT id FROM sys_collection WHERE name = ?', [f.collection_name])) continue
    run(
      `INSERT INTO sys_field (collection_name,name,title,type,required,unique_flag,default_value,options,relation_target,relation_multiple,placeholder,rules,sort)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        f.collection_name,
        f.name,
        f.title || f.name,
        f.type || 'string',
        f.required ? 1 : 0,
        f.unique_flag ? 1 : 0,
        f.default_value || '',
        typeof f.options === 'string' ? f.options : JSON.stringify(f.options || []),
        f.relation_target || '',
        f.relation_multiple ? 1 : 0,
        f.placeholder || '',
        typeof f.rules === 'string' ? f.rules : JSON.stringify(f.rules || {}),
        f.sort || 0
      ]
    )
  }
  for (const c of payload.collections) {
    if (!get('SELECT id FROM sys_collection WHERE name = ?', [c.name])) continue
    await createPhysicalTable(c.name)
  }
  for (const f of payload.fields || []) {
    if (!get('SELECT id FROM sys_collection WHERE name = ?', [f.collection_name])) continue
    await addPhysicalColumn(f.collection_name, { ...f, type: f.type || 'string' })
  }

  /* 5. 页面与区块 */
  const pageIdMap = {}
  for (const p of payload.pages || []) {
    const name = p.name || `page_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    if (p.id && !get('SELECT id FROM sys_page WHERE id = ?', [p.id])) {
      // 保留原 ID：分享链接、外部引用才不会失效
      run('INSERT INTO sys_page (id,name,title,icon,sort,is_home) VALUES (?,?,?,?,?,?)', [
        p.id,
        name,
        p.title,
        p.icon || 'Document',
        p.sort || 0,
        p.is_home ? 1 : 0
      ])
      pageIdMap[p.id] = p.id
      continue
    }
    const r = run('INSERT INTO sys_page (name,title,icon,sort,is_home) VALUES (?,?,?,?,?)', [
      name,
      p.title,
      p.icon || 'Document',
      p.sort || 0,
      p.is_home ? 1 : 0
    ])
    pageIdMap[p.id] = Number(r.lastInsertRowid)
  }
  for (const b of payload.blocks || []) {
    run(
      'INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)',
      [
        pageIdMap[b.page_id] || b.page_id,
        b.type || 'table',
        b.title || '',
        b.collection_name || '',
        typeof b.config === 'string' ? b.config : JSON.stringify(b.config || {}),
        b.sort || 0
      ]
    )
  }

  /* 6. 记录（保留 id 以维持关联） */
  let recordCount = 0
  for (const [name, rows] of Object.entries(payload.records || {})) {
    if (!Array.isArray(rows) || !get('SELECT id FROM sys_collection WHERE name = ?', [name])) continue
    const fields = getFields(name)
    const drv = await driverOf(name)
    for (const row of rows) {
      const cols = []
      const holders = []
      const params = []
      const push = (col, val) => {
        cols.push(drv.quote(col))
        holders.push('?')
        params.push(val)
      }
      if (row.id !== undefined) push('id', row.id)
      for (const f of fields) {
        if (!Object.prototype.hasOwnProperty.call(row, f.name)) continue
        push(f.name, toDbValue(f, row[f.name]))
      }
      if (row.created_at) push('created_at', row.created_at)
      if (row.updated_at) push('updated_at', row.updated_at)
      if (!cols.length) continue
      await drv.run(`INSERT INTO ${drv.quote(tableOf(name))} (${cols.join(',')}) VALUES (${holders.join(',')})`, params)
      recordCount++
    }
  }

  /* 7. 用户 / 设置 / 模板 / 分享 / 流程 */
  const keepUsers = get('SELECT COUNT(*) AS n FROM sys_user')?.n || 0
  for (const u of payload.users || []) {
    if (!u?.username) continue
    if (get('SELECT id FROM sys_user WHERE username = ?', [u.username])) continue
    run('INSERT INTO sys_user (username,password,name,role,status) VALUES (?,?,?,?,?)', [
      u.username,
      hashPassword(u.password || '123456'),
      u.name || u.username,
      u.role || 'viewer',
      u.status === 0 ? 0 : 1
    ])
  }
  if (!keepUsers) ensureDefaultUsers()

  for (const s of payload.settings || []) {
    if (!s?.key) continue
    run('INSERT INTO sys_setting (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [
      s.key,
      s.value
    ])
  }
  /* 附件：先放回 sys_file，模板/记录的 URL 才对得上 */
  for (const f of payload.files || []) {
    if (!f?.key || !f.base64) continue
    const buf = Buffer.from(f.base64, 'base64')
    run(
      'INSERT INTO sys_file (file_key,name,mime,size,data,kind,created_by) VALUES (?,?,?,?,?,?,?) ON CONFLICT(file_key) DO UPDATE SET data=excluded.data',
      [f.key, f.name || 'file', f.mime || 'application/octet-stream', buf.length, buf, f.kind || 'upload', 'backup']
    )
  }
  for (const t of payload.templates || []) {
    run(
      'INSERT INTO sys_export_template (name,collection_name,config,xlsx_key,xlsx_rev,xlsx_at) VALUES (?,?,?,?,?,?)',
      [
        t.name,
        t.collection_name,
        typeof t.config === 'string' ? t.config : JSON.stringify(t.config || {}),
        t.xlsx_key || '',
        Number(t.xlsx_rev || 0),
        t.xlsx_at || null
      ]
    )
  }
  for (const s of payload.shares || []) {
    run('INSERT INTO sys_share (page_id,token,expires_at,created_by,enabled) VALUES (?,?,?,?,?)', [
      s.page_id,
      s.token,
      s.expires_at || null,
      s.created_by || '',
      s.enabled ? 1 : 0
    ])
  }
  for (const r of payload.roles || []) {
    if (!r?.key) continue
    if (get('SELECT id FROM sys_role WHERE key = ?', [r.key])) {
      if (!r.is_system) {
        run('UPDATE sys_role SET name=?, description=?, perms=? WHERE key=?', [
          r.name,
          r.description || '',
          typeof r.perms === 'string' ? r.perms : JSON.stringify(r.perms || {}),
          r.key
        ])
      }
      continue
    }
    run('INSERT INTO sys_role (key,name,description,is_system,perms) VALUES (?,?,?,?,?)', [
      r.key,
      r.name || r.key,
      r.description || '',
      r.is_system ? 1 : 0,
      typeof r.perms === 'string' ? r.perms : JSON.stringify(r.perms || {})
    ])
  }

  for (const f of payload.flows || []) {
    run(
      'INSERT INTO sys_flow (name,collection_name,event,`condition`,actions,schedule_minutes,enabled) VALUES (?,?,?,?,?,?,?)',
      [
        f.name,
        f.collection_name,
        f.event || 'created',
        typeof f.condition === 'string' ? f.condition : JSON.stringify(f.condition || {}),
        typeof f.actions === 'string' ? f.actions : JSON.stringify(f.actions || []),
        f.schedule_minutes || 0,
        f.enabled ? 1 : 0
      ]
    )
  }

  return { ok: true, collections: created, records: recordCount }
}
