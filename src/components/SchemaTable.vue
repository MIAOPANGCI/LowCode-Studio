<template>
  <div class="schema-table">
    <div class="card-head" style="border-bottom: 1px solid var(--line)">
      <div class="card-title">
        <el-icon v-if="blockTitle" style="color: var(--text-3)"><Tickets /></el-icon>
        {{ blockTitle || collectionTitle }}
        <span class="card-sub">共 {{ total }} 条</span>
      </div>
      <div class="row" style="gap: 8px; flex-wrap: wrap; justify-content: flex-end">
        <el-input
          v-if="cfg.searchable !== false"
          v-model="q"
          placeholder="搜索关键字"
          clearable
          style="width: 190px"
          @keyup.enter="() => { page = 1; load() }"
          @change="() => { page = 1; load() }"
          @clear="() => { page = 1; load() }"
        >
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <el-button
          v-for="a in toolbarActions"
          :key="a.key"
          :type="btnType(a)"
          :plain="!a.color && a.style && a.style !== 'primary'"
          :style="btnStyle(a)"
          @click="handleAction(a)"
        >
          <el-icon v-if="a.icon" style="margin-right: 4px"><component :is="a.icon" /></el-icon>
          {{ a.title }}
        </el-button>
      </div>
    </div>

    <div v-if="!fields.length" class="empty-collection">
      <el-empty description="该数据表还没有字段，请先到「数据建模」添加字段" :image-size="80" />
    </div>

    <template v-else>
      <el-table
        :data="rows"
        v-loading="loading"
        row-key="id"
        :height="height || undefined"
        style="width: 100%"
        @selection-change="(v) => (selection = v)"
        @sort-change="onSortChange"
      >
        <el-table-column v-if="cfg.selection && !readOnly" type="selection" width="44" />
        <el-table-column v-if="cfg.showIndex" type="index" label="#" width="52" align="center" />

        <el-table-column
          v-for="(f, fi) in columns"
          :key="f.name"
          :prop="f.name"
          :label="f.title"
          :width="fi === columns.length - 1 ? undefined : widthOf(f)"
          :min-width="fi === columns.length - 1 ? widthOf(f) : undefined"
          :align="isNumeric(f) ? 'right' : 'left'"
          :sortable="sortable(f)"
        >
          <template #default="{ row }">
            <div v-if="f.type === 'image'" class="row" style="gap: 4px; flex-wrap: wrap">
              <el-image
                v-for="(u, i) in imagesOf(row[f.name]).slice(0, 3)"
                :key="u + i"
                :src="u"
                :preview-src-list="imagesOf(row[f.name])"
                :initial-index="i"
                preview-teleported
                fit="cover"
                style="width: 34px; height: 34px; border-radius: 6px; border: 1px solid var(--line)"
              />
              <span v-if="imagesOf(row[f.name]).length > 3" class="tiny muted">
                +{{ imagesOf(row[f.name]).length - 3 }}
              </span>
              <span v-if="!imagesOf(row[f.name]).length" class="muted">—</span>
            </div>
            <el-tooltip v-else-if="f.type === 'file'" :disabled="!(row[f.name] || []).length" placement="top">
              <template #content>
                <div v-for="(x, i) in row[f.name] || []" :key="i" style="font-size: 12px">{{ x.name }}</div>
              </template>
              <el-tag v-if="(row[f.name] || []).length" size="small" effect="plain">
                <el-icon style="vertical-align: -2px"><Paperclip /></el-icon>
                {{ row[f.name].length }}
              </el-tag>
              <span v-else class="muted">—</span>
            </el-tooltip>
            <span v-else-if="f.type === 'color' && row[f.name]" class="row" style="gap: 6px">
              <span class="swatch" :style="{ background: row[f.name] }" />
              <span class="tiny mono">{{ row[f.name] }}</span>
            </span>
            <el-rate
              v-else-if="f.type === 'rating'"
              :model-value="Number(row[f.name]) || 0"
              :max="Number(f.config?.max) || 5"
              disabled
              size="small"
            />
            <div v-else-if="f.type === 'progress'" style="width: 100%; max-width: 150px">
              <el-progress
                :percentage="Number(row[f.name]) || 0"
                :stroke-width="8"
                :status="Number(row[f.name]) >= 100 ? 'success' : undefined"
              />
            </div>
            <span v-else-if="f.type === 'richtext'" class="rich-cell" :title="stripHtml(row[f.name])">
              {{ stripHtml(row[f.name]) || '—' }}
            </span>
            <span v-else-if="f.type === 'duration'" class="mono tiny">{{ durationText(row[f.name]) }}</span>
            <span v-else-if="f.type === 'user' && row[f.name]">
              <el-tag size="small" effect="plain">{{ userLabel(row[f.name]) }}</el-tag>
            </span>
            <span v-else-if="f.type === 'users'" class="row" style="gap: 4px; flex-wrap: wrap">
              <el-tag v-for="u in row[f.name] || []" :key="u" size="small" effect="plain">{{ userLabel(u) }}</el-tag>
              <span v-if="!(row[f.name] || []).length" class="muted">—</span>
            </span>
            <span v-else-if="f.type === 'auto_number'" class="mono tiny">{{ row[f.name] || '—' }}</span>
            <span v-else-if="f.type === 'location'" class="tiny">{{ row[f.name] || '—' }}</span>
            <el-tag
              v-else-if="f.type === 'select' || f.type === 'multiselect'"
              size="small"
              effect="light"
              :style="tagStyle(optionColor(f, Array.isArray(row[f.name]) ? row[f.name][0] : row[f.name]))"
            >
              {{ display(f, row[f.name]) }}
            </el-tag>
            <el-tag v-else-if="f.type === 'boolean'" size="small" :type="row[f.name] ? 'success' : 'info'" effect="light">
              {{ row[f.name] ? '是' : '否' }}
            </el-tag>
            <a v-else-if="f.type === 'url' && row[f.name]" :href="row[f.name]" target="_blank">{{ row[f.name] }}</a>
            <span v-else-if="f.type === 'email' && row[f.name]">
              <a :href="`mailto:${row[f.name]}`">{{ row[f.name] }}</a>
            </span>
            <span v-else :class="{ muted: isEmpty(row[f.name]) }">{{ display(f, row[f.name]) }}</span>
          </template>
        </el-table-column>

        <el-table-column
          v-if="rowActions.length"
          label="操作"
          :width="Math.max(104, rowActions.length * 64)"
          fixed="right"
          align="right"
        >
          <template #default="{ row }">
            <el-button
              v-for="a in rowActions"
              :key="a.key"
              link
              :type="btnType(a)"
              size="small"
              :style="btnStyle(a)"
              @click="handleAction(a, row)"
            >
              {{ a.title }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>

      <div class="row" style="justify-content: flex-end; padding: 10px 16px">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[10, 20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          background
          size="small"
          @current-change="load"
          @size-change="() => { page = 1; load() }"
        />
      </div>
    </template>

    <el-dialog
      v-model="dlgVisible"
      :title="dlgMode === 'create' ? `新建${collectionTitle}` : `编辑${collectionTitle}`"
      width="700px"
      destroy-on-close
      @closed="formRef = null"
    >
      <SchemaForm
        v-if="dlgVisible"
        ref="formRef"
        :fields="formFields"
        v-model="formModel"
        :cols="Number(props.config?.formLayout?.columns) || 2"
        :layout="props.config?.formLayout || null"
      />
      <template #footer>
        <el-button @click="dlgVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ dlgMode === 'create' ? '创建' : '保存' }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="exportDlg" title="导出 / 打印" width="640px">
      <div class="tiny" style="margin-bottom: 10px; color: var(--text-3)">
        <template v-if="shareToken">分享页只能查看与导出全部数据。</template>
        <template v-else-if="selection.length">
          已勾选 <b style="color: var(--primary)">{{ selection.length }}</b> 条，本次只处理这些记录；
          取消勾选就是按当前筛选导出全部 {{ total }} 条。
        </template>
        <template v-else>没有勾选记录，按当前筛选处理全部 {{ total }} 条。勾选后可只导出/打印选中项。</template>
      </div>

      <div class="row" style="gap: 8px; margin-bottom: 8px; flex-wrap: wrap">
        <el-button size="small" type="primary" @click="exportAll('xlsx')">全部导出（Excel）</el-button>
        <el-button size="small" type="primary" plain @click="printAll">全部打印（PDF）</el-button>
        <span v-if="selection.length" class="tiny muted" style="align-self: center">
          用这两个按钮会忽略勾选，导出/打印全部 {{ total }} 条
        </span>
      </div>

      <el-tabs v-model="exportTab">
        <el-tab-pane label="导出文件" name="export">
          <div class="export-option">
            <div>
              <div style="font-weight: 550">默认导出</div>
              <div class="tiny muted">当前列表全部字段，含 ID 与创建时间</div>
            </div>
            <div class="row" style="gap: 6px">
              <el-button size="small" @click="doExport(null, 'csv')">CSV</el-button>
              <el-button size="small" type="primary" plain @click="doExport(null, 'xlsx')">Excel</el-button>
            </div>
          </div>
          <div v-for="t in exportTemplates" :key="t.id" class="export-option">
            <div>
              <div style="font-weight: 550">{{ t.name }}</div>
              <div class="tiny muted">
                <template v-if="t.config.layout === 'onlyoffice'">
                  Excel 版式{{ t.xlsx_key ? '' : ' · 还没设计' }}
                </template>
                <template v-else-if="t.config.layout === 'grid'">格子版式（已弃用）</template>
                <template v-else>{{ (t.config.columns || []).length }} 列{{ t.config.title ? ` · 标题「${t.config.title}」` : '' }}</template>
              </div>
            </div>
            <div class="row" style="gap: 6px">
              <template v-if="t.config.layout === 'onlyoffice' || t.config.layout === 'grid'">
                <el-button size="small" type="primary" plain @click="doExport(t, 'xlsx')">Excel</el-button>
              </template>
              <template v-else>
                <el-button size="small" @click="doExport(t, 'csv')">CSV</el-button>
                <el-button size="small" type="primary" plain @click="doExport(t, 'xlsx')">Excel</el-button>
              </template>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane label="打印 / PDF" name="print">
          <div v-if="!printTemplates.length" class="tiny muted" style="padding: 12px 0">
            还没有可打印的版式模板。到「系统设置 → 导出模板」新建一个「Excel 版式」，排好版后就能打印。
          </div>
          <div v-for="t in printTemplates" :key="t.id" class="export-option">
            <div>
              <div style="font-weight: 550">{{ t.name }}</div>
              <div class="tiny muted">
                <template v-if="t.config.layout === 'onlyoffice'">
                  {{ t.xlsx_key ? 'Excel 版式 · 按设计稿打印' : 'Excel 版式 · 还没设计，先去排个版' }}
                </template>
                <template v-else>格子版式（已弃用）</template>
              </div>
            </div>
            <div class="row" style="gap: 6px">
              <el-button size="small" type="primary" plain :disabled="t.config.layout === 'onlyoffice' && !t.xlsx_key" @click="doPrint(t)">
                打印预览
              </el-button>
            </div>
          </div>
        </el-tab-pane>
      </el-tabs>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import SchemaForm from './SchemaForm.vue'
import api from '../api.js'
import { optionLabel, optionColor } from '../utils/format.js'
import { canWrite } from '../auth.js'

const props = defineProps({
  name: { type: String, required: true },
  config: { type: Object, default: () => ({}) },
  blockTitle: { type: String, default: '' },
  pageId: { type: [Number, String], default: null },
  blockId: { type: [Number, String], default: null },
  height: { type: [Number, String], default: null },
  readOnly: { type: Boolean, default: false },
  shareToken: { type: String, default: '' }
})

const cfg = computed(() => props.config || {})
const fields = ref([])
const collectionTitle = ref('')
const rows = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(props.config?.pageSize || 10)
const sort = ref(props.config?.orderBy || '')
const order = ref(props.config?.orderDir || 'asc')
const q = ref('')
const selection = ref([])
const loading = ref(false)
const relationLabels = ref({})
const exportTemplates = ref([])
const exportDlg = ref(false)
const exportTab = ref('export')
const printTemplates = computed(() =>
  exportTemplates.value.filter((t) => ['onlyoffice', 'grid'].includes(t.config?.layout))
)

const dlgVisible = ref(false)
const dlgMode = ref('create')
const formModel = ref({})
const formRef = ref()
const saving = ref(false)
const editingId = ref(null)

const readOnly = computed(() => props.readOnly || !canWrite())

/** 操作级鉴权上下文：页面 + 区块 + 操作类型 */
const ctx = (action) => ({ pageId: props.pageId, blockId: props.blockId, action })

const columns = computed(() => {
  const colOrder = props.config?.columns
  if (Array.isArray(colOrder) && colOrder.length) {
    return colOrder.map((n) => fields.value.find((f) => f.name === n)).filter(Boolean)
  }
  return fields.value
})

const formFields = computed(() => {
  const pick = props.config?.formFields
  if (Array.isArray(pick) && pick.length) {
    return pick.map((n) => fields.value.find((f) => f.name === n)).filter(Boolean)
  }
  return fields.value
})

/* 必须做成 computed：动作会被设计器随时改（拖拽排序/增删），一次性取值会导致画布不刷新 */
const allActions = computed(() => (props.config?.actions || []).filter(Boolean))
const WRITE_TYPES = new Set(['create', 'edit', 'delete', 'bulkDelete', 'script', 'request'])

const toolbarActions = computed(() =>
  allActions.value
    .filter((a) => (a.scope || 'toolbar') === 'toolbar')
    .filter((a) => !readOnly.value || !WRITE_TYPES.has(a.type))
)
const rowActions = computed(() => (readOnly.value ? [] : allActions.value.filter((a) => a.scope === 'row')))

const isNumeric = (f) => ['number', 'integer', 'money', 'percent'].includes(f.type)
const sortable = (f) => !['json', 'multiselect', 'text', 'file', 'image'].includes(f.type)
const stripHtml = (v) =>
  String(v ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim()

const durationText = (v) => {
  const n = Number(v) || 0
  if (!n) return '—'
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  const s = n % 60
  return [h ? `${h}h` : '', m ? `${m}m` : '', s && !h ? `${s}s` : ''].filter(Boolean).join('') || '—'
}

const userOptions = ref([])
const userLabel = (u) => {
  const hit = userOptions.value.find((x) => x.value === u)
  return hit ? hit.label : u
}

const widthOf = (f) => {
  const map = {
    text: 240,
    image: 86,
    file: 104,
    rating: 150,
    color: 136,
    datetime: 176,
    date: 122,
    boolean: 92,
    select: 112,
    multiselect: 150,
    relation: 150,
    email: 176,
    url: 180,
    phone: 132,
    money: 136,
    percent: 110,
    number: 120,
    integer: 104,
    json: 200,
    created_at: 166,
    updated_at: 166,
    created_by: 116,
    updated_by: 116,
    lookup: 150,
    richtext: 220,
    progress: 160,
    duration: 100,
    user: 130,
    users: 170,
    location: 200,
    auto_number: 176
  }
  return map[f.type] || 140
}

const btnType = (a) => {
  if (a?.color) return 'primary'
  return ['primary', 'success', 'warning', 'danger', 'info'].includes(a.style) ? a.style : 'default'
}
/* 自定义按钮颜色：直接把按钮做成这个颜色的实心块 */
const btnStyle = (a) => {
  if (!a?.color) return {}
  return {
    '--el-button-bg-color': a.color,
    '--el-button-border-color': a.color,
    '--el-button-hover-bg-color': a.color,
    '--el-button-hover-border-color': a.color,
    '--el-button-active-bg-color': a.color,
    '--el-button-active-border-color': a.color,
    '--el-button-text-color': '#fff',
    '--el-button-hover-text-color': '#fff',
    '--el-button-active-text-color': '#fff',
    backgroundColor: a.color,
    borderColor: a.color,
    color: '#fff'
  }
}
const tagStyle = (color) => (color ? { background: `${color}14`, borderColor: `${color}33`, color } : {})
const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)

/** 数值字段的小数位：字段配置优先，金额默认 2 位 */
const precisionOfField = (f) => {
  if (f.type === 'integer') return 0
  const n = Number(f.config?.precision)
  if (Number.isInteger(n) && n >= 0 && n <= 6) return n
  return f.type === 'money' ? 2 : 0
}

function display(f, v) {
  if (v === null || v === undefined || v === '') return '—'
  switch (f.type) {
    case 'select':
      return optionLabel(f, v)
    case 'multiselect':
      return (Array.isArray(v) ? v : [v]).map((x) => optionLabel(f, x)).join(' / ')
    case 'money': {
      const p = precisionOfField(f)
      const c = f.config?.currency === undefined ? '¥' : String(f.config.currency)
      const num = Number(v).toLocaleString('zh-CN', { minimumFractionDigits: p, maximumFractionDigits: p })
      return c ? `${c} ${num}` : num
    }
    case 'percent': {
      const p = precisionOfField(f)
      return `${Number(v).toFixed(p)}%`
    }
    case 'number': {
      const p = precisionOfField(f)
      const unit = String(f.config?.unit || '')
      const num = Number(v).toLocaleString('zh-CN', { minimumFractionDigits: p, maximumFractionDigits: p })
      return unit ? `${num} ${unit}` : num
    }
    case 'integer': {
      const unit = String(f.config?.unit || '')
      const num = Number(v).toLocaleString('zh-CN')
      return unit ? `${num} ${unit}` : num
    }
    case 'relation': {
      const map = relationLabels.value[f.name] || {}
      if (Array.isArray(v)) return v.map((x) => map[x] ?? `#${x}`).join('、')
      return map[v] ?? (v ? `#${v}` : '—')
    }
    case 'image':
      return imagesOf(v).join(' ') || '—'
    case 'file':
      return Array.isArray(v) && v.length ? v.map((x) => x.name).join('、') : '—'
    case 'json':
      return typeof v === 'string' ? v : JSON.stringify(v)
    default:
      return v
  }
}

async function loadFields() {
  fields.value = props.shareToken
    ? await api.shareFields(props.shareToken, props.name)
    : await api.fields(props.name)
  if (props.shareToken) {
    collectionTitle.value = props.name
  } else {
    try {
      const col = await api.collection(props.name)
      collectionTitle.value = col.title || props.name
    } catch {
      collectionTitle.value = props.name
    }
  }
  const rels = fields.value.filter((f) => f.type === 'relation' && f.relation_target)
  for (const f of rels) {
    try {
      const opts = props.shareToken
        ? await api.shareOptions(props.shareToken, f.relation_target)
        : await api.options(f.relation_target)
      relationLabels.value[f.name] = opts.reduce((m, o) => ({ ...m, [o.value]: o.label }), {})
    } catch {
      relationLabels.value[f.name] = {}
    }
  }
}

async function load() {
  if (!fields.value.length) {
    rows.value = []
    total.value = 0
    return
  }
  loading.value = true
  try {
    const params = {
      page: page.value,
      pageSize: pageSize.value,
      q: q.value,
      filter: props.config?.filter
    }
    if (sort.value) {
      params.sort = sort.value
      params.order = order.value
    }
    const res = props.shareToken
      ? await api.shareData(props.shareToken, props.name, params)
      : await api.listData(props.name, params)
    rows.value = res.rows
    total.value = res.total
    selection.value = []
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    loading.value = false
  }
}

function onSortChange({ prop, order: o }) {
  if (!o) {
    sort.value = props.config?.orderBy || ''
    order.value = props.config?.orderDir || 'asc'
  } else {
    sort.value = prop
    order.value = o === 'ascending' ? 'asc' : 'desc'
  }
  page.value = 1
  load()
}

function openCreate() {
  dlgMode.value = 'create'
  editingId.value = null
  formModel.value = {}
  dlgVisible.value = true
}

function openEdit(row) {
  dlgMode.value = 'edit'
  editingId.value = row.id
  formModel.value = { ...row }
  dlgVisible.value = true
}

async function save() {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch (err) {
    const first = err && typeof err === 'object' ? Object.values(err)[0] : null
    const msg = Array.isArray(first) ? first[0]?.message : ''
    ElMessage.warning(msg || '请先填写必填项')
    return
  }
  saving.value = true
  try {
    if (dlgMode.value === 'create') {
      await api.createRecord(props.name, formModel.value, ctx('create'))
      ElMessage.success('创建成功')
    } else {
      await api.updateRecord(props.name, editingId.value, formModel.value, ctx('edit'))
      ElMessage.success('保存成功')
    }
    dlgVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    saving.value = false
  }
}

function openExport(tab = 'export') {
  const all = exportTemplates.value.filter((t) => t.collection_name === props.name)
  exportTab.value = tab
  /* 区块里指定了默认模板：只指定一个就直接执行，指定多个就只在这些里选 */
  const prefKey = tab === 'print' ? 'printTemplates' : 'exportTemplates'
  const wanted = (props.config?.[prefKey] || []).map((x) => Number(x)).filter((x) => x > 0)
  const picked = wanted.length ? all.filter((t) => wanted.includes(Number(t.id))) : []
  if (picked.length === 1) {
    const t = picked[0]
    return tab === 'print' ? doPrint(t) : doExport(t, t.config?.layout ? 'xlsx' : 'csv')
  }
  if (!all.length && tab === 'export') return doExport(null)
  exportTemplates.value = picked.length > 1 ? picked : all
  exportDlg.value = true
}

function doPrint(template, opts = {}) {
  exportDlg.value = false
  const params = { q: q.value, filter: props.config?.filter, sort: sort.value, order: order.value }
  if (template) params.templateId = template.id
  params.format = 'pdf'
  params.inline = 1
  const ids = opts.all ? [] : opts.ids || selection.value.map((r) => r.id)
  if (ids.length && !props.shareToken) params.ids = ids.join(',')
  window.open(
    props.shareToken
      ? api.shareExportUrl(props.shareToken, props.name, params)
      : api.exportUrl(props.name, params)
  )
}

function doExport(template, format = 'csv', opts = {}) {
  exportDlg.value = false
  const params = { q: q.value, filter: props.config?.filter, sort: sort.value, order: order.value }
  if (template) params.templateId = template.id
  if (format === 'xlsx' || format === 'pdf') params.format = format
  /* 勾选了就只导这几条；「全部导出」时不带 ids */
  const ids = opts.all ? [] : opts.ids || selection.value.map((r) => r.id)
  if (ids.length && !props.shareToken) params.ids = ids.join(',')
  // PDF 直接在新窗口按版式打印/保存
  if (format === 'pdf') params.inline = 1
  // 分享页没有登录态，走分享专用导出地址
  window.open(
    props.shareToken
      ? api.shareExportUrl(props.shareToken, props.name, params)
      : api.exportUrl(props.name, params)
  )
}

/** 表格有勾选列时，导出/打印必须先勾选；要全部用「全部导出 / 全部打印」 */
function needSelection(verb) {
  const hasCheckbox = cfg.value.selection && !readOnly.value && !props.shareToken
  if (!hasCheckbox) return true
  if (selection.value.length) return true
  ElMessage.warning(`请先勾选要${verb}的记录；要处理全部请用「全部${verb}」`)
  return false
}

/** 用哪份模板：默认模板优先，否则第一个版式模板 */
function preferredTemplate(kind = 'export') {
  const all = exportTemplates.value.filter((t) => t.collection_name === props.name)
  const wanted = (props.config?.[kind === 'print' ? 'printTemplates' : 'exportTemplates'] || []).map(Number)
  const picked = wanted.length ? all.filter((t) => wanted.includes(Number(t.id))) : []
  if (picked.length) return picked[0]
  return all.find((t) => ['onlyoffice', 'grid'].includes(t.config?.layout)) || null
}

/** 全部导出：忽略勾选 */
function exportAll(format = 'xlsx') {
  const t = preferredTemplate('export')
  exportDlg.value = false
  doExport(t, t ? format : format, { all: true })
}

/** 全部打印：忽略勾选 */
function printAll() {
  const t = preferredTemplate('print') || preferredTemplate('export')
  exportDlg.value = false
  if (!t) return ElMessage.warning('还没有可打印的版式模板，请先在「页面设计 → 导出模板」里排一份')
  doPrint(t, { all: true })
}

/** 行内导出：只导这一条 */
function exportRow(row, format = 'xlsx') {
  const t = preferredTemplate('export')
  doExport(t, t ? format : 'csv', { ids: [row.id] })
}

/** 行内打印：只打这一条 */
function printRow(row) {
  const t = preferredTemplate('print') || preferredTemplate('export')
  if (!t) return ElMessage.warning('还没有可打印的版式模板')
  doPrint(t, { ids: [row.id] })
}

async function handleAction(a, row) {
  try {
    if (a.type === 'create') return openCreate()
    if (a.type === 'edit') return openEdit(row)
    if (a.type === 'refresh') return load()
    if (a.type === 'export') {
      if (a.scope === 'row' && row) return exportRow(row, 'xlsx')
      if (!needSelection('导出')) return
      return openExport('export')
    }
    if (a.type === 'exportAll') return exportAll('xlsx')
    if (a.type === 'printAll') return printAll()
    if (a.type === 'print') {
      if (a.scope === 'row' && row) return printRow(row)
      if (!needSelection('打印')) return
      return openExport('print')
    }
    if (a.type === 'delete') {
      await ElMessageBox.confirm(a.confirm || '确定删除该记录？', '删除确认', { type: 'warning' })
      await api.deleteRecord(props.name, row.id, ctx('delete'))
      ElMessage.success('已删除')
      return load()
    }
    if (a.type === 'bulkDelete') {
      if (!selection.value.length) return ElMessage.warning('请先选择要删除的记录')
      await ElMessageBox.confirm(
        a.confirm || `确定删除选中的 ${selection.value.length} 条记录？`,
        '批量删除',
        { type: 'warning' }
      )
      await api.bulkDelete(props.name, selection.value.map((r) => r.id), ctx('bulkDelete'))
      ElMessage.success('已删除')
      return load()
    }
    if (a.confirm) await ElMessageBox.confirm(a.confirm, a.title || '请确认', { type: 'warning' })
    const ids = row ? [row.id] : selection.value.map((r) => r.id)
    const res = await api.runAction(props.name, { action: a, ids, recordId: row?.id, payload: {} }, ctx(a.type))
    if (res?.message) ElMessage.success(res.message)
    if (res?.data !== null && res?.data !== undefined && a?.config?.showResult) {
      ElMessageBox.alert(
        `<pre style="margin:0;white-space:pre-wrap;font-family:var(--mono);font-size:12px">${JSON.stringify(
          res.data,
          null,
          2
        )}</pre>`,
        '脚本返回结果',
        { dangerouslyUseHTMLString: true }
      ).catch(() => {})
    }
    load()
  } catch (e) {
    if (e !== 'cancel' && e?.message !== 'cancel') ElMessage.error(e.message || '操作失败')
  }
}

onMounted(async () => {
  await loadFields()
  if (fields.value.some((f) => f.type === 'user' || f.type === 'users')) {
    try {
      userOptions.value = await api.userOptions()
    } catch {
      userOptions.value = []
    }
  }
  await load()
  if (!props.readOnly && canWrite()) {
    try {
      exportTemplates.value = await api.templates()
    } catch {}
  }
})

watch(
  () => props.name,
  async () => {
    page.value = 1
    await loadFields()
    await load()
  }
)

watch(
  () => props.config?.pageSize,
  (v) => {
    if (v) pageSize.value = v
  }
)
</script>

<style scoped>
.swatch {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  border: 1px solid var(--line-strong);
  display: inline-block;
}
.export-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  margin-bottom: 10px;
  cursor: pointer;
  transition: all 0.15s;
}
.export-option:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}
</style>
