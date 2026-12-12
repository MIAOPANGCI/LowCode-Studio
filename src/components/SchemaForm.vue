<template>
  <el-form
    ref="formRef"
    :model="form"
    :rules="rules"
    :label-position="labelPosition"
    :size="size"
    @submit.prevent
  >
    <!-- 分组：标签页模式用切换条，平铺模式用跨行标题 -->
    <div v-if="layoutMode === 'tabs' && groups.length > 1" class="form-tabs">
      <button
        v-for="g in groups"
        :key="g.key"
        type="button"
        class="form-tab"
        :class="{ active: activeGroup === g.key }"
        @click="activeGroup = g.key"
      >
        {{ g.title || '未命名分组' }}
        <span class="tiny muted">{{ groupFieldCount(g) }}</span>
      </button>
    </div>

    <div class="form-grid" :style="{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }">
      <template v-for="f in orderedFields" :key="f.name">
        <div
          v-if="groupHeadOf(f)"
          class="form-group-head"
          :style="{ gridColumn: '1 / -1' }"
        >
          {{ groupHeadOf(f) }}
        </div>
        <el-form-item
          v-show="!hiddenByGroup(f)"
          :data-field="f.name"
          :label="f.title"
          :prop="f.name"
          :class="{ 'span-2': spanOf(f) }"
          :required="states[f.name]?.required && canRequire(f)"
        >
          <!-- 开关 -->
          <el-switch v-if="f.type === 'boolean'" v-model="form[f.name]" :disabled="isDisabled(f)" />

          <!-- 单选 / 多选 -->
          <el-select
            v-else-if="f.type === 'select' || f.type === 'multiselect'"
            v-model="form[f.name]"
            :multiple="f.type === 'multiselect'"
            :disabled="isDisabled(f)"
            :placeholder="f.placeholder || `请选择${f.title}`"
            clearable
            style="width: 100%"
          >
            <el-option v-for="o in f.options || []" :key="o.value" :label="o.label" :value="o.value">
              <span class="option-dot" :style="{ background: o.color || '#c0c8d8' }" />
              {{ o.label }}
            </el-option>
          </el-select>

          <!-- 关联 -->
          <el-select
            v-else-if="f.type === 'relation'"
            v-model="form[f.name]"
            :multiple="f.relation_multiple"
            :disabled="isDisabled(f)"
            filterable
            clearable
            :placeholder="f.placeholder || `请选择${f.title}`"
            style="width: 100%"
          >
            <el-option v-for="o in relationOptions[f.name] || []" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>

          <!-- 自动取值：只读展示，保存时由服务端按条件重算 -->
          <div v-else-if="f.type === 'lookup'" style="width: 100%">
            <el-input :model-value="displayLookup(f)" disabled placeholder="保存后自动带出" />
            <div class="tiny muted" style="margin-top: 2px">由关联记录自动带出，不需要手填</div>
          </div>

          <!-- 日期 -->
          <el-date-picker
            v-else-if="f.type === 'date' || f.type === 'datetime'"
            v-model="form[f.name]"
            :type="f.type === 'date' ? 'date' : 'datetime'"
            :value-format="f.type === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss'"
            :disabled="isDisabled(f)"
            :placeholder="f.placeholder || `请选择${f.title}`"
            style="width: 100%"
          />

          <!-- 评分 -->
          <el-rate
            v-else-if="f.type === 'rating'"
            v-model="form[f.name]"
            :max="Number(f.config?.max) || 5"
            :disabled="isDisabled(f)"
            show-score
            score-template="{value} 星"
          />

          <!-- 数值 / 金额 / 百分比 / 整数 -->
          <div
            v-else-if="['number', 'money', 'percent', 'integer'].includes(f.type)"
            class="row"
            style="gap: 10px; width: 100%; align-items: center"
          >
            <div
              class="num-wrap"
              :class="{ 'has-pre': !!affixOf(f).before, 'has-post': !!affixOf(f).after }"
            >
              <span v-if="affixOf(f).before" class="num-affix before">{{ affixOf(f).before }}</span>
              <el-input-number
                v-model="form[f.name]"
                :precision="precisionOfField(f)"
                :step="f.type === 'percent' ? 1 : Math.pow(10, -precisionOfField(f))"
                :controls="false"
                :disabled="isDisabled(f)"
                :placeholder="f.placeholder || `请输入${f.title}`"
                style="width: 100%"
              />
              <span v-if="affixOf(f).after" class="num-affix after">{{ affixOf(f).after }}</span>
            </div>
            <span v-if="f.config?.hint" class="tiny muted">{{ f.config.hint }}</span>
          </div>

          <!-- 颜色 -->
          <el-color-picker v-else-if="f.type === 'color'" v-model="form[f.name]" :disabled="isDisabled(f)" show-alpha />

          <!-- 富文本：存 HTML，用多行编辑器 -->
          <el-input
            v-else-if="f.type === 'richtext'"
            v-model="form[f.name]"
            type="textarea"
            :rows="5"
            :disabled="isDisabled(f)"
            :placeholder="f.placeholder || `请输入${f.title}，支持 HTML 标签`"
          />

          <!-- 进度 -->
          <el-slider
            v-else-if="f.type === 'progress'"
            v-model="form[f.name]"
            :min="0"
            :max="100"
            show-input
            :disabled="isDisabled(f)"
            style="width: 100%"
          />

          <!-- 时长（秒） -->
          <div v-else-if="f.type === 'duration'" class="row" style="gap: 10px; width: 100%">
            <el-input-number
              v-model="form[f.name]"
              :min="0"
              :step="60"
              controls-position="right"
              :disabled="isDisabled(f)"
              style="width: 200px"
            />
            <span class="tiny muted">秒（{{ durationText(form[f.name]) }}）</span>
          </div>

          <!-- 成员（单选 / 多选） -->
          <el-select
            v-else-if="f.type === 'user' || f.type === 'users'"
            v-model="form[f.name]"
            :multiple="f.type === 'users'"
            :disabled="isDisabled(f)"
            filterable
            clearable
            :placeholder="f.placeholder || `请选择${f.title}`"
            style="width: 100%"
          >
            <el-option v-for="u in userOptions" :key="u.value" :label="u.label" :value="u.value">
              <span>{{ u.label }}</span>
              <span class="tiny muted" style="margin-left: 8px">{{ u.value }}</span>
            </el-option>
          </el-select>

          <!-- 地理位置 -->
          <el-input
            v-else-if="f.type === 'location'"
            v-model="form[f.name]"
            :disabled="isDisabled(f)"
            :placeholder="f.placeholder || '地址，或 经度,纬度（121.55,29.87）'"
            clearable
          >
            <template #prefix><el-icon><Location /></el-icon></template>
          </el-input>

          <!-- 自动编号：平台生成，只读 -->
          <el-input
            v-else-if="f.type === 'auto_number'"
            :model-value="form[f.name]"
            disabled
            placeholder="保存后自动生成"
          >
            <template #append>自动</template>
          </el-input>

          <!-- 图片 -->
          <FileUploader
            v-else-if="f.type === 'image'"
            v-model="form[f.name]"
            type="image"
            :max-mb="maxMbOfField(f)"
            :max-count="maxCountOfField(f) || 9"
          />

          <!-- 附件 -->
          <FileUploader
            v-else-if="f.type === 'file'"
            v-model="form[f.name]"
            type="file"
            :max-mb="maxMbOfField(f)"
            :max-count="maxCountOfField(f)"
          />

          <!-- 自动取值：只读，由平台按条件填充 -->
          <el-input
            v-else-if="f.type === 'lookup'"
            v-model="form[f.name]"
            disabled
            :placeholder="`自动从「${lookupSourceTitle(f)}」带入`"
          >
            <template #append>自动</template>
          </el-input>

          <!-- 多行文本 / JSON -->
          <el-input
            v-else-if="f.type === 'text' || f.type === 'json'"
            v-model="form[f.name]"
            type="textarea"
            :rows="f.type === 'json' ? 4 : 3"
            :disabled="isDisabled(f)"
            :placeholder="f.placeholder || `请输入${f.title}`"
          />

          <!-- 单行文本 -->
          <el-input
            v-else
            v-model="form[f.name]"
            :disabled="isDisabled(f)"
            :maxlength="f.type === 'phone' ? 20 : undefined"
            :placeholder="f.placeholder || `请输入${f.title}`"
            clearable
          />
        </el-form-item>
      </template>
    </div>
  </el-form>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import { computeFieldStates, evalExpr } from '../utils/rules.js'
import { TYPE_MAP } from '../utils/fieldTypes.js'
import api from '../api.js'
import FileUploader from './FileUploader.vue'

const groupFieldCount = (g) => g.fields.filter((n) => visibleFields.value.some((f) => f.name === n)).length

const props = defineProps({
  fields: { type: Array, default: () => [] },
  modelValue: { type: Object, default: () => ({}) },
  cols: { type: Number, default: 2 },
  /* 页面设计里配置的表单布局：{ mode: 'grid'|'tabs', columns, groups: [{key,title,columns,fields[]}] } */
  layout: { type: Object, default: null },
  size: { type: String, default: 'default' },
  labelPosition: { type: String, default: 'top' },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'change'])

const layoutMode = computed(() => (props.layout?.mode === 'tabs' ? 'tabs' : 'grid'))

/** 归一化分组：丢掉空分组，字段过滤为当前表单里存在的 */
const groups = computed(() => {
  const list = Array.isArray(props.layout?.groups) ? props.layout.groups : []
  const names = new Set(props.fields.map((f) => f.name))
  return list
    .map((g, i) => ({
      key: g.key || `g${i + 1}`,
      title: g.title || '',
      columns: Number(g.columns) || 0,
      fields: (g.fields || []).filter((n) => names.has(n))
    }))
    .filter((g) => g.fields.length > 0)
})

/** 有分组时按「分组顺序 + 组内顺序」排列，未分配字段排在最后 */
const orderedFields = computed(() => {
  if (!groups.value.length) return visibleFields.value
  const map = new Map(visibleFields.value.map((f) => [f.name, f]))
  const out = []
  for (const g of groups.value) {
    for (const n of g.fields) {
      const f = map.get(n)
      if (f && !out.includes(f)) out.push(f)
    }
  }
  for (const f of visibleFields.value) if (!out.includes(f)) out.push(f)
  return out
})

const activeGroup = ref('')

watch(
  groups,
  (gs) => {
    if (!gs.some((g) => g.key === activeGroup.value)) activeGroup.value = gs[0]?.key || ''
  },
  { immediate: true }
)

/** 字段 → 所属分组 key（未分组返回 ''） */
const groupKeyOf = (f) => groups.value.find((g) => g.fields.includes(f.name))?.key || ''

/** 标签页模式下，不属于当前分组的字段隐藏 */
const hiddenByGroup = (f) => layoutMode.value === 'tabs' && groups.value.length > 1 && groupKeyOf(f) !== activeGroup.value

/** 平铺模式：组内第一个字段前插一条分组标题 */
const groupHeadOf = (f) => {
  if (layoutMode.value !== 'grid') return ''
  const k = groupKeyOf(f)
  if (!k) return ''
  const g = groups.value.find((x) => x.key === k)
  if (!g || !g.title) return ''
  const firstInGroup = orderedFields.value.find((x) => x.name === g.fields[0])
  return firstInGroup === f ? g.title : ''
}


const formRef = ref()
const form = reactive({})
const relationOptions = ref({})
const userOptions = ref([])

/* 字段级数值配置：小数位、单位、货币符号 */
const precisionOfField = (f) => {
  const n = Number(f.config?.precision)
  if (f.type === 'integer') return 0
  return Number.isInteger(n) && n >= 0 && n <= 6 ? n : f.type === 'money' ? 2 : 0
}

/** 数值字段的符号位置：金额符号在前，单位与 % 在后 */
const affixOf = (f) => {
  if (f.type === 'money') {
    const c = f.config?.currency === undefined ? '¥' : String(f.config.currency)
    return { before: c, after: '' }
  }
  if (f.type === 'percent') return { before: '', after: '%' }
  return { before: '', after: String(f.config?.unit || '') }
}

const maxMbOfField = (f) => {
  const n = Number(f.config?.maxMb)
  return n > 0 && n <= 50 ? n : 8
}

const maxCountOfField = (f) => {
  const n = Number(f.config?.maxCount)
  return n > 0 && n <= 50 ? n : 0
}

const durationText = (v) => {
  const n = Number(v) || 0
  if (!n) return '0s'
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  const s = n % 60
  return [h ? `${h}h` : '', m ? `${m}m` : '', s && !h ? `${s}s` : ''].filter(Boolean).join('') || '0s'
}
let syncing = false

const blankOf = (f) => {
  if (f.type === 'boolean') return false
  if (
    f.type === 'multiselect' ||
    f.type === 'users' ||
    (f.type === 'relation' && f.relation_multiple) ||
    f.type === 'json'
  )
    return []
  if (f.type === 'progress') return 0
  if (f.type === 'file') return []
  if (f.type === 'image') return ''
  if (['number', 'integer', 'money', 'percent'].includes(f.type)) return null
  if (f.type === 'rating') return 0
  return ''
}

function defaultValueOf(f) {
  const dv = f.default_value
  if (dv === undefined || dv === null || dv === '') return blankOf(f)
  switch (f.type) {
    case 'boolean':
      return dv === true || dv === 'true' || dv === '1' || dv === 1
    case 'number':
    case 'money':
    case 'percent':
    case 'integer':
      return Number.isFinite(Number(dv)) ? Number(dv) : blankOf(f)
    case 'multiselect':
    case 'json':
      try {
        return JSON.parse(dv)
      } catch {
        return []
      }
    case 'relation':
      return f.relation_multiple ? [dv] : dv
    default:
      return dv
  }
}

const same = (a, b) =>
  a === b ||
  (typeof a === 'object' && typeof b === 'object' && a && b && JSON.stringify(a) === JSON.stringify(b))

function syncIn(v) {
  syncing = true
  for (const f of props.fields) {
    const val = v?.[f.name]
    const next = val === undefined || val === null ? defaultValueOf(f) : val
    if (!same(form[f.name], next)) form[f.name] = next
  }
  for (const k of Object.keys(form)) {
    if (!props.fields.some((f) => f.name === k)) delete form[k]
  }
  nextTick(() => {
    syncing = false
  })
}
syncIn(props.modelValue)
watch(() => props.modelValue, (v) => syncIn(v), { deep: true })

watch(
  form,
  () => {
    if (syncing) return
    syncLookups()
    applyRules()
    emit('update:modelValue', { ...form })
    emit('change', { ...form })
  },
  { deep: true }
)

/** 执行「自动赋值 / 清空」与 computed 表达式 */
function applyRules() {
  const { assignments } = computedStates.value
  for (const a of assignments) {
    const target = props.fields.find((x) => x.name === a.field)
    if (!target) continue
    const val = a.blank ? blankOf(target) : coerce(target, interpolate(a.value, form))
    if (!same(form[a.field], val)) {
      syncing = true
      form[a.field] = val
      syncing = false
    }
  }
  for (const f of props.fields) {
    const expr = f.rules?.computed
    if (!expr) continue
    const val = coerce(f, evalExpr(expr, { ...form }))
    if (val !== undefined && !same(form[f.name], val)) {
      syncing = true
      form[f.name] = val
      syncing = false
    }
  }
}

/* --------------------------- 自动取值字段联动 --------------------------- */
const lookupCache = {}
let lookupBusy = false

const lookupSourceTitle = (f) => {
  const cfg = f.config || {}
  return cfg.source || '关联表'
}

async function syncLookups() {
  if (lookupBusy) return
  const jobs = props.fields.filter((f) => {
    if (f.type !== 'lookup') return false
    const cfg = f.config || {}
    if (!cfg.source || !cfg.matchLocal || !cfg.matchTarget || !cfg.sourceField) return false
    const key = form[cfg.matchLocal]
    if (key === undefined || key === null || key === '') return false
    const stamp = `${cfg.source}|${cfg.matchTarget}|${cfg.sourceField}|${key}`
    if (lookupCache[f.name] === stamp) return false
    lookupCache[f.name] = stamp
    return true
  })
  if (!jobs.length) return
  lookupBusy = true
  try {
    for (const f of jobs) {
      const cfg = f.config || {}
      try {
        const res = await api.listData(cfg.source, {
          page: 1,
          pageSize: 1,
          filter: { [cfg.matchTarget]: form[cfg.matchLocal] }
        })
        const val = res.rows?.[0]?.[cfg.sourceField]
        if (val !== undefined && !same(form[f.name], val)) {
          syncing = true
          form[f.name] = val
          syncing = false
        }
      } catch {
        /* 取不到就保持原值 */
      }
    }
  } finally {
    lookupBusy = false
  }
}

function interpolate(value, model) {
  if (typeof value !== 'string') return value
  return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => model[k] ?? '')
}

function coerce(f, v) {
  if (v === undefined || v === null || v === '') return v
  if (['number', 'money', 'percent'].includes(f.type)) return Number(v)
  if (['integer', 'rating'].includes(f.type)) return Math.trunc(Number(v))
  if (f.type === 'boolean') return v === true || v === 'true' || v === 1 || v === '1'
  return v
}

const computedStates = computed(() => computeFieldStates(props.fields, form))
const states = computed(() => computedStates.value.states)

/** 系统自动字段不进入表单；再看联动显隐 */
function displayLookup(f) {
  const v = form[f.name]
  if (v === null || v === undefined || v === '') return ''
  return String(v)
}

const visibleFields = computed(() =>
  props.fields.filter((f) => !TYPE_MAP[f.type]?.auto && states.value[f.name]?.visible)
)

const rules = computed(() => {
  const out = {}
  for (const f of props.fields) {
    if (!states.value[f.name]?.visible) continue
    const arr = []
    if (states.value[f.name]?.required && canRequire(f)) {
      arr.push({ required: true, message: `请填写${f.title}`, trigger: ['blur', 'change'] })
    }
    if (f.type === 'email' && form[f.name]) {
      arr.push({ type: 'email', message: '邮箱格式不正确', trigger: 'blur' })
    }
    if (f.type === 'url' && form[f.name]) {
      arr.push({ type: 'url', message: '请输入合法的链接', trigger: 'blur' })
    }
    if (f.type === 'phone' && form[f.name]) {
      arr.push({ pattern: /^[0-9+\-\s()]{5,20}$/, message: '手机号格式不正确', trigger: 'blur' })
    }
    if (arr.length) out[f.name] = arr
  }
  return out
})

/** 平台自动填充的字段不能手工填，不能设必填 */
const AUTO_FILL_TYPES = ['auto_number', 'lookup', 'created_at', 'updated_at', 'created_by', 'updated_by']
const canRequire = (f) => !AUTO_FILL_TYPES.includes(f.type)

/** 校验失败时：切到该字段所在标签页、滚动到它并聚焦 */
function revealField(name) {
  const g = groups.value.find((x) => x.fields.includes(name))
  if (g && layoutMode.value === 'tabs' && groups.value.length > 1) activeGroup.value = g.key
  nextTick(() => {
    const root = formRef.value?.$el
    if (!root) return
    const item = root.querySelector(`[data-field="${name}"]`)
    if (!item) return
    item.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const input = item.querySelector('input:not([type="hidden"]), textarea, .el-select__wrapper')
    setTimeout(() => input && input.focus?.(), 220)
    item.classList.add('field-flash')
    setTimeout(() => item.classList.remove('field-flash'), 2600)
  })
}

/** 提交前的兜底必填检查：不依赖表单项是否已经渲染 */
function missingRequired() {
  return props.fields.filter((f) => {
    if (AUTO_FILL_TYPES.includes(f.type)) return false
    const st = states.value[f.name]
    if (!st?.visible || !st?.required) return false
    const v = form[f.name]
    return v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
  })
}

/** 数值范围检查：评分、进度这类有硬性范围的字段，不论值从哪来都要拦一道 */
function outOfRange() {
  for (const f of props.fields) {
    const st = states.value[f.name]
    if (!st?.visible) continue
    const v = form[f.name]
    if (v === null || v === undefined || v === '') continue
    const num = Number(v)
    if (!Number.isFinite(num)) continue
    if (f.type === 'rating') {
      const max = Math.min(Math.max(Number(f.config?.max) || 5, 1), 10)
      if (num < 0 || num > max) return { field: f, message: `「${f.title}」需在 0-${max} 之间` }
    }
    if (f.type === 'progress' && (num < 0 || num > 100)) {
      return { field: f, message: `「${f.title}」需在 0-100 之间` }
    }
  }
  return null
}

async function validateAll() {
  const range = outOfRange()
  if (range) {
    revealField(range.field.name)
    throw { [range.field.name]: [{ message: range.message }] }
  }
  const missing = missingRequired()
  if (missing.length) {
    revealField(missing[0].name)
    try {
      await formRef.value.validate()
    } catch {
      /* el-form 可能还没渲染出这些字段，忽略 */
    }
    throw { [missing[0].name]: [{ message: `请填写${missing[0].title}` }] }
  }
  try {
    return await formRef.value.validate()
  } catch (err) {
    // element-plus 抛的是 { 字段名: [{ message }] }
    const first = err && typeof err === 'object' ? Object.keys(err)[0] : ''
    if (first) revealField(first)
    throw err
  }
}

const spanOf = (f) => ['text', 'json', 'multiselect', 'file', 'image'].includes(f.type)
const isDisabled = (f) => props.disabled || states.value[f.name]?.disabled || !!f.rules?.computed

onMounted(async () => {
  if (props.fields.some((f) => f.type === 'user' || f.type === 'users')) {
    try {
      userOptions.value = await api.userOptions()
    } catch {
      userOptions.value = []
    }
  }
  for (const f of props.fields) {
    if (f.type === 'relation' && f.relation_target) {
      try {
        relationOptions.value[f.name] = await api.options(f.relation_target)
      } catch {
        relationOptions.value[f.name] = []
      }
    }
  }
  applyRules()
  syncLookups()
})

defineExpose({
  validate: validateAll,
  clearValidate: () => formRef.value?.clearValidate(),
  getForm: () => ({ ...form })
})
</script>

<style scoped>
/* 表单分组：切换条 + 跨行标题 */
.field-flash :deep(.el-input__wrapper),
.field-flash :deep(.el-textarea__inner),
.field-flash :deep(.el-select__wrapper) {
  box-shadow: 0 0 0 2px var(--el-color-warning) inset !important;
  transition: box-shadow .2s;
}
.form-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
.form-tab {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 9px; font-size: 12.5px; cursor: pointer;
  border: 1px solid var(--line); background: var(--panel-2); color: var(--text-2);
  transition: all .15s;
}
.form-tab:hover { border-color: var(--primary-line); color: var(--primary); }
.form-tab.active { background: var(--primary-soft); border-color: var(--primary-line); color: var(--primary); font-weight: 600; }
.form-group-head {
  font-size: 12.5px; font-weight: 600; color: var(--text-2);
  padding: 4px 0 2px; margin-top: 4px; border-bottom: 1px dashed var(--line);
}
.num-wrap { position: relative; display: inline-block; width: 240px; }
.num-affix {
  position: absolute; top: 50%; transform: translateY(-50%);
  font-size: 12.5px; line-height: 1; color: var(--text-3); pointer-events: none; z-index: 2;
  white-space: nowrap;
}
.num-affix.before { left: 11px; }
.num-affix.after { right: 12px; }
.num-wrap.has-pre :deep(.el-input__wrapper) { padding-left: 26px; }
.num-wrap.has-post :deep(.el-input__wrapper) { padding-right: 32px; }
</style>
