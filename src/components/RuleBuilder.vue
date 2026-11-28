<template>
  <div class="rule-builder">
    <div v-if="!state.list.length" class="rb-empty">
      还没有联动规则。比如：当「客户等级」等于「A 类重点」时，把本字段设为必填。
    </div>

    <div v-for="(rule, i) in state.list" :key="i" class="rb-rule">
      <div class="rb-head">
        <span class="rb-index">规则 {{ i + 1 }}</span>
        <el-radio-group v-model="rule.when.logic" size="small">
          <el-radio-button value="and">全部满足</el-radio-button>
          <el-radio-button value="or">任一满足</el-radio-button>
        </el-radio-group>
        <span class="grow" />
        <el-button link type="danger" size="small" @click="removeRule(i)">
          <el-icon><Delete /></el-icon>
        </el-button>
      </div>

      <div v-for="(c, ci) in rule.when.conditions" :key="ci" class="rb-line">
        <span class="rb-word">{{ ci === 0 ? '当' : rule.when.logic === 'or' ? '或' : '且' }}</span>
        <el-select v-model="c.field" placeholder="选择字段" size="small" style="width: 130px" @change="onFieldChange(c)">
          <el-option v-for="f in conditionFields" :key="f.name" :label="f.title" :value="f.name" />
        </el-select>
        <el-select v-model="c.op" placeholder="条件" size="small" style="width: 108px" @change="onOpChange(c)">
          <el-option v-for="o in OPERATORS" :key="o.value" :label="o.label" :value="o.value" />
        </el-select>
        <template v-if="!NO_VALUE_OPS.has(c.op)">
          <el-select
            v-if="isOptionField(c)"
            v-model="c.value"
            size="small"
            clearable
            placeholder="选择值"
            style="flex: 1; min-width: 110px"
          >
            <el-option v-for="o in optsOf(c)" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
          <el-select v-else-if="isBoolField(c)" v-model="c.value" size="small" style="flex: 1; min-width: 110px">
            <el-option label="是" :value="true" />
            <el-option label="否" :value="false" />
          </el-select>
          <template v-else-if="isDateField(c)">
            <el-select
              :model-value="isDynamicTime(c.value) ? 'dynamic' : 'fixed'"
              size="small"
              style="width: 104px"
              @update:model-value="(m) => setTimeMode(c, m)"
            >
              <el-option label="固定日期" value="fixed" />
              <el-option label="动态时间" value="dynamic" />
            </el-select>
            <el-select
              v-if="isDynamicTime(c.value)"
              v-model="c.value"
              size="small"
              style="flex: 1; min-width: 130px"
            >
              <el-option v-for="o in DYNAMIC_DATE_OPTIONS" :key="o.value" :label="o.label" :value="o.value" />
            </el-select>
            <el-date-picker
              v-else
              v-model="c.value"
              :type="dateTypeOf(c)"
              :value-format="dateTypeOf(c) === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss'"
              size="small"
              placeholder="选择日期"
              style="flex: 1"
            />
          </template>
          <el-input-number
            v-else-if="isNumField(c)"
            v-model="c.value"
            size="small"
            controls-position="right"
            placeholder="数值"
            style="flex: 1"
          />
          <el-input v-else v-model="c.value" size="small" placeholder="输入值" style="flex: 1" />
        </template>
        <span class="grow" v-else />
        <el-button link size="small" :disabled="rule.when.conditions.length <= 1" @click="removeCondition(rule, ci)">
          <el-icon><Close /></el-icon>
        </el-button>
      </div>

      <div class="rb-line">
        <el-button link type="primary" size="small" @click="addCondition(rule)">
          <el-icon><Plus /></el-icon> 添加条件
        </el-button>
      </div>

      <div class="rb-line rb-then">
        <span class="rb-word">则</span>
        <el-select v-model="rule.action" size="small" style="width: 124px">
          <el-option v-for="a in RULE_ACTIONS" :key="a.value" :label="a.label" :value="a.value" />
        </el-select>
        <template v-if="ACTION_NEEDS_TARGET.has(rule.action)">
          <el-select v-model="rule.target" size="small" placeholder="本字段" clearable style="width: 128px">
            <el-option label="本字段（默认）" value="" />
            <el-option
              v-for="f in valueTargetFields"
              :key="f.name"
              :label="`${f.title}`"
              :value="f.name"
            />
          </el-select>
        </template>
        <template v-if="rule.action === 'setValue'">
          <el-input v-model="rule.value" size="small" placeholder="赋值内容，可用 {{字段名}}" style="flex: 1; min-width: 110px" />
        </template>
        <span v-if="rule.action === 'clear'" class="tiny muted">命中后把该字段清空</span>
      </div>
    </div>

    <el-button class="rb-add" @click="addRule">
      <el-icon><Plus /></el-icon> 添加联动规则
    </el-button>

    <el-collapse style="margin-top: 6px">
      <el-collapse-item name="adv">
        <template #title>
          <span class="tiny muted">高级：表达式模式（给程序员，可选）</span>
        </template>
        <div class="hint-box">
          表达式里可直接写同表字段名，例如 <code>level === 'A' &amp;&amp; amount &gt; 100000</code>。
          可视化规则和表达式可以同时使用，表达式优先级更高。
        </div>
        <el-form-item label="显示条件 visibleWhen">
          <el-input v-model="state.visibleWhen" placeholder="例如：level === 'A'" class="mono" size="small" />
        </el-form-item>
        <el-form-item label="必填条件 requiredWhen">
          <el-input v-model="state.requiredWhen" placeholder="例如：level === 'A'" class="mono" size="small" />
        </el-form-item>
        <el-form-item label="禁用条件 disabledWhen">
          <el-input v-model="state.disabledWhen" placeholder="例如：status === 'done'" class="mono" size="small" />
        </el-form-item>
        <el-form-item label="自动计算 computed">
          <el-input v-model="state.computed" placeholder="例如：amount * 0.13" class="mono" size="small" />
        </el-form-item>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>

<script setup>
import { reactive, computed, watch, nextTick } from 'vue'
import { OPERATORS, NO_VALUE_OPS, RULE_ACTIONS, ACTION_NEEDS_TARGET } from '../utils/rules.js'
import { DYNAMIC_DATE_OPTIONS, isDynamicTime } from '../utils/dateExpr.js'

const props = defineProps({
  modelValue: { type: Object, default: () => ({}) },
  fields: { type: Array, default: () => [] },
  selfField: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue'])

const state = reactive({
  logic: 'and',
  list: [],
  visibleWhen: '',
  requiredWhen: '',
  disabledWhen: '',
  computed: ''
})

let syncing = false
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function snapshot() {
  return JSON.parse(JSON.stringify(state))
}

function syncIn(v) {
  if (same(v || {}, snapshot())) return
  syncing = true
  const src = v || {}
  state.logic = src.logic || 'and'
  state.list = (Array.isArray(src.list) ? src.list : []).map((r) => ({
    when: {
      logic: r.when?.logic || 'and',
      conditions: (r.when?.conditions || []).map((c) => ({ ...c }))
    },
    action: r.action || 'require',
    target: r.target || '',
    value: r.value ?? ''
  }))
  state.visibleWhen = src.visibleWhen || ''
  state.requiredWhen = src.requiredWhen || ''
  state.disabledWhen = src.disabledWhen || ''
  state.computed = src.computed || ''
  nextTick(() => {
    syncing = false
  })
}

syncIn(props.modelValue)
watch(() => props.modelValue, (v) => syncIn(v), { deep: true })

watch(
  state,
  () => {
    if (syncing) return
    const next = JSON.parse(JSON.stringify(state))
    if (same(next, props.modelValue || {})) return
    emit('update:modelValue', next)
  },
  { deep: true }
)

const conditionFields = computed(() => props.fields.filter((f) => f.name !== props.selfField?.name))
const valueTargetFields = computed(() =>
  props.fields.filter((f) => !['image', 'file', 'json'].includes(f.type))
)

const fieldOf = (name) => props.fields.find((f) => f.name === name)
const isOptionField = (c) => ['select', 'multiselect'].includes(fieldOf(c.field)?.type)
const isBoolField = (c) => fieldOf(c.field)?.type === 'boolean'
const isDateField = (c) => ['date', 'datetime'].includes(fieldOf(c.field)?.type)
const dateTypeOf = (c) => (fieldOf(c.field)?.type === 'datetime' ? 'datetime' : 'date')

function setTimeMode(c, mode) {
  c.value = mode === 'dynamic' ? '{{today}}' : ''
}
const isNumField = (c) => ['number', 'money', 'percent', 'integer', 'rating'].includes(fieldOf(c.field)?.type)
const optsOf = (c) => fieldOf(c.field)?.options || []

function onFieldChange(c) {
  const f = fieldOf(c.field)
  c.op = 'eq'
  if (f?.type === 'boolean') c.value = true
  else if (['number', 'money', 'percent', 'integer', 'rating'].includes(f?.type)) c.value = 0
  else c.value = ''
}

function onOpChange(c) {
  if (NO_VALUE_OPS.has(c.op)) c.value = ''
}

function addRule() {
  state.list.push({
    when: { logic: 'and', conditions: [{ field: '', op: 'eq', value: '' }] },
    action: 'require',
    target: '',
    value: ''
  })
}

function removeRule(i) {
  state.list.splice(i, 1)
}

function addCondition(rule) {
  rule.when.conditions.push({ field: '', op: 'eq', value: '' })
}

function removeCondition(rule, i) {
  rule.when.conditions.splice(i, 1)
}
</script>

<style scoped>
.rb-empty {
  font-size: 12.5px; color: var(--text-3); background: var(--panel-2);
  border: 1px dashed var(--line-strong); border-radius: 9px; padding: 14px; line-height: 1.7;
}
.rb-rule { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; background: var(--panel); }
.rb-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.rb-index { font-size: 12px; font-weight: 600; color: var(--primary); }
.rb-line { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
.rb-word { font-size: 12px; color: var(--text-2); width: 22px; flex: 0 0 22px; }
.rb-then { background: var(--primary-soft); border-radius: 8px; padding: 8px 6px; }
.rb-add { width: 100%; border-style: dashed; }
</style>
