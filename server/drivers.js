import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

/* -------------------------------------------------------------------------- */
/*  标识符与类型映射                                                           */
/* -------------------------------------------------------------------------- */

const TYPE_MAP = {
  sqlite: {
    string: 'TEXT',
    text: 'TEXT',
    json: 'TEXT',
    number: 'REAL',
    integer: 'INTEGER',
    boolean: 'INTEGER',
    date: 'TEXT',
    datetime: 'TEXT'
  },
  mysql: {
    string: 'VARCHAR(500)',
    text: 'LONGTEXT',
    json: 'LONGTEXT',
    number: 'DOUBLE',
    integer: 'INT',
    boolean: 'TINYINT(1)',
    date: 'VARCHAR(20)',
    datetime: 'VARCHAR(30)'
  },
  oracle: {
    string: 'VARCHAR2(500)',
    text: 'CLOB',
    json: 'CLOB',
    number: 'NUMBER(18,4)',
    integer: 'NUMBER(18)',
    boolean: 'NUMBER(1)',
    date: 'VARCHAR2(20)',
    datetime: 'VARCHAR2(30)'
  }
}

const TEXT_TYPES = new Set([
  'string',
  'text',
  'email',
  'url',
  'select',
  'multiselect',
  'json',
  'date',
  'datetime',
  'image',
  'file',
  'color',
  'relation',
  'phone'
])

/** 业务语义类型 → 物理列类型 */
export function columnType(dialect, type) {
  const map = TYPE_MAP[dialect] || TYPE_MAP.sqlite
  if (TEXT_TYPES.has(type)) return map.string === 'TEXT' ? 'TEXT' : map.text === 'LONGTEXT' && type === 'text' ? 'LONGTEXT' : map.string
  if (type === 'text') return map.text
  if (type === 'json') return map.json
  if (type === 'number' || type === 'money' || type === 'percent') return map.number
  if (type === 'integer' || type === 'boolean' || type === 'rating') return map.integer
  if (type === 'progress' || type === 'duration') return map.integer
  return map.string
}

export const isTextualType = (t) => TEXT_TYPES.has(t)

/* -------------------------------------------------------------------------- */
/*  SQLite                                                                     */
/* -------------------------------------------------------------------------- */

const sqliteCache = new Map()

export function openSqlite(file) {
  const abs = path.resolve(file)
  if (sqliteCache.has(abs)) return sqliteCache.get(abs)
  const dir = path.dirname(abs)
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(abs)
  try {
    db.exec('PRAGMA journal_mode = WAL')
  } catch {}
  sqliteCache.set(abs, db)
  return db
}

export function sqliteDriver(file) {
  const db = openSqlite(file)
  const q = (id) => '"' + String(id).replace(/"/g, '""') + '"'
  return {
    dialect: 'sqlite',
    label: 'SQLite',
    quote: q,
    ph: () => '?',
    now: "datetime('now','localtime')",
    async query(sql, params = []) {
      return db.prepare(sql).all(...params)
    },
    async one(sql, params = []) {
      return db.prepare(sql).get(...params)
    },
    async exec(sql) {
      db.exec(sql)
      return { changes: 0, lastId: 0 }
    },
    async run(sql, params = []) {
      const r = db.prepare(sql).run(...params)
      return { changes: Number(r.changes || 0), lastId: Number(r.lastInsertRowid || 0) }
    },
    async insertReturning(sql, params = []) {
      const r = db.prepare(sql).run(...params)
      return Number(r.lastInsertRowid || 0)
    },
    ddl: {
      create: (t) =>
        `CREATE TABLE IF NOT EXISTS ${q(t)} (
          ${q('id')} INTEGER PRIMARY KEY AUTOINCREMENT,
          ${q('created_at')} TEXT DEFAULT (datetime('now','localtime')),
          ${q('updated_at')} TEXT,
          ${q('created_by')} TEXT,
          ${q('updated_by')} TEXT
        )`,
      add: (t, f) => `ALTER TABLE ${q(t)} ADD COLUMN ${q(f.name)} ${columnType('sqlite', f.type)}`,
      drop: (t, c) => `ALTER TABLE ${q(t)} DROP COLUMN ${q(c)}`,
      rename: (t, a, b) => `ALTER TABLE ${q(t)} RENAME COLUMN ${q(a)} TO ${q(b)}`,
      index: (t, name, col) => `CREATE UNIQUE INDEX IF NOT EXISTS ${q(name)} ON ${q(t)} (${q(col)})`
    },
    async columns(table) {
      try {
        return db.prepare(`PRAGMA table_info(${q(table)})`).all().map((c) => c.name)
      } catch {
        return []
      }
    },
    limitClause: () => ' LIMIT ? OFFSET ?',
    limitParams: (limit, offset) => [limit, offset]
  }
}

/* -------------------------------------------------------------------------- */
/*  MySQL                                                                      */
/* -------------------------------------------------------------------------- */

const mysqlPools = new Map()

export async function mysqlDriver(cfg = {}) {
  const key = `${cfg.host}:${cfg.port}:${cfg.database}:${cfg.user}`
  let pool = mysqlPools.get(key)
  if (!pool) {
    let mysql
    try {
      mysql = await import('mysql2/promise')
    } catch {
      const e = new Error('未安装 mysql2 驱动，请先执行：npm i mysql2')
      e.status = 500
      throw e
    }
    pool = mysql.createPool({
      host: cfg.host || '127.0.0.1',
      port: Number(cfg.port) || 3306,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      waitForConnections: true,
      connectionLimit: 5,
      dateStrings: true,
      multipleStatements: false,
      connectTimeout: 8000
    })
    mysqlPools.set(key, pool)
  }
  const q = (id) => '`' + String(id).replace(/`/g, '``') + '`'
  return {
    dialect: 'mysql',
    label: 'MySQL',
    quote: q,
    ph: () => '?',
    now: 'NOW()',
    async query(sql, params = []) {
      const [rows] = await pool.execute(sql, params)
      return rows
    },
    async one(sql, params = []) {
      const [rows] = await pool.execute(sql, params)
      return rows[0]
    },
    async exec(sql) {
      await pool.query(sql)
      return { changes: 0, lastId: 0 }
    },
    async run(sql, params = []) {
      const [r] = await pool.execute(sql, params)
      return { changes: Number(r.affectedRows || 0), lastId: Number(r.insertId || 0) }
    },
    async insertReturning(sql, params = []) {
      const [r] = await pool.execute(sql, params)
      return Number(r.insertId || 0)
    },
    ddl: {
      create: (t) =>
        `CREATE TABLE IF NOT EXISTS ${q(t)} (
          ${q('id')} INT AUTO_INCREMENT PRIMARY KEY,
          ${q('created_at')} DATETIME DEFAULT CURRENT_TIMESTAMP,
          ${q('updated_at')} DATETIME NULL,
          ${q('created_by')} VARCHAR(64) NULL,
          ${q('updated_by')} VARCHAR(64) NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
      add: (t, f) => `ALTER TABLE ${q(t)} ADD COLUMN ${q(f.name)} ${columnType('mysql', f.type)} NULL`,
      drop: (t, c) => `ALTER TABLE ${q(t)} DROP COLUMN ${q(c)}`,
      rename: (t, a, b) => `ALTER TABLE ${q(t)} RENAME COLUMN ${q(a)} TO ${q(b)}`,
      index: (t, name, col) => `CREATE UNIQUE INDEX ${q(name)} ON ${q(t)} (${q(col)})`
    },
    async columns(table) {
      try {
        const [rows] = await pool.execute(
          'SELECT COLUMN_NAME AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?',
          [table]
        )
        return rows.map((r) => r.c)
      } catch {
        return []
      }
    },
    limitClause: () => ' LIMIT ? OFFSET ?',
    limitParams: (limit, offset) => [limit, offset],
    async ping() {
      await pool.query('SELECT 1')
      return true
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Oracle                                                                     */
/* -------------------------------------------------------------------------- */

const oraclePools = new Map()

export async function oracleDriver(cfg = {}) {
  const key = `${cfg.user}@${cfg.connectString}`
  let pool = oraclePools.get(key)
  if (!pool) {
    let oracledb
    try {
      oracledb = await import('oracledb')
    } catch {
      const e = new Error('未安装 oracledb 驱动，请先执行：npm i oracledb')
      e.status = 500
      throw e
    }
    const mod = oracledb.default || oracledb
    mod.outFormat = mod.OUT_FORMAT_OBJECT
    pool = await mod.createPool({
      user: cfg.user,
      password: cfg.password,
      connectString: cfg.connectString,
      poolMin: 0,
      poolMax: 4
    })
    pool.__mod = mod
    oraclePools.set(key, pool)
  }
  const mod = pool.__mod
  const q = (id) => '"' + String(id).replace(/"/g, '""') + '"'
  const bind = (params) => {
    const out = {}
    params.forEach((v, i) => {
      out[`p${i + 1}`] = v === undefined ? null : v
    })
    return out
  }
  const sqlWithBinds = (sql) => {
    let i = 0
    return sql.replace(/\?/g, () => `:p${++i}`)
  }

  async function withConn(fn) {
    const conn = await pool.getConnection()
    try {
      return await fn(conn)
    } finally {
      try {
        await conn.close()
      } catch {}
    }
  }

  return {
    dialect: 'oracle',
    label: 'Oracle',
    quote: q,
    ph: () => '?',
    now: 'SYSTIMESTAMP',
    async query(sql, params = []) {
      return withConn(async (conn) => {
        const r = await conn.execute(sqlWithBinds(sql), bind(params), { outFormat: mod.OUT_FORMAT_OBJECT })
        return r.rows || []
      })
    },
    async one(sql, params = []) {
      const rows = await this.query(sql, params)
      return rows[0]
    },
    async exec(sql) {
      await withConn(async (conn) => {
        try {
          await conn.execute(sql, {}, { autoCommit: true })
        } catch (e) {
          if (!/ORA-00955|ORA-01430|ORA-00957|ORA-02275/.test(e.message)) throw e
        }
      })
      return { changes: 0, lastId: 0 }
    },
    async run(sql, params = []) {
      return withConn(async (conn) => {
        const r = await conn.execute(sqlWithBinds(sql), bind(params), { autoCommit: true })
        return { changes: Number(r.rowsAffected || 0), lastId: 0 }
      })
    },
    async insertReturning(sql, params = []) {
      return withConn(async (conn) => {
        const binds = { ...bind(params), rid: { type: mod.NUMBER, dir: mod.BIND_OUT } }
        const r = await conn.execute(sql, binds, { autoCommit: true })
        return Number(r.outBinds?.rid?.[0] || 0)
      })
    },
    ddl: {
      create: (t) =>
        `CREATE TABLE ${q(t)} (
          ${q('id')} NUMBER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          ${q('created_at')} TIMESTAMP DEFAULT SYSTIMESTAMP,
          ${q('updated_at')} TIMESTAMP NULL,
          ${q('created_by')} VARCHAR2(64),
          ${q('updated_by')} VARCHAR2(64)
        )`,
      add: (t, f) => `ALTER TABLE ${q(t)} ADD (${q(f.name)} ${columnType('oracle', f.type)})`,
      drop: (t, c) => `ALTER TABLE ${q(t)} DROP COLUMN ${q(c)}`,
      rename: (t, a, b) => `ALTER TABLE ${q(t)} RENAME COLUMN ${q(a)} TO ${q(b)}`,
      index: (t, name, col) => `CREATE UNIQUE INDEX ${q(name)} ON ${q(t)} (${q(col)})`
    },
    async columns(table) {
      try {
        const rows = await this.query(
          'SELECT COLUMN_NAME AS C FROM USER_TAB_COLUMNS WHERE TABLE_NAME = ?',
          [String(table).toUpperCase()]
        )
        return rows.map((r) => r.C || r.c)
      } catch {
        return []
      }
    },
    limitClause: () => ' OFFSET ? ROWS FETCH NEXT ? ROWS ONLY',
    // Oracle 的 OFFSET/FETCH 不接受绑定变量位置与 sqlite/mysql 相同，调用方会内联数字
    limitParams: (limit, offset) => [offset, limit],
    async ping() {
      await this.query('SELECT 1 AS ok FROM DUAL')
      return true
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  统一入口                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * @param {{type:string, config:object}} ds
 */
export async function getDriver(ds, fallbackFile) {
  const type = (ds?.type || 'sqlite').toLowerCase()
  const cfg = ds?.config || {}
  if (type === 'sqlite') return sqliteDriver(cfg.file || fallbackFile)
  if (type === 'mysql') return mysqlDriver(cfg)
  if (type === 'oracle') return oracleDriver(cfg)
  const e = new Error(`不支持的数据源类型：${type}`)
  e.status = 400
  throw e
}

export async function testConnection(ds, fallbackFile) {
  try {
    const drv = await getDriver(ds, fallbackFile)
    if (drv.ping) await drv.ping()
    else await drv.query('SELECT 1 AS ok')
    return { ok: true, message: `${drv.label} 连接成功` }
  } catch (e) {
    return { ok: false, message: e.message }
  }
}
