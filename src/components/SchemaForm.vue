<template>
  <el-form
    ref="formRef"
    :model="form"
    :rules="rules"
    :label-position="labelPosition"
    :size="size"
    @submit.prevent
  >
    <div class="form-grid" :style="{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }">
      <template v-for="f in visibleFields" :key="f.name">
        <el-form-item
          :label="f.title"
          :prop="f.name"
          :class="{ 'span-2': spanOf(f) }"
          :required="states[f.name]?.required"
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

          <!-- 数值 -->
          <el-input-number
            v-else-if="['number', 'money', 'percent', 'integer'].includes(f.type)"
            v-model="form[f.name]"
            :precision="f.type === 'integer' ? 0 : 2"
            :step="1"
            :disabled="isDisabled(f)"
            controls-position="right"
            :placeholder="f.placeholder || `请输入${f.title}`"
            style="width: 100%"
          />

          <!-- 评分 -->
          <el-rate
            v-else-if="f.type === 'rating'"
            v-model="form[f.name]"
            :disabled="isDisabled(f)"
            show-score
            score-template="{value} 星"
          />

          <!-- 颜色 -->
          <el-color-picker v-else-if="f.type === 'color'" v-model="form[f.name]" :disabled="isDisabled(f)" show-alpha />

          <!-- 图片 -->
          <FileUploader v-else-if="f.type === 'image'" v-model="form[f.name]" type="image" :max-mb="8" />

          <!-- 附件 -->
          <FileUploader v-else-if="f.type === 'file'" v-model="form[f.name]" type="file" :max-mb="8" />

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
          >
            <template v-if="f.type === 'percent'" #append>%</template>
          </el-input>
        </el-form-item>
      </template>
    </div>
  </el-form>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import { fieldState, evalExpr } from '../utils/rules.js'
import api from '../api.js'
import FileUploader from './FileUploader.vue'

const props = defineProps({
  fields: { type: Array, default: () => [] },
  modelValue: { type: Object, default: () => ({}) },
  cols: { type: Number, default: 2 },
  size: { type: String, default: 'default' },
  labelPosition: { type: String, default: 'top' },
  disabled: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'change'])

const formRef = ref()
const form = reactive({})
const relationOptions = ref({})
let syncing = false

const blankOf = (f) => {
  if (f.type === 'boolean') return false
  if (f.type === 'multiselect' || (f.type === 'relation' && f.relation_multiple) || f.type === 'json') return []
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
    applyRules()
    emit('update:modelValue', { ...form })
    emit('change', { ...form })
  },
  { deep: true }
)

/** 执行「自动赋值」与 computed 表达式 */
function applyRules() {
  for (const f of props.fields) {
    const { assignments } = fieldState(f, form)
    for (const a of assignments) {
      const target = props.fields.find((x) => x.name === a.field)
      if (!target) continue
      const val = coerce(target, interpolate(a.value, form))
      if (!same(form[a.field], val)) {
        syncing = true
        form[a.field] = val
        syncing = false
      }
    }
    const expr = f.rules?.computed
    if (expr) {
      const val = coerce(f, evalExpr(expr, { ...form }))
      if (val !== undefined && !same(form[f.name], val)) {
        syncing = true
        form[f.name] = val
        syncing = false
      }
    }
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

const states = computed(() => {
  const out = {}
  for (const f of props.fields) out[f.name] = fieldState(f, form)
  return out
})

const visibleFields = computed(() => props.fields.filter((f) => states.value[f.name]?.visible))

const rules = computed(() => {
  const out = {}
  for (const f of props.fields) {
    if (!states.value[f.name]?.visible) continue
    const arr = []
    if (states.value[f.name]?.required) {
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

const spanOf = (f) => ['text', 'json', 'multiselect', 'file', 'image'].includes(f.type)
const isDisabled = (f) => props.disabled || states.value[f.name]?.disabled || !!f.rules?.computed

onMounted(async () => {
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
})

defineExpose({
  validate: () => formRef.value.validate(),
  clearValidate: () => formRef.value?.clearValidate(),
  getForm: () => ({ ...form })
})
</script>
