import path from 'node:path'
import { all, get, run, db, tableOf, quote, DATA_DIR } from './db.js'
import { insertRecord } from './data.js'
import { hashPassword } from './auth.js'

const S = (name, title, type = 'string', extra = {}) => ({ name, title, type, ...extra })

function addField(collection, f, sort) {
  run(
    `INSERT INTO sys_field (collection_name,name,title,type,required,unique_flag,default_value,options,relation_target,relation_multiple,placeholder,rules,config,sort)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      collection,
      f.name,
      f.title,
      f.type,
      f.required ? 1 : 0,
      f.unique_flag ? 1 : 0,
      f.default_value ?? '',
      JSON.stringify(f.options || []),
      f.relation_target || '',
      f.relation_multiple ? 1 : 0,
      f.placeholder || '',
      JSON.stringify(f.rules || {}),
      JSON.stringify(f.config || {}),
      sort
    ]
  )
}

export async function ensureSeed() {
  /* 默认数据源 */
  if (!get("SELECT id FROM sys_datasource WHERE name = 'default'")) {
    run('INSERT INTO sys_datasource (name,title,type,config) VALUES (?,?,?,?)', [
      'default',
      '本地 SQLite',
      'sqlite',
      JSON.stringify({ file: path.join(DATA_DIR, 'lowcode.db') })
    ])
  }
  /* 默认设置 */
  if (!get("SELECT key FROM sys_setting WHERE key = 'app'")) {
    run('INSERT INTO sys_setting (key,value) VALUES (?,?)', [
      'app',
      JSON.stringify({
        title: 'LowCode Studio',
        logo: '',
        theme: 'auto',
        accent: '#3b6cf6',
        loginSubtitle: '元数据驱动低代码平台',
        loginHeroTitle: '配置出业务系统\n不用等排期',
        loginHeroDesc: '数据建模 · 页面编排 · 联动规则 · 自动化流程 · 三级权限 · 多数据源',
        loginPoints: ['32 种字段类型，含成员、进度与自动编号', '可视化联动规则，不用写表达式', '跨表自动化与只读分享链接'],
        loginBg: '',
        loginGlow: true,
        loginGlowColor: '#3b6cf6',
        loginGlowOpacity: 35,
        showDemoAccounts: true,
        demoAccounts: [
          { label: '管理员', username: 'admin', password: 'admin123' },
          { label: '编辑者', username: 'manager', password: 'manager123' },
          { label: '查看者', username: 'viewer', password: 'viewer123' }
        ]
      })
    ])
  }

  if ((get('SELECT COUNT(*) AS n FROM sys_collection')?.n || 0) > 0) return false

  /* ------------------------------- 客户表 -------------------------------- */
  run('INSERT INTO sys_collection (name,title,description,icon,datasource) VALUES (?,?,?,?,?)', [
    'customer',
    '客户档案',
    '客户主数据，含等级、行业、联系方式与年度合同额',
    'User',
    'default'
  ])
  const customerFields = [
    S('name', '客户名称', 'string', { required: true, unique_flag: true, placeholder: '例如：宁波精成车业' }),
    S('level', '客户等级', 'select', {
      required: true,
      default_value: 'B',
      options: [
        { label: 'A 类重点', value: 'A', color: '#f56c6c' },
        { label: 'B 类普通', value: 'B', color: '#409eff' },
        { label: 'C 类潜在', value: 'C', color: '#909399' }
      ]
    }),
    S('industry', '所属行业', 'select', {
      options: [
        { label: '汽车零部件', value: 'auto' },
        { label: '家电制造', value: 'appliance' },
        { label: '新能源', value: 'energy' },
        { label: '其他', value: 'other' }
      ]
    }),
    S('contact', '联系人', 'string'),
    S('phone', '联系电话', 'phone', {
      rules: {
        logic: 'and',
        list: [
          {
            when: { logic: 'and', conditions: [{ field: 'level', op: 'eq', value: 'A' }] },
            action: 'require'
          }
        ]
      }
    }),
    S('email', '邮箱', 'email'),
    S('amount', '年度合同额', 'money', { placeholder: '单位：元' }),
    S('rating', '客户评分', 'rating'),
    S('active', '合作中', 'boolean', { default_value: 'true' }),
    S('signed_at', '首次签约', 'date'),
    S('logo', '客户 LOGO', 'image'),
    S('remark', '备注', 'text'),
    S('created_by', '创建人', 'created_by'),
    S('updated_at', '更新时间', 'updated_at')
  ]
  customerFields.forEach((f, i) => {
    createPhysicalTableSync('customer')
    addPhysicalColumnSync('customer', f)
    addField('customer', f, i + 1)
  })

  /* ------------------------------- 合同表 -------------------------------- */
  run('INSERT INTO sys_collection (name,title,description,icon,datasource) VALUES (?,?,?,?,?)', [
    'contract',
    '销售合同',
    '合同台账，关联客户档案',
    'Document',
    'default'
  ])
  const contractFields = [
    S('code', '合同编号', 'auto_number', { config: { prefix: 'HT' } }),
    S('title', '合同名称', 'string', { required: true }),
    S('customer_id', '客户', 'relation', { relation_target: 'customer', required: true }),
    S('amount', '合同金额', 'money'),
    S('status', '状态', 'select', {
      default_value: 'draft',
      options: [
        { label: '草稿', value: 'draft', color: '#909399' },
        { label: '执行中', value: 'running', color: '#409eff' },
        { label: '已完成', value: 'done', color: '#67c23a' },
        { label: '已终止', value: 'stopped', color: '#f56c6c' }
      ]
    }),
    S('sign_date', '签订日期', 'date'),
    S('progress', '履约进度', 'progress'),
    S('owner', '负责人', 'string'),
    S('members', '协作成员', 'users'),
    S('attachments', '合同附件', 'file'),
    S('remark', '备注', 'text'),
    S('customer_level', '客户等级（自动）', 'lookup', {
      config: { source: 'customer', matchLocal: 'customer_id', matchTarget: 'id', sourceField: 'level' }
    }),
    S('created_by', '创建人', 'created_by')
  ]
  contractFields.forEach((f, i) => {
    createPhysicalTableSync('contract')
    addPhysicalColumnSync('contract', f)
    addField('contract', f, i + 1)
  })

  /* ------------------------------- 页面 ---------------------------------- */
  const pageRes = run('INSERT INTO sys_page (name,title,icon,sort,is_home) VALUES (?,?,?,?,?)', [
    'customer_center',
    '客户运营',
    'User',
    1,
    1
  ])
  const pageId = Number(pageRes.lastInsertRowid)
  run('INSERT INTO sys_page (name,title,icon,sort,is_home) VALUES (?,?,?,?,?)', [
    'contract_center',
    '合同管理',
    'Tickets',
    2,
    0
  ])
  const contractPageId = Number(get('SELECT id FROM sys_page WHERE name = ?', ['contract_center']).id)

  const toolbarActions = [
    { key: 'create', title: '新建', type: 'create', scope: 'toolbar', icon: 'Plus', style: 'primary' },
    { key: 'bulkDelete', title: '批量删除', type: 'bulkDelete', scope: 'toolbar', icon: 'Delete', confirm: '确定删除选中的记录？' },
    { key: 'export', title: '导出', type: 'export', scope: 'toolbar', icon: 'Download' },
    { key: 'refresh', title: '刷新', type: 'refresh', scope: 'toolbar', icon: 'Refresh' }
  ]
  const rowActions = [
    { key: 'edit', title: '编辑', type: 'edit', scope: 'row', style: 'primary' },
    { key: 'delete', title: '删除', type: 'delete', scope: 'row', style: 'danger', confirm: '确定删除该记录？' }
  ]

  run('INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)', [
    pageId,
    'table',
    '客户列表',
    'customer',
    JSON.stringify({
      columns: ['name', 'level', 'industry', 'contact', 'phone', 'amount', 'rating', 'active', 'signed_at', 'created_by', 'updated_at'],
      pageSize: 10,
      orderBy: 'id',
      orderDir: 'desc',
      showIndex: false,
      selection: true,
      searchable: true,
      filter: {},
      formFields: [],
      actions: [
        ...toolbarActions,
        {
          key: 'mark_vip',
          title: '升为 A 类',
          type: 'script',
          scope: 'toolbar',
          icon: 'Star',
          config: {
            code: `if (!ids.length) throw new Error('请先选择记录');
for (const id of ids) {
  await db.run("UPDATE t_customer SET level = 'A', phone = CASE WHEN phone IS NULL OR phone = '' THEN '待补充' ELSE phone END WHERE id = ?", [id]);
}
message('已将 ' + ids.length + ' 个客户升为 A 类');
return { affected: ids.length };`
          }
        },
        ...rowActions
      ]
    }),
    1
  ])

  run('INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)', [
    contractPageId,
    'table',
    '合同台账',
    'contract',
    JSON.stringify({
      columns: ['code', 'title', 'customer_id', 'amount', 'status', 'progress', 'members', 'owner'],
      pageSize: 10,
      orderBy: 'id',
      orderDir: 'desc',
      selection: true,
      searchable: true,
      filter: {},
      formFields: [],
      actions: [...toolbarActions, ...rowActions]
    }),
    1
  ])

  /* ------------------------------- 数据 ---------------------------------- */
  const customers = [
    { name: '宁波精成车业', level: 'A', industry: 'auto', contact: '王海涛', phone: '13805741234', email: 'wang@jc-auto.cn', amount: 1860000, rating: 5, active: true, signed_at: '2023-04-12', remark: '年度框架协议，季度结算' },
    { name: '苏州安瑞电气', level: 'A', industry: 'energy', contact: '李霞', phone: '13912345678', email: 'lixia@anrui.com', amount: 920000, rating: 4, active: true, signed_at: '2024-01-08', remark: '' },
    { name: '合肥美菱配套', level: 'B', industry: 'appliance', contact: '张伟', phone: '13655556666', email: 'zhangwei@meiling.cn', amount: 460000, rating: 3, active: true, signed_at: '2024-06-20', remark: '需跟进色板确认' },
    { name: '常州新程精密', level: 'B', industry: 'auto', contact: '陈磊', phone: '', email: 'chenlei@xincheng.com', amount: 275000, rating: 2, active: false, signed_at: '2022-11-30', remark: '暂停合作，保留档案' },
    { name: '深圳晟辉新能源', level: 'C', industry: 'energy', contact: '刘洋', phone: '13700112233', email: '', amount: 0, rating: 1, active: true, signed_at: '', remark: '潜在客户，待拜访' }
  ]
  for (const c of customers) await insertRecord('customer', c, { silent: true, actor: '系统初始化' })

  const ids = all('SELECT id, name FROM t_customer').reduce((m, r) => ({ ...m, [r.name]: r.id }), {})
  const contracts = [
    { title: '2026 年注塑件供货合同', customer_id: ids['宁波精成车业'], amount: 980000, status: 'running', progress: 62, sign_date: '2026-01-15', owner: '赵敏', members: ['admin', 'manager'] },
    { title: '电气外壳年度框架', customer_id: ids['苏州安瑞电气'], amount: 620000, status: 'running', progress: 35, sign_date: '2026-02-01', owner: '赵敏', members: ['manager'] },
    { title: '冰箱面板配套合同', customer_id: ids['合肥美菱配套'], amount: 260000, status: 'draft', progress: 0, sign_date: '', owner: '孙楠', members: [] },
    { title: '精密结构件试产协议', customer_id: ids['常州新程精密'], amount: 120000, status: 'done', progress: 100, sign_date: '2025-08-09', owner: '孙楠', members: ['admin'] }
  ]
  for (const c of contracts) await insertRecord('contract', c, { silent: true, actor: '系统初始化' })

  /* ---------------------------- 导出模板 / 自动化 -------------------------- */
  run('INSERT INTO sys_export_template (name,collection_name,config) VALUES (?,?,?)', [
    '客户外发名单',
    'customer',
    JSON.stringify({
      title: '客户名单',
      subtitle: '仅用于对外沟通，请勿外传',
      fileName: '客户外发名单',
      footer: '本表由 LowCode Studio 自动生成',
      columns: [
        { field: 'name', title: '客户名称' },
        { field: 'industry', title: '行业' },
        { field: 'contact', title: '联系人' },
        { field: 'phone', title: '联系电话' }
      ]
    })
  ])

  run('INSERT INTO sys_flow (name,collection_name,event,`condition`,actions,enabled) VALUES (?,?,?,?,?,1)', [
    '大额合同自动升级客户',
    'contract',
    'created',
    JSON.stringify({ logic: 'and', conditions: [{ field: 'amount', op: 'gte', value: 500000 }] }),
    JSON.stringify([
      {
        type: 'script',
        code: `if (!record.customer_id) { message('未关联客户，跳过'); return }
await db.update('customer', record.customer_id, { level: 'A' })
message('客户 #' + record.customer_id + ' 已升级为 A 类')`
      }
    ])
  ])

  /* 演示：跨数据表条件 + 跨表更新（合同 → 关联客户） */
  run('INSERT INTO sys_flow (name,collection_name,event,`condition`,actions,enabled) VALUES (?,?,?,?,?,1)', [
    'A 类客户合同变更时回写客户',
    'contract',
    'updated',
    JSON.stringify({
      logic: 'and',
      conditions: [{ via: 'customer_id', collection: 'customer', field: 'level', op: 'eq', value: 'A' }]
    }),
    JSON.stringify([
      {
        type: 'updateRelated',
        localField: 'customer_id',
        collection: 'customer',
        field: 'rating',
        value: 5
      },
      { type: 'notify', message: 'A 类客户的合同「{{title}}」有变更，客户评分已置为 5 星' }
    ])
  ])

  /* --------------------- 演示：受限的「销售专员」角色 --------------------- */
  if (!get("SELECT id FROM sys_role WHERE key = 'sales'")) {
    run('INSERT INTO sys_role (key,name,description,is_system,perms) VALUES (?,?,?,0,?)', [
      'sales',
      '销售专员',
      '只能查看「合同管理」页面并导出，不能修改数据，也看不到客户档案',
      JSON.stringify({
        menus: ['dashboard'],
        canDesign: false,
        canWrite: false,
        canExport: true,
        pages: {
          [String(contractPageId)]: { blocks: ['*'], actions: ['export', 'refresh'] }
        }
      })
    ])
    run('INSERT INTO sys_user (username,password,name,role,status) VALUES (?,?,?,?,1)', [
      'sales01',
      hashPassword('sales123'),
      '销售小王',
      'sales'
    ])
  }

  console.log('[seed] 演示数据初始化完成')
  return true
}

/* 同步包装：seed 阶段直接用 sqlite 元数据库，避免异步 */
function createPhysicalTableSync(name) {
  db.exec(`CREATE TABLE IF NOT EXISTS ${quote(tableOf(name))} (
    ${quote('id')} INTEGER PRIMARY KEY AUTOINCREMENT,
    ${quote('created_at')} TEXT DEFAULT (datetime('now','localtime')),
    ${quote('updated_at')} TEXT,
    ${quote('created_by')} TEXT,
    ${quote('updated_by')} TEXT
  )`)
}
function addPhysicalColumnSync(name, f) {
  const cols = db.prepare(`PRAGMA table_info(${quote(tableOf(name))})`).all().map((c) => c.name)
  if (cols.includes(f.name)) return
  const map = { number: 'REAL', money: 'REAL', percent: 'REAL', integer: 'INTEGER', boolean: 'INTEGER', rating: 'INTEGER' }
  db.exec(`ALTER TABLE ${quote(tableOf(name))} ADD COLUMN ${quote(f.name)} ${map[f.type] || 'TEXT'}`)
}
