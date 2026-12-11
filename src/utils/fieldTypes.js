export const TYPES = [
  {
    value: 'string',
    label: '单行文本',
    icon: 'EditPen',
    group: '基础',
    usage: '姓名、编号、标题等短文本',
    detail: '存为文本，支持唯一约束与关键字搜索，最常用的字段。',
    example: '客户名称：宁波精成车业'
  },
  {
    value: 'text',
    label: '多行文本',
    icon: 'Document',
    group: '基础',
    usage: '备注、描述、解决方案等长文本',
    detail: '表单里显示为多行输入框，表格中默认省缩略显示，不参与排序。',
    example: '备注：年度框架协议，季度结算'
  },
  {
    value: 'number',
    label: '数字',
    icon: 'Odometer',
    group: '数值',
    usage: '数量、比例、任意带小数的数值',
    detail: '存为浮点数，表单用数字输入框（保留两位小数），可用于大小比较筛选。',
    example: '数量：12.5'
  },
  {
    value: 'integer',
    label: '整数',
    icon: 'Sort',
    group: '数值',
    usage: '件数、人数、次数等只要整数的场景',
    detail: '存为整数，输入时自动取整，避免出现 3.0001 这类脏数据。',
    example: '人数：36'
  },
  {
    value: 'money',
    label: '金额',
    icon: 'Money',
    group: '数值',
    usage: '合同额、单价、成本',
    detail: '存为浮点，列表显示货币符号与千分位；字段配置里可设小数位（默认 2）与货币符号（留空则不显示）。',
    example: '¥ 1,860,000.00'
  },
  {
    value: 'percent',
    label: '百分比',
    icon: 'PieChart',
    group: '数值',
    usage: '折扣率、完成率、良品率',
    detail: '只存数值本身（如 85 表示 85%），展示时补 %，避免 0.85 / 85 两种写法混用。',
    example: '完成率：85%'
  },
  {
    value: 'boolean',
    label: '开关',
    icon: 'Switch',
    group: '基础',
    usage: '是否启用、是否合作中、是否加急',
    detail: '存 0/1，表单是开关，列表显示“是/否”标签，筛选时按 true / false 过滤。',
    example: '合作中：是'
  },
  {
    value: 'date',
    label: '日期',
    icon: 'Calendar',
    group: '时间',
    usage: '签约日期、生日、交付日',
    detail: '按 YYYY-MM-DD 存文本，跨数据库最稳，可直接按字符串比较区间。',
    example: '2026-01-15'
  },
  {
    value: 'datetime',
    label: '日期时间',
    icon: 'Clock',
    group: '时间',
    usage: '需要精确到时分秒的时间点',
    detail: '按 YYYY-MM-DD HH:mm:ss 存文本，表单带时间选择。',
    example: '2026-01-15 09:30:00'
  },
  {
    value: 'select',
    label: '单选',
    icon: 'Select',
    group: '选项',
    usage: '状态、等级、类型等固定枚举',
    detail: '选项可配颜色标签；存储的是“值”，界面显示“名称”，改名称不影响历史数据。',
    example: '状态：执行中'
  },
  {
    value: 'multiselect',
    label: '多选',
    icon: 'Operation',
    group: '选项',
    usage: '标签、适用工艺、涉及部门',
    detail: '以 JSON 数组存储多个值，列表用“/”拼接展示，支持包含筛选。',
    example: '工艺：注塑 / 喷涂'
  },
  {
    value: 'relation',
    label: '关联记录',
    icon: 'Connection',
    group: '关系',
    usage: '合同关联客户、工单关联设备',
    detail: '选择另一张数据表的记录，存目标 id；表单里是可搜索下拉，列表自动显示对方名称。',
    example: '客户：宁波精成车业'
  },
  {
    value: 'image',
    label: '图片',
    icon: 'Picture',
    group: '文件',
    usage: '客户 LOGO、产品图、现场照片',
    detail: '上传后只保存图片地址，列表显示缩略图可点击放大，单张，支持 jpg/png/webp；单个文件大小上限可在字段配置里设（默认 8MB）。',
    example: '/uploads/1699999-ab12.png'
  },
  {
    value: 'file',
    label: '附件',
    icon: 'Files',
    group: '文件',
    usage: '合同扫描件、检测报告、图纸',
    detail: '支持多个文件，存文件名 + 地址 + 大小，列表显示附件数量并可下载；字段配置里可设单个文件上限（默认 8MB）与最多几个（默认不限）。',
    example: '合同扫描件.pdf'
  },
  {
    value: 'color',
    label: '颜色',
    icon: 'Brush',
    group: '基础',
    usage: '色板色值、品牌主色',
    detail: '存 #RRGGBB，表单是取色器，列表显示色块与色值，适合色板/样品管理场景。',
    example: '#3B6CF6'
  },
  {
    value: 'rating',
    label: '评分',
    icon: 'Star',
    group: '数值',
    usage: '客户评级、满意度（1-5 星）',
    detail: '存 0-5 的整数，表单是星级控件，列表只读展示星星，可按分数筛选。',
    example: '★★★★☆'
  },
  {
    value: 'email',
    label: '邮箱',
    icon: 'Message',
    group: '基础',
    usage: '联系邮箱、通知地址',
    detail: '提交时校验邮箱格式，列表可点击直接唤起邮件客户端。',
    example: 'wang@jc-auto.cn'
  },
  {
    value: 'url',
    label: '链接',
    icon: 'Link',
    group: '基础',
    usage: '官网、文档地址、外部系统入口',
    detail: '校验 URL 格式，列表中是可点击的超链接，新窗口打开。',
    example: 'https://example.com'
  },
  {
    value: 'phone',
    label: '手机号',
    icon: 'Iphone',
    group: '基础',
    usage: '联系人电话',
    detail: '校验数字与 +-() 空格，长度 5-20 位，避免录入乱码；可配合联动规则做必填。',
    example: '13805741234'
  },
  {
    value: 'richtext',
    label: '富文本',
    icon: 'Reading',
    group: '基础',
    usage: '需要排版的长内容：公告、方案、处理说明',
    detail: '存 HTML 片段，表单里用多行编辑器；列表里自动去掉标签显示纯文本摘要，适合写带换行和加粗的内容。',
    example: '<p>处理结果：<b>已通过</b></p>'
  },
  {
    value: 'progress',
    label: '进度',
    icon: 'TrendCharts',
    group: '数值',
    usage: '完成度、任务进度、生产达成率',
    detail: '存 0-100 的整数，表单用滑块，列表显示进度条，超出范围会被拒绝保存。',
    example: '65%'
  },
  {
    value: 'duration',
    label: '时长',
    icon: 'Timer',
    group: '数值',
    usage: '工时、通话时长、处理耗时',
    detail: '统一存「秒」，输入时按秒填，列表自动显示成 1h30m / 45s，便于统计与排序。',
    example: '5400 → 1h30m'
  },
  {
    value: 'user',
    label: '成员',
    icon: 'UserFilled',
    group: '关系',
    usage: '负责人、处理人、跟进人（单个）',
    detail: '下拉选择系统里的启用账号，存用户名；列表显示姓名。与「创建人」不同，这个是手工指定的。',
    example: '负责人：赵敏'
  },
  {
    value: 'users',
    label: '成员（多选）',
    icon: 'Avatar',
    group: '关系',
    usage: '协作人、参与人、抄送人',
    detail: '可多选账号，存用户名数组，列表用标签展示。',
    example: '协作：赵敏、孙楠'
  },
  {
    value: 'location',
    label: '地理位置',
    icon: 'Location',
    group: '关系',
    usage: '安装地址、仓库位置、客户所在地',
    detail: '存文本地址，也可以按「经度,纬度」格式填写；列表直接显示，便于复制到地图。',
    example: '宁波市鄞州区… 或 121.55,29.87'
  },
  {
    value: 'auto_number',
    label: '自动编号',
    icon: 'Ticket',
    group: '系统自动',
    usage: '合同号、工单号、批次号等业务单号',
    detail: '新增时自动生成「前缀-日期-序号」，例如 HT-20261128-0001；前缀可配，同一天内递增，不可手填。',
    example: 'HT-20261128-0007'
  },
  {
    value: 'lookup',
    label: '自动取值',
    icon: 'MagicStick',
    group: '关系',
    usage: '创建时按条件从关联表取一个字段值',
    detail: '例如选了「客户」后，自动把客户的「等级」带过来；平台按你配置的匹配条件去找那条记录，取指定字段。自动更新，不用手填。',
    example: '选客户 宁波精成 → 自动带出等级「A 类重点」'
  },
  {
    value: 'created_at',
    label: '创建时间',
    icon: 'Clock',
    group: '系统自动',
    usage: '记录创建的时刻',
    detail: '平台在新增时自动写入，只读不可编辑；列表可排序，适合做“按创建时间倒序”。',
    example: '2026-11-28 00:41:00',
    auto: true
  },
  {
    value: 'updated_at',
    label: '更新时间',
    icon: 'Refresh',
    group: '系统自动',
    usage: '最后一次修改的时刻',
    detail: '每次保存自动刷新，只读；可用于判断“多久没更新”。',
    example: '2026-11-28 01:05:12',
    auto: true
  },
  {
    value: 'created_by',
    label: '创建人',
    icon: 'User',
    group: '系统自动',
    usage: '谁创建的这条记录',
    detail: '记录当前登录用户的姓名，只读；用于责任追溯。',
    example: '系统管理员',
    auto: true
  },
  {
    value: 'updated_by',
    label: '更新人',
    icon: 'EditPen',
    group: '系统自动',
    usage: '最后一个修改的人',
    detail: '每次保存更新为当前操作人，只读；配合更新时间看改动轨迹。',
    example: '业务编辑',
    auto: true
  },
  {
    value: 'json',
    label: 'JSON',
    icon: 'DataLine',
    group: '高级',
    usage: '结构化扩展数据、第三方回调原文',
    detail: '存 JSON 字符串，表单是文本域，适合给开发预留自由结构，不建议业务人员直接编辑。',
    example: '{"source":"api"}'
  }
]

export const TYPE_LABEL = TYPES.reduce((m, t) => ({ ...m, [t.value]: t.label }), {})
export const TYPE_MAP = TYPES.reduce((m, t) => ({ ...m, [t.value]: t }), {})
export const TYPE_GROUPS = TYPES.reduce((acc, t) => {
  const g = acc.find((x) => x.name === t.group)
  if (g) g.items.push(t)
  else acc.push({ name: t.group, items: [t] })
  return acc
}, [])

export const optionLabel = (field, value) =>
  field?.options?.find((o) => String(o.value) === String(value))?.label ?? value

export const optionColor = (field, value) =>
  field?.options?.find((o) => String(o.value) === String(value))?.color || ''
