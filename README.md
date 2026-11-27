# LowCode Studio

元数据驱动的低代码平台：**自定义数据源 → 自定义字段 → 自定义页面 → 自定义操作 → 自动化流程**，全部通过配置完成，不需要为每个业务写一套增删改查。

对标 NocoBase 的「数据模型 + 区块 + 操作」三层结构。后端 Node + 内置 SQLite（零原生依赖），前端 Vue 3 + Element Plus。

当前版本 **v0.2.3**，更新内容见 [CHANGELOG.md](./CHANGELOG.md)。

---

## 快速开始

```bash
npm install
npm run dev        # 后端 :3001 + 前端 :5173
```

生产模式：

```bash
npm run build
npm start          # http://localhost:3001
```

首次启动自动初始化演示数据（客户档案 / 销售合同 / 2 个页面 / 1 条自动化流程 / 1 个导出模板）。删除 `data/` 目录重启即可恢复初始状态。

### 默认账号

| 角色 | 账号 | 密码 | 能做什么 |
| --- | --- | --- | --- |
| 管理员 | `admin` | `admin123` | 全部：建模、设计、数据、用户、备份、数据源、更新 |
| 编辑者 | `manager` | `manager123` | 建模、设计页面、增删改数据、导出、分享、自动化；看不到用户与系统设置 |
| 查看者 | `viewer` | `viewer123` | 只读：浏览页面、查询与分页，所有写按钮隐藏且接口拒绝 |
| 销售专员（自定义示例） | `sales01` | `sales123` | 只能看到「合同管理」页，可导出与查询，不能改数据 |

登录后建议先到「系统设置」改密码、换 Logo 与主题。

---

## 功能

| 模块 | 能力 |
| --- | --- |
| 数据建模 | 可视化建表；**20 种字段类型**；必填/唯一/默认值/选项配色/排序/关联；字段类型说明面板 |
| 物理结构同步 | 加字段自动 `ADD COLUMN`、改名 `RENAME COLUMN`、删除 `DROP COLUMN`，唯一字段自动建索引 |
| 页面设计 | 页面 → 区块（表格 / 表单 / 说明）；绑定数据表、配置列、每页条数、默认排序、搜索/多选/序号 |
| 操作配置 | 8 种动作：新建、编辑、删除、批量删除、导出、刷新、**服务端脚本**、**外部接口**；工具栏或行内、二次确认、图标、样式 |
| 联动规则 | **可视化条件-动作构建器**（不用写表达式）+ 日期条件支持**动态时间** + 表达式高级模式 |
| 自定义角色 | 角色可配置建模设计/写数据/导出能力、可访问菜单，以及页面→区块→操作三级授权 |
| 文件字段 | 图片单图预览、附件多文件上传下载，单文件 8MB，存 `data/uploads` |
| 权限 | 三级角色 + Token 鉴权；接口级 + 界面级双重控制 |
| 分享 | 生成带有效期的只读链接（可选具体到期时间），只能查询；删除/停用后已打开页面 10 秒内提示失效 |
| 自动化 | 创建/更新/删除触发或定时执行；条件过滤；更新字段/脚本/接口/通知；执行日志 |
| 备份 | 整站 JSON 导出与导入（含元数据、数据、用户、设置、模板、流程） |
| 导出模板 | 自定义列与顺序、表头名、标题/副标题/页脚、文件名 |
| 多数据源 | 业务数据可放 SQLite / MySQL / Oracle；可测试连接；元数据固定本地 SQLite |
| 主题 | 跟随系统 / 浅色 / 深色；品牌主色、系统名称、登录副标题、Logo |
| 版本 | 版本号、Git 提交、检查 GitHub 更新、一键 pull + install、内置更新日志 |

---

## 字段类型

| 类型 | 说明 | 类型 | 说明 |
| --- | --- | --- | --- |
| 单行文本 | 名称、编号 | 单选 | 状态、等级（带颜色标签） |
| 多行文本 | 备注、描述 | 多选 | 标签、工艺 |
| 数字 | 任意小数 | 关联记录 | 指向另一张表的记录 |
| 整数 | 件数、人数 | 图片 | 单图，缩略图可放大 |
| 金额 | 带 ¥ 与千分位 | 附件 | 多文件，可下载 |
| 百分比 | 存 85 显示 85% | 颜色 | 色值，取色器 + 色块 |
| 开关 | 是/否 | 评分 | 1-5 星 |
| 日期 / 日期时间 | 文本存 YYYY-MM-DD | 邮箱 / 链接 / 手机号 | 带格式校验 |
| JSON | 给开发预留的结构 | | |

建模页右上角「字段类型说明」有每种类型的适用场景、存储方式与示例；添加字段时也会实时显示。

---

## 联动规则

给字段配规则，运行时实时生效。界面里是这样操作的：

> 当「客户等级」**等于**「A 类重点」时 → **设为必填**

支持 11 个条件操作符（等于/不等于/大于/小于/包含/为空/不为空/为真/为假…）、多条件「全部满足 / 任一满足」、7 种动作（显示、隐藏、必填、选填、禁用、启用、自动赋值给某字段）。

**日期字段可以选「动态时间」**，分四组：

- 常用：今天、昨天、明天、此刻（含时分秒）
- 周期：本周一 / 本周日 / 本月 1 号 / 本月最后一天 / 本季度首末日 / 上季度首末日 / 今年 1 月 1 日 / 今年 12 月 31 日
- 相对天数：1 / 7 / 30 / 90 天前后
- 工作日：最近工作日（周末回退上周五）、上/下一个工作日、3 个工作日前后（按周一至周五算，不含法定节假日）

存成 `{{today-7d}}`、`{{quarter_start}}`、`{{next_workday}}` 这样的表达式，每次求值按当天解析，规则长期有效。前后端共用 `shared/dateExpr.js` 一份实现。

存储结构：

```json
{
  "list": [
    {
      "when": { "logic": "and", "conditions": [{ "field": "level", "op": "eq", "value": "A" }] },
      "action": "require"
    }
  ]
}
```

程序员仍可用「高级：表达式模式」：`visibleWhen` / `requiredWhen` / `disabledWhen` / `computed`，例如 `amount > 100000 && level === 'A'`。

---

## 脚本操作与返回值

脚本在服务端 `node:vm` 中执行，上下文有 `ids`、`recordId`、`payload`、`message()`、`db.query/one/run/insert/update/remove`，**请使用 `await`**，超时 8 秒。

```js
if (!ids.length) throw new Error('请先选择记录')
for (const id of ids) {
  await db.run("UPDATE t_customer SET level = 'A' WHERE id = ?", [id])
}
message('已将 ' + ids.length + ' 个客户升为 A 类')
return { affected: ids.length }
```

**返回值怎么显示**：`message()` 的内容以顶部提示条展示；`return` 的值默认不打扰用户，只有勾选操作配置里的「弹窗显示返回值」才会弹窗（v0.1 是强制弹，v0.2 已改为可选）。所以上面这段只会看到「已将 1 个客户升为 A 类」，不会再弹出 `{"affected":1}`。

---

## 自动化流程

「自动化流程」页面可配置：

- **触发**：记录创建后 / 更新后 / 删除后 / 每 N 分钟
- **条件**：字段 + 操作符 + 值，可多条（满足全部/任一）；日期字段同样支持「动态时间」
- **动作**（都是选择式，不用记格式）：
  - **更新字段**：先选字段，再按字段类型给编辑器（下拉/开关/日期/数字），也可以「取触发记录的字段」
  - **执行脚本**：内置「插入示例」
  - **调用外部接口**：填 URL 即可，系统把触发记录以 JSON POST 过去
  - **发出通知**：写进流程执行日志，支持 `{{字段名}}`

演示流程：合同创建且金额 ≥ 500000 → 把关联客户升级为 A 类。新建一条 80 万合同即可在「日志」里看到执行结果。

---

## 分享

在页面设计器、运行时页或页面列表点「分享」生成链接 `/s/<token>`，有效期可选 1 小时 / 1 天 / 7 天 / 30 天 / 永久，或**自定义具体到期时间**。

集中管理在 `系统设置 → 分享链接`：改有效期、停用/启用、复制、删除。**删除或停用后，已经打开的分享页每 10 秒自检一次，会自动显示「链接已失效」。**

分享页**只渲染表格区块**（表单区块被剔除），且区块配置里 `actions` 被清空、勾选列被关闭；数据接口独立为 `/api/share/:token/data/:name`，只允许查询该页面绑定过的数据表。过期或禁用后立即 404。

---

## 权限设计

内置三种角色，也可以在「用户与权限 → 角色与页面权限」里**新建自定义角色**：

```
角色        建模  页面设计  数据读写  数据只读  用户管理  备份/数据源/更新
管理员      ✓     ✓         ✓        ✓         ✓        ✓
编辑者      ✓     ✓         ✓        ✓         ✗        ✗
查看者      ✗     ✗         ✗        ✓         ✗        ✗
```

自定义角色可以配三层：

1. **基础能力**：建模与设计、数据写入、导出（三个开关）
2. **可访问菜单**：工作台 / 数据建模 / 页面设计 / 自动化流程
3. **页面 → 区块 → 操作**：选择允许访问的页面，再勾选页面里可见的区块与可用操作（新建/编辑/删除/导出/脚本…）

**权限在接口层真正生效，而不只是藏按钮**：

- 页面列表、页面详情、区块与按钮按角色过滤，无权限页面直接 403；
- 受限角色只能读取自己页面里用到的数据表，关联下拉单独放行且只返回 `id + label`；
- 写操作要求前端带上 `X-LC-Context: {pageId, blockId, action}`，服务端逐项校验：页面可访问 → 区块属于该页 → 区块已授权 → 该操作已授权 → 数据表与区块匹配；
- 自定义角色不带上下文一律拒绝，只有完全授权角色（`pages: '*'`）可以直接调接口，方便系统集成；
- 管理员账号有保护：不能停用自己、不能停用或降级最后一个管理员，启动时若发现没有启用的管理员会自动恢复。

- 登录返回 HMAC 签名 Token（默认 7 天），前端存 localStorage，请求带 `Authorization: Bearer`。
- 后端 `/api` 全局鉴权，写接口统一 `requireWrite`，管理接口 `requireAdmin`。
- 前端按角色隐藏菜单与按钮，只是体验层，真正的拦截在后端。

---

## 多数据源

- 元数据（表/字段/页面/区块/用户…）固定存 `data/lowcode.db`（SQLite）。
- 业务表按集合上配置的 `datasource` 决定落在哪个库，支持 SQLite / MySQL / Oracle。
- 「系统设置 → 数据源」可新增、编辑、测试连接；新建数据表时选择目标数据源。
- **MySQL / Oracle 需要先装驱动**：`npm i mysql2` / `npm i oracledb`。本机没有对应数据库实例，这两条驱动路径**尚未联调**，SQLite 路径已完整验证。

---

## 备份与导入

- 导出：`系统设置 → 备份与恢复 → 下载备份文件`，得到一个 JSON（元数据 + 全部记录 + 用户 + 设置 + 模板 + 流程）。
- 导入：选择 JSON → 确认覆盖 → 重建表结构与数据。**导入会先清空现有业务表与页面配置**，建议先导出当前备份。
- 导入保留页面 ID，分享链接不会失效。

---

## 主题与品牌

「系统设置 → 外观与品牌」：

- 主题：跟随系统（监听 `prefers-color-scheme`）/ 浅色 / 深色
- 品牌主色：影响按钮、选中态、链接与图表色
- 系统名称、Logo（上传图片，登录页与左侧导航同步生效，不上传则用字母标识）
- **登录页左侧**：主标题（支持回车换行）、一句话描述、要点列表（最多 6 条）、背景图（不上传用内置深色渐变）
- **登录页演示账号**：开关控制是否显示，逐条维护「标签 / 用户名 / 密码」，可从账号列表快速添加；密码留空则只显示用户名。⚠️ 会把密码明文展示在登录页，仅建议演示环境开启

---

## 版本与更新

- 版本号在 `package.json`，更新内容在 `CHANGELOG.md`。
- 系统设置「版本与更新」可查看版本、Node、数据库路径、Git 提交与远程仓库。
- 「检查更新」读取 `https://api.github.com/repos/MIAOPANGCI/LowCode-Studio/commits`，对比本地提交。
- 「立即更新」执行 `git pull --ff-only` + `npm install`，需要目录是 Git 仓库且已配置 `origin`（本仓库已初始化并关联到该地址）。

---

## 架构

```
元数据（SQLite）                        业务数据（可切数据源）
┌──────────────────────┐         ┌─────────────────────────┐
│ sys_collection       │─建表───▶│ t_customer              │
│ sys_field            │─加列───▶│  id / created_at / ...  │
│ sys_page / sys_block │         │  name / level / logo    │
│ sys_user / sys_share │         └─────────────────────────┘
│ sys_flow / sys_setting│
│ sys_export_template  │
└──────────┬───────────┘
           │ /api/pages/:id
           ▼
    BlockRenderer → SchemaTable（列表+弹窗表单）/ SchemaForm / 说明区块
```

### 目录

```
server/
  drivers.js   数据源驱动（SQLite/MySQL/Oracle），方言 DDL 与分页
  db.js        元数据表、字段类型、动态 DDL、值序列化、校验
  data.js      查询构造、CRUD、导出、操作执行、记录事件钩子
  auth.js      密码哈希、Token、角色与中间件
  backup.js    整站导出/导入
  flows.js     自动化流程 CRUD、条件求值、动作执行、定时调度
  seed.js      演示数据
  index.js     REST API + 静态托管
src/
  views/       Login / Dashboard / Modeling / DesignerList / Designer / Runtime
               Flows / Users / Settings / ShareView
  components/  SchemaForm / SchemaTable / BlockRenderer / FieldDialog
               RuleBuilder / FileUploader / ActionEditor / ShareDialog / ExpiryPicker
  utils/       fieldTypes（含使用说明）/ rules（规则求值与文案）/ dateExpr（转发 shared）/ format
shared/        dateExpr.js（前后端共用的动态时间实现）
scripts/
  e2e.mjs          运行时回归（16 项）
  designer-e2e.mjs 设计器回归（10 项）
  e2e-v2.mjs       v0.2 全功能回归（23 项：权限/上传/备份/分享/自动化/规则/主题）
  e2e-v3.mjs       v0.2.1 交互回归（10 项：规则不卡死/深色设计器/分享失效/更新按钮/预设）
  e2e-v4.mjs       动态时间回归（5 项：规则与自动化里的日期条件）
  e2e-v5.mjs       权限与账号安全回归（6 项：页面隔离/未授权按钮/带上下文写操作/自停用/角色保护）
  e2e-v6.mjs       登录页定制回归（10 项：Logo/主标题/要点/演示账号/背景图/关闭显示）
```

---

## 主要 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | 登录，返回 token |
| GET | `/api/meta` | 集合 + 页面 + 角色 + 数据源 |
| GET/POST/PUT/DELETE | `/api/collections[/:name]` | 集合 CRUD（建表/删表） |
| GET/POST/PUT/DELETE | `/api/collections/:name/fields[/:field]` | 字段 CRUD（同步物理列） |
| GET/POST/PUT/DELETE | `/api/pages[/:id]` · `/api/blocks/:id` | 页面与区块 |
| GET | `/api/data/:name` | 列表：`page` `pageSize` `sort` `order` `q` `filter` |
| POST/PUT/DELETE | `/api/data/:name[/:id]` | 记录 CRUD（服务端校验必填/唯一/格式） |
| POST | `/api/data/:name/action` | 执行自定义操作（脚本 / 外部请求） |
| GET | `/api/data/:name/export?templateId=` | 按模板导出 CSV |
| POST | `/api/upload` | base64 上传，返回 `/uploads/...` |
| GET/POST/PUT/DELETE | `/api/templates` · `/api/shares` | 导出模板 / 分享（PUT 可改有效期、启停） |
| GET/POST/PUT/DELETE | `/api/flows` · `/api/flows/:id/run` · `/api/flows/logs` | 自动化 |
| GET/POST/PUT/DELETE | `/api/users` | 用户（管理员） |
| GET/POST/PUT/DELETE | `/api/roles[/:key]` | 角色与权限（管理员） |
| GET | `/api/permissions/catalog` | 权限矩阵目录：页面→区块→操作 |
| GET/PUT | `/api/settings` | 主题与品牌（PUT 需管理员） |
| GET/POST | `/api/backup/export` · `/api/backup/import` | 备份（管理员） |
| GET/POST | `/api/system/info` · `/check-update` · `/update` | 版本与更新（管理员） |
| GET | `/api/share/:token` · `/data/:name` | 匿名只读分享 |

`filter` 示例：`{"level":{"op":"eq","value":"A"},"amount":{"op":"gte","value":500000}}`，op 可选 `eq ne like notlike in notin gt gte lt lte between isnull notnull`。

---

## 已知限制

- **没有多租户**，单实例单组织使用；SQLite 单机写入，高并发场景建议切 MySQL。
- 脚本与自动化脚本运行在 `node:vm`，`vm` 不是安全沙箱，只适合可信用户（管理员/编辑者）。
- MySQL / Oracle 驱动路径未在真实实例上联调，接入前请先「测试连接」并小范围验证。
- 字段类型变更（如文本 → 数字）只改元数据，不做历史数据迁移；删字段/删表是真删，没有回收站。
- 分享页只支持查询，不支持按字段脱敏；对外分享前请用导出模板裁剪敏感列。
- 操作级权限依赖前端携带 `X-LC-Context`；自己写脚本直连接口且角色是受限角色时，需要手动带这个请求头，否则会被拒。
- 「工作日」只按周一到周五计算，不含法定节假日调休；需要精确排班可扩展 `shared/dateExpr.js`。
