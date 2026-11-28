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

  /* --------------------- 功能演示：一张表覆盖所有字段类型 ------------------ */
  run('INSERT INTO sys_collection (name,title,description,icon,datasource) VALUES (?,?,?,?,?)', [
    'showcase',
    '功能演示',
    '一张表覆盖 32 种字段类型与联动规则，配合「功能演示」页面查看效果',
    'MagicStick',
    'default'
  ])
  const showcaseFields = [
    S('code', '单号', 'auto_number', { config: { prefix: 'DEMO' } }),
    S('title', '标题', 'string', { required: true, placeholder: '例如：A 型外壳打样' }),
    S('summary', '摘要', 'text'),
    S('detail', '详情', 'richtext'),
    S('qty', '数量', 'number'),
    S('count', '件数', 'integer'),
    S('price', '单价', 'money'),
    S('discount', '折扣', 'percent'),
    S('progress', '进度', 'progress'),
    S('cost_time', '耗时', 'duration'),
    S('urgent', '加急', 'boolean'),
    S('due_date', '交付日期', 'date', {
      rules: {
        logic: 'and',
        list: [
          {
            when: { logic: 'and', conditions: [{ field: 'tags', op: 'contains', value: 'urgent' }] },
            action: 'require'
          }
        ]
      }
    }),
    S('remind_at', '提醒时间', 'datetime'),
    S('category', '分类', 'select', {
      default_value: 'sample',
      options: [
        { label: '打样', value: 'sample', color: '#409eff' },
        { label: '量产', value: 'mass', color: '#67c23a' },
        { label: '返修', value: 'repair', color: '#e6a23c' }
      ]
    }),
    S('tags', '标签', 'multiselect', {
      options: [
        { label: '加急', value: 'urgent', color: '#f56c6c' },
        { label: '外协', value: 'outsource', color: '#909399' },
        { label: '质检', value: 'qc', color: '#409eff' }
      ]
    }),
    S('customer_id', '客户', 'relation', { relation_target: 'customer' }),
    S('cover', '封面图', 'image'),
    S('attachments', '附件', 'file'),
    S('color', '标识色', 'color'),
    S('score', '评分', 'rating'),
    S('phone', '联系电话', 'phone'),
    S('email', '邮箱', 'email'),
    S('website', '参考链接', 'url'),
    S('extra', '扩展信息', 'json'),
    S('owner', '负责人', 'user'),
    S('members', '协作人', 'users'),
    S('place', '交付地点', 'location'),
    S('customer_level', '客户等级（自动）', 'lookup', {
      config: { source: 'customer', matchLocal: 'customer_id', matchTarget: 'id', sourceField: 'level' }
    }),
    S('created_at', '创建时间', 'created_at'),
    S('updated_at', '更新时间', 'updated_at'),
    S('created_by', '创建人', 'created_by'),
    S('updated_by', '更新人', 'updated_by')
  ]
  showcaseFields.forEach((f, i) => {
    createPhysicalTableSync('showcase')
    addPhysicalColumnSync('showcase', f)
    addField('showcase', f, i + 1)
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

  /* 功能演示页：说明 + 表格 + 快速登记 */
  const demoPageRes = run('INSERT INTO sys_page (name,title,icon,sort,is_home) VALUES (?,?,?,?,?)', [
    'showcase_demo',
    '功能演示',
    'MagicStick',
    3,
    0
  ])
  const demoPageId = Number(demoPageRes.lastInsertRowid)

  run('INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)', [
    demoPageId,
    'markdown',
    '',
    '',
    JSON.stringify({
      content: [
        '## 这张演示表用了全部 32 种字段类型',
        '**自动类**：单号（自动编号 DEMO-日期-序号）、客户等级（按客户自动带出）、创建/更新时间、创建人/更新人。',
        '**输入类**：单行/多行/富文本、数量与件数、单价（¥）、折扣（%）、进度（滑块）、耗时（秒→1h30m）、加急（开关）、日期与时间、分类（单选）、标签（多选）、客户（关联）、封面图、附件、标识色、评分、电话、邮箱、链接、扩展信息（JSON）、负责人（成员）、协作人（多选成员）、交付地点。',
        '**联动规则**：标签里勾了「加急」→ 交付日期自动变必填。试试在下面「快速登记」里勾选加急。',
        '**自动化**：新建且加急 → 写一条提醒到自动化日志。',
        '**打印模板**：系统设置 → 导出模板里有「工单打印模板（版式）」，可预览与导出。'
      ].join('\n')
    }),
    1
  ])

  run('INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)', [
    demoPageId,
    'table',
    '演示数据',
    'showcase',
    JSON.stringify({
      columns: ['code', 'title', 'category', 'customer_id', 'price', 'progress', 'score', 'owner', 'urgent', 'due_date'],
      pageSize: 10,
      orderBy: 'id',
      orderDir: 'desc',
      showIndex: false,
      selection: true,
      searchable: true,
      filter: {},
      formFields: [],
      actions: [
        { key: 'create', title: '新建', type: 'create', scope: 'toolbar', icon: 'Plus', style: 'primary' },
        { key: 'export', title: '导出', type: 'export', scope: 'toolbar', icon: 'Download' },
        { key: 'refresh', title: '刷新', type: 'refresh', scope: 'toolbar', icon: 'Refresh' },
        {
          key: 'finish',
          title: '标记完成',
          type: 'script',
          scope: 'toolbar',
          icon: 'CircleCheck',
          config: {
            code: "if (!ids.length) throw new Error('请先选择记录');\nfor (const id of ids) {\n  await db.run('UPDATE t_showcase SET progress = 100 WHERE id = ?', [id]);\n}\nmessage('已将 ' + ids.length + ' 条记录进度置为 100%');\nreturn { affected: ids.length };"
          }
        },
        { key: 'edit', title: '编辑', type: 'edit', scope: 'row', style: 'primary' },
        { key: 'delete', title: '删除', type: 'delete', scope: 'row', style: 'danger', confirm: '确定删除该记录？' }
      ]
    }),
    2
  ])

  run('INSERT INTO sys_block (page_id,type,title,collection_name,config,sort) VALUES (?,?,?,?,?,?)', [
    demoPageId,
    'form',
    '快速登记',
    'showcase',
    JSON.stringify({
      formFields: ['title', 'category', 'customer_id', 'price', 'due_date', 'tags', 'detail']
    }),
    3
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

  const showcaseRows = [
    {
      title: 'A 型外壳打样',
      summary: '客户要求 3 天内出首件',
      detail: '<p>材料 <b>PC+ABS</b>，色号 RAL9010，表面细咬花。</p>',
      qty: 120.5,
      count: 120,
      price: 18.6,
      discount: 95,
      progress: 45,
      cost_time: 5400,
      urgent: true,
      due_date: '2026-12-02',
      remind_at: '2026-12-01 09:00:00',
      category: 'sample',
      tags: ['urgent', 'qc'],
      customer_id: ids['宁波精成车业'],
      color: '#3b6cf6',
      score: 5,
      phone: '13805741234',
      email: 'wang@jc-auto.cn',
      website: 'https://example.com/spec',
      extra: { mold: 'M-1024', cavity: 2 },
      owner: 'admin',
      members: ['admin', 'manager'],
      place: '宁波市鄞州区姜山镇'
    },
    {
      title: '冰箱面板小批量',
      summary: '首批 300 件试产',
      detail: '<p>按上一版色板生产，注意<b>色差 ≤ 1.0</b>。</p>',
      qty: 300,
      count: 300,
      price: 26,
      discount: 100,
      progress: 100,
      cost_time: 7200,
      urgent: false,
      due_date: '2026-11-20',
      remind_at: '',
      category: 'mass',
      tags: ['qc'],
      customer_id: ids['合肥美菱配套'],
      color: '#67c23a',
      score: 4,
      phone: '13655556666',
      email: 'zhangwei@meiling.cn',
      website: '',
      extra: { line: '2 号注塑机' },
      owner: 'manager',
      members: ['manager'],
      place: '合肥市经开区'
    },
    {
      title: '旧模具返修',
      summary: '滑块磨损，需补焊后抛光',
      detail: '<p>返修后需做 <b>200 模次</b> 试模验证。</p>',
      qty: 1,
      count: 1,
      price: 3200,
      discount: 100,
      progress: 20,
      cost_time: 1800,
      urgent: false,
      due_date: '',
      remind_at: '',
      category: 'repair',
      tags: ['outsource'],
      customer_id: ids['常州新程精密'],
      color: '#e6a23c',
      score: 3,
      phone: '',
      email: 'chenlei@xincheng.com',
      website: '',
      extra: { mold: 'M-0771' },
      owner: 'admin',
      members: [],
      place: '常州市武进区'
    }
  ]
  for (const r of showcaseRows) await insertRecord('showcase', r, { silent: true, actor: '系统初始化' })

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

  run('INSERT INTO sys_export_template (name,collection_name,config) VALUES (?,?,?)', [
    '工单打印模板（版式）',
    'showcase',
    JSON.stringify({
      layout: 'grid',
      title: '工单打印单',
      subtitle: '版式模板示例：标题 / 表头 / 数据行 / 页脚',
      footer: '本单由 LowCode Studio 生成',
      fileName: '工单打印单',
      grid: {
        cols: 4,
        rows: [
          { type: 'title', cells: ['工单打印单'] },
          { type: 'header', cells: ['单号', '标题 / 客户', '金额', '进度'] },
          { type: 'data', cells: ['{{code}}', '{{title}} / {{customer_id}}', '{{price}}', '{{progress}}'] },
          { type: 'data', cells: ['分类：{{category}}', '负责人：{{owner}}', '交付：{{due_date}}', '标签：{{tags}}'] },
          { type: 'footer', cells: ['打印人：{{created_by}} · 打印时间 {{today}}'] }
        ]
      }
    })
  ])

  run('INSERT INTO sys_flow (name,collection_name,event,`condition`,actions,enabled) VALUES (?,?,?,?,?,1)', [
    '加急工单提醒',
    'showcase',
    'created',
    JSON.stringify({ logic: 'and', conditions: [{ field: 'urgent', op: 'truthy' }] }),
    JSON.stringify([{ type: 'notify', message: '收到加急工单：{{title}}' }])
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
