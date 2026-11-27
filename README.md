# LowCode Studio

一个元数据驱动的低代码平台原型：**自定义数据源（建模）→ 自定义字段 → 自定义页面区块 → 自定义操作**，全部通过配置完成，不需要为每个业务写一套增删改查。

思路对标 NocoBase 的「数据模型 + 区块 + 操作」三层结构，后端零原生依赖（Node 内置 SQLite），前端 Vue 3 + Element Plus。

---

## 快速开始

```bash
npm install          # 首次
npm run dev          # 后端 :3001 + 前端 :5173（自动代理 /api）
```

生产模式（单端口，前端打包后由 Express 托管）：

```bash
npm run build
npm start            # http://localhost:3001
```

首次启动会自动初始化演示数据（客户档案 / 销售合同 / 2 个页面 / 9 条记录）。删掉 `data/` 目录重启即可恢复初始状态。

---

## 功能一览

| 模块 | 能力 |
| --- | --- |
| 数据建模 | 可视化建表、15 种字段类型、必填/唯一/默认值、选项配色、字段排序、关联其他表 |
| 物理结构同步 | 新增字段自动 `ALTER TABLE ADD COLUMN`，改名 `RENAME COLUMN`，删除字段 `DROP COLUMN`，唯一字段自动建索引 |
| 页面设计 | 页面 → 区块（表格 / 表单 / 说明），区块排序、绑定数据表、配置显示列、每页条数、默认排序、搜索/多选/序号开关 |
| 操作配置 | 8 种动作：新建、编辑、删除、批量删除、导出 CSV、刷新、**服务端脚本**、**外部接口**，可选工具栏或行内，二次确认、图标、样式 |
| 联动规则 | 字段级 `visibleWhen` / `disabledWhen` / `requiredWhen` / `computed` 表达式，表单实时生效 |
| 运行时不写代码 | 列表、分页、远程排序、关键字搜索、表单校验、关联下拉、金额/百分比/选项标签格式化全部由元数据驱动 |
| 自动保存 | 设计器所有改动 450ms 防抖写回元数据，刷新后保持 |

演示里可以直接体验：客户列表「升为 A 类」是配置出来的脚本操作，「A 类客户必须填联系电话」是配置出来的必填规则。

---

## 架构

```
元数据（SQLite 系统表）                 物理数据
┌──────────────────────┐          ┌─────────────────────┐
│ sys_collection 集合   │──建表───▶│ t_customer          │
│ sys_field      字段   │──加列───▶│  id/created_at/...  │
│ sys_page       页面   │          │  name/level/amount  │
│ sys_block      区块   │          └─────────────────────┘
└──────────┬───────────┘
           │ GET /api/pages/:id
           ▼
  前端渲染器 BlockRenderer
           │ table → SchemaTable（列表 + 弹窗表单）
           │ form  → SchemaForm（单条录入）
           └ markdown → 说明区块
```

关键点：**业务表结构由元数据推导，界面由区块配置推导，两者都不落地成代码。**

### 目录

```
server/
  db.js        元数据表、字段类型映射、动态 DDL、值序列化与校验
  data.js      通用查询构造器（过滤/搜索/排序/分页）、CRUD、导出、操作执行器
  seed.js      演示数据
  index.js     REST API + 静态托管
src/
  views/       Dashboard / Modeling / DesignerList / Designer / Runtime
  components/  SchemaForm（动态表单 + 规则）/ SchemaTable（列表 + CRUD）/ BlockRenderer / FieldDialog / ActionEditor
  utils/       表达式求值、类型与格式化
scripts/       e2e.mjs（运行时回归）、designer-e2e.mjs（设计器回归）
```

---

## 元数据模型

**字段类型 → 存储类型**

| 类型 | SQLite | 说明 |
| --- | --- | --- |
| string / text / email / url / select / date / datetime | TEXT | date 存 `YYYY-MM-DD` |
| number / money / percent | REAL | 前端按类型格式化 |
| integer / boolean | INTEGER | boolean 存 0/1，读写自动转换 |
| multiselect / json / relation(多条) | TEXT | JSON 字符串，读写自动 parse |
| relation(单条) | TEXT | 存目标记录 id |

**区块配置（`sys_block.config`）示例**

```json
{
  "columns": ["name", "level", "amount", "active"],
  "pageSize": 10,
  "orderBy": "id",
  "orderDir": "desc",
  "searchable": true,
  "selection": true,
  "showIndex": false,
  "formFields": [],
  "filter": {},
  "actions": [
    { "key": "create", "title": "新建", "type": "create", "scope": "toolbar", "icon": "Plus", "style": "primary" },
    { "key": "mark_vip", "title": "升为 A 类", "type": "script", "scope": "toolbar",
      "config": { "code": "for (const id of ids) { db.run(\"UPDATE t_customer SET level='A' WHERE id=?\", [id]) } message('已完成')" } }
  ]
}
```

`columns` / `formFields` 为空数组时表示使用该表全部字段。

**联动规则（`sys_field.rules`）**

```json
{ "visibleWhen": "level === 'A'", "requiredWhen": "level === 'A'", "computed": "amount * 0.13" }
```

表达式在表单数据作用域内求值，可直接引用同表其他字段。

---

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/meta` | 集合 + 页面清单（带记录数/字段数） |
| GET/POST/PUT/DELETE | `/api/collections[/:name]` | 集合 CRUD（建表/删表） |
| GET/POST/PUT/DELETE | `/api/collections/:name/fields[/:field]` | 字段 CRUD（同步物理列） |
| PUT | `/api/collections/:name/fields-order` | 字段排序 |
| GET/POST/PUT/DELETE | `/api/pages[/:id]` | 页面 CRUD（GET 带区块） |
| POST | `/api/pages/:id/blocks` | 新增区块 |
| PUT/DELETE | `/api/blocks/:id` | 区块配置 |
| GET | `/api/data/:name` | 列表：`page` `pageSize` `sort` `order` `q` `filter` |
| POST/PUT/DELETE | `/api/data/:name[/:id]` | 记录 CRUD（服务端校验必填/唯一/选项） |
| GET | `/api/data/:name/options` | 关联下拉选项 |
| GET | `/api/data/:name/export` | 导出 CSV（带 BOM，Excel 直开） |
| POST | `/api/data/:name/action` | 执行自定义操作（脚本 / 外部请求） |

`filter` 支持 `{ "level": { "op": "eq", "value": "A" } }`，op 可选：`eq ne like notlike in notin gt gte lt lte between isnull notnull`。

**脚本操作上下文**：`ids`、`recordId`、`payload`、`message()`、`db.query/run/insert/update/remove`、`db.table`，支持 `await`，5 秒超时。

---

## 扩展方向

1. **外部数据源**：在 `sys_collection` 增加 `source`（`local` / `mysql` / `rest`）与连接配置，把 `data.js` 的查询执行层抽成 driver 接口即可，界面层无需改动。
2. **权限**：给 `sys_page` / `sys_block` / `sys_action` 加角色可见性，前端按角色过滤区块与按钮，后端在 `/api/data` 校验。
3. **工作流**：`sys_action.type = 'workflow'`，把操作执行器接到审批引擎（脚本已是最灵活的兜底）。
4. **区块类型**：新增图表/看板只需在 `BlockRenderer` 增加一个分支 + 设计器里一个配置面板。

## 已知限制

- 内置数据源为单机 SQLite，未做多实例与并发写优化；**没有登录鉴权**，仅适合本地/内网使用。
- 脚本操作在服务端 `node:vm` 中执行，`vm` 不是安全沙箱，不要开放给不可信用户。
- 字段类型变更（如 string → number）只改元数据，不做历史数据迁移。
- 删除字段/数据表会真实删列删表，界面有二次确认但没有回收站。

## 回归测试

```bash
npm run build && npm start        # 另开一个终端
node scripts/e2e.mjs              # 运行时 16 项：CRUD/搜索/校验/联动/脚本/导出
node scripts/designer-e2e.mjs     # 设计器 10 项：增删区块/改列/配操作/持久化
```

（脚本用无头 Edge + CDP 驱动真实点击，跑完会自行清理测试数据。）
