<template>
  <el-drawer
    :model-value="modelValue"
    :title="isEdit ? `编辑字段 · ${form.title}` : '添加字段'"
    size="560px"
    destroy-on-close
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <el-form :model="form" label-position="top">
      <div class="form-grid">
        <el-form-item label="字段名称" required>
          <el-input v-model="form.title" placeholder="例如：客户名称" />
        </el-form-item>
        <el-form-item label="字段标识" required>
          <el-input
            v-model="form.name"
            placeholder="name"
            :disabled="isEdit || isAuto"
            class="mono"
          />
          <div v-if="isAuto" class="tiny muted" style="margin-top: 4px">
            系统自动字段固定使用系统列名，不可修改
          </div>
        </el-form-item>
      </div>

      <el-form-item required>
        <template #label>
          <span>字段类型</span>
          <span class="tiny muted" style="margin-left: 6px">共 {{ TYPE_GROUPS.reduce((n, g) => n + g.items.length, 0) }} 种</span>
        </template>
        <div class="type-groups">
          <div v-for="g in TYPE_GROUPS" :key="g.name" class="type-group">
            <div class="type-group-name">{{ g.name }}</div>
            <div class="type-cards">
              <div
                v-for="t in g.items"
                :key="t.value"
                class="type-card"
                :class="{ active: form.type === t.value }"
                @click="form.type = t.value"
              >
                <el-icon><component :is="t.icon" /></el-icon>
                <span>{{ t.label }}</span>
              </div>
            </div>
          </div>
        </div>
      </el-form-item>

      <div v-if="currentType" class="type-help">
        <div class="th-title">
          <el-icon><InfoFilled /></el-icon>
          {{ currentType.label }} · 适用：{{ currentType.usage }}
        </div>
        <div class="th-desc">{{ currentType.detail }}</div>
        <div class="th-eg mono">示例：{{ currentType.example }}</div>
      </div>

      <template v-if="form.type === 'relation'">
        <div class="form-grid">
          <el-form-item label="关联数据表" required>
            <el-select v-model="form.relation_target" placeholder="选择目标表" style="width: 100%">
              <el-option
                v-for="c in targetCollections"
                :key="c.name"
                :label="`${c.title}（${c.name}）`"
                :value="c.name"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="关联方式">
            <el-switch v-model="form.relation_multiple" active-text="多条" inactive-text="单条" />
          </el-form-item>
        </div>
      </template>

      <template v-if="form.type === 'lookup'">
        <div class="type-help" style="margin-bottom: 12px">
          <div class="th-title"><el-icon><MagicStick /></el-icon>自动取值怎么配</div>
          <div class="th-desc">
            先选「来源表」，再指定用本记录的哪个字段去匹配来源表的哪个字段（通常是 id），最后选要取来源表的哪个字段。
            保存记录时平台会自动查一次并把值写进来，表单里只读。
          </div>
        </div>
        <div class="form-grid">
          <el-form-item label="来源表" required>
            <el-select v-model="lookup.source" style="width: 100%" @change="onLookupSource">
              <el-option v-for="c in collections" :key="c.name" :label="`${c.title}（${c.name}）`" :value="c.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="取值字段" required>
            <el-select v-model="lookup.sourceField" style="width: 100%" placeholder="取来源表的哪个字段">
              <el-option v-for="f in sourceFields" :key="f.name" :label="f.title" :value="f.name" />
            </el-select>
          </el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="本记录用于匹配的字段" required>
            <el-select v-model="lookup.matchLocal" style="width: 100%" placeholder="一般是关联字段">
              <el-option
                v-for="f in localFields"
                :key="f.name"
                :label="`${f.title}${f.type === 'relation' ? '（关联）' : ''}`"
                :value="f.name"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="来源表被匹配的字段" required>
            <el-select v-model="lookup.matchTarget" style="width: 100%" placeholder="一般是 id">
              <el-option label="id（主键）" value="id" />
              <el-option v-for="f in sourceFields" :key="f.name" :label="f.title" :value="f.name" />
            </el-select>
          </el-form-item>
        </div>
      </template>

      <template v-if="form.type === 'select' || form.type === 'multiselect'">
        <el-form-item label="选项配置">
          <div style="width: 100%">
            <div v-for="(o, i) in form.options" :key="i" class="row" style="margin-bottom: 8px">
              <el-color-picker v-model="o.color" size="small" />
              <el-input v-model="o.label" placeholder="显示名称" style="flex: 1" />
              <el-input v-model="o.value" placeholder="存储值" style="flex: 1" class="mono" />
              <el-button text type="danger" @click="form.options.splice(i, 1)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <el-button size="small" @click="addOption"><el-icon><Plus /></el-icon> 添加选项</el-button>
          </div>
        </el-form-item>
      </template>

      <div class="form-grid">
        <el-form-item label="默认值">
          <el-select v-if="form.type === 'boolean'" v-model="form.default_value" style="width: 100%">
            <el-option label="是（true）" value="true" />
            <el-option label="否（false）" value="false" />
          </el-select>
          <el-select
            v-else-if="form.type === 'select'"
            v-model="form.default_value"
            clearable
            placeholder="不设置"
            style="width: 100%"
          >
            <el-option v-for="o in form.options" :key="o.value" :label="o.label" :value="o.value" />
          </el-select>
          <el-input v-else v-model="form.default_value" placeholder="不设置" />
        </el-form-item>
        <el-form-item label="占位提示">
          <el-input v-model="form.placeholder" placeholder="请输入…" />
        </el-form-item>
      </div>

      <template v-if="form.type === 'auto_number'">
        <div class="type-help" style="margin-bottom: 12px">
          <div class="th-title"><el-icon><Ticket /></el-icon>自动编号规则</div>
          <div class="th-desc">
            新增记录时按「前缀 - 日期 - 序号」自动生成，表单里只读；现有编号不会被改写。
          </div>
        </div>
        <div class="number-preview">
          <span class="tiny muted">下一张单号长这样</span>
          <code class="mono">{{ numberExample }}</code>
        </div>
        <div class="form-grid">
          <el-form-item label="前缀">
            <el-input v-model="numberCfg.prefix" placeholder="例如 HT、CG、WL" maxlength="12" clearable />
            <div class="tiny muted" style="margin-top: 4px">只允许字母、数字、下划线，自动转大写</div>
          </el-form-item>
          <el-form-item label="序号位数">
            <el-input-number v-model="numberCfg.digits" :min="1" :max="10" controls-position="right" />
            <div class="tiny muted" style="margin-top: 4px">不足补 0：3 位 → 001；4 位 → 0001</div>
          </el-form-item>
        </div>
        <el-form-item label="日期段">
          <el-select v-model="numberCfg.dateMode" style="width: 100%">
            <el-option label="含年月日（20261211）" value="yyyymmdd" />
            <el-option label="含年月（202612）" value="yyyymm" />
            <el-option label="只含年（2026）" value="yyyy" />
            <el-option label="不含日期（全程连续编号）" value="none" />
          </el-select>
          <div class="tiny muted" style="margin-top: 4px">
            选了日期段，序号会在该周期内从 1 重新计；不含日期则一直往上加
          </div>
        </el-form-item>
      </template>

      <div v-if="!isAuto" class="row" style="gap: 24px; margin: 4px 0 18px">
        <el-checkbox v-model="form.required">必填字段</el-checkbox>
        <el-checkbox v-model="form.unique_flag" :disabled="['image', 'file', 'json', 'text'].includes(form.type)">
          值唯一
        </el-checkbox>
      </div>

      <el-divider v-if="!isAuto" content-position="left">
        <span class="tiny" style="color: var(--text-2)">
          <el-icon style="vertical-align: -2px"><MagicStick /></el-icon> 联动规则
        </span>
      </el-divider>
      <div class="tiny muted" style="margin-bottom: 10px">
        不用写代码：选择「当什么情况」→「做什么」。例如：当客户等级等于 A 类重点时，本字段设为必填。
      </div>
      <RuleBuilder
        v-if="!isAuto"
        v-model="rulesForm"
        :fields="allFields"
        :self-field="{ name: form.name, type: form.type, title: form.title }"
      />
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="saving" @click="save">{{ isEdit ? '保存' : '添加' }}</el-button>
    </template>
  </el-drawer>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api.js'
import RuleBuilder from './RuleBuilder.vue'
import { TYPE_GROUPS, TYPE_MAP } from '../utils/fieldTypes.js'

const props = defineProps({
  modelValue: Boolean,
  collection: { type: Object, default: null },
  field: { type: Object, default: null },
  collections: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const saving = ref(false)
const blank = () => ({
  name: '',
  title: '',
  type: 'string',
  required: false,
  unique_flag: false,
  default_value: '',
  placeholder: '',
  options: [],
  relation_target: '',
  relation_multiple: false
})
const form = reactive(blank())
const rulesForm = ref({ list: [], visibleWhen: '', requiredWhen: '', disabledWhen: '', computed: '' })
const lookup = reactive({ source: '', matchLocal: '', matchTarget: 'id', sourceField: '' })
const numberCfg = reactive({ prefix: 'NO', digits: 4, dateMode: 'yyyymmdd' })

const numberExample = computed(() => {
  const prefix = (numberCfg.prefix || 'NO').toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'NO'
  const digits = Math.min(Math.max(Number(numberCfg.digits) || 4, 1), 10)
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const datePart =
    numberCfg.dateMode === 'none'
      ? ''
      : numberCfg.dateMode === 'yyyy'
        ? String(d.getFullYear())
        : numberCfg.dateMode === 'yyyymm'
          ? `${d.getFullYear()}${p(d.getMonth() + 1)}`
          : `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
  return `${prefix}-${datePart ? datePart + '-' : ''}${'1'.padStart(digits, '0')}`
})
const sourceFields = ref([])

const isEdit = computed(() => !!props.field?.id)
const isAuto = computed(() => !!TYPE_MAP[form.type]?.auto)
const currentType = computed(() => TYPE_MAP[form.type])
const localFields = computed(() => (props.collection?.fields || []).filter((f) => f.name !== form.name))
const targetCollections = computed(() => props.collections.filter((c) => c.name !== props.collection?.name))
const allFields = computed(() => props.collection?.fields || [])

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return
    Object.assign(form, blank())
    numberCfg.prefix = 'NO'
    numberCfg.digits = 4
    numberCfg.dateMode = 'yyyymmdd'
    Object.assign(lookup, { source: '', matchLocal: '', matchTarget: 'id', sourceField: '' })
    const f = props.field
    if (f) {
      Object.assign(form, {
        name: f.name,
        title: f.title,
        type: f.type,
        required: !!f.required,
        unique_flag: !!f.unique_flag,
        default_value: f.default_value ?? '',
        placeholder: f.placeholder || '',
        options: (f.options || []).map((o) => ({ ...o })),
        relation_target: f.relation_target || '',
        relation_multiple: !!f.relation_multiple
      })
      if (f.type === 'auto_number') {
        const cfg = f.config || {}
        numberCfg.prefix = cfg.prefix || 'NO'
        numberCfg.digits = Number(cfg.digits) || 4
        numberCfg.dateMode = cfg.dateMode || 'yyyymmdd'
      }
      if (f.type === 'lookup') {
        const cfg = f.config || {}
        Object.assign(lookup, {
          source: cfg.source || '',
          matchLocal: cfg.matchLocal || '',
          matchTarget: cfg.matchTarget || 'id',
          sourceField: cfg.sourceField || ''
        })
        if (cfg.source) loadSourceFields(cfg.source)
      }
      rulesForm.value = JSON.parse(
        JSON.stringify({
          list: f.rules?.list || [],
          visibleWhen: f.rules?.visibleWhen || '',
          requiredWhen: f.rules?.requiredWhen || '',
          disabledWhen: f.rules?.disabledWhen || '',
          computed: f.rules?.computed || ''
        })
      )
    } else {
      rulesForm.value = { list: [], visibleWhen: '', requiredWhen: '', disabledWhen: '', computed: '' }
    }
  }
)

watch(
  () => form.type,
  (t) => {
    const meta = TYPE_MAP[t]
    if (meta?.auto) {
      form.name = t
      if (!form.title || Object.values(TYPE_MAP).some((x) => x.label === form.title)) form.title = meta.label
    }
  }
)

async function loadSourceFields(name) {
  if (!name) {
    sourceFields.value = []
    return
  }
  try {
    sourceFields.value = await api.fields(name)
  } catch {
    sourceFields.value = []
  }
}

function onLookupSource(name) {
  lookup.sourceField = ''
  lookup.matchTarget = 'id'
  loadSourceFields(name)
}

function addOption() {
  const i = form.options.length + 1
  form.options.push({ label: `选项${i}`, value: `opt${i}`, color: '#3b6cf6' })
}

async function save() {
  if (!form.title.trim()) return ElMessage.warning('请填写字段名称')
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(form.name)) return ElMessage.warning('字段标识需小写字母开头，2-40 位')
  if (form.type === 'relation' && !form.relation_target) return ElMessage.warning('请选择关联数据表')
  const r = rulesForm.value || {}
  const rules = {}
  if ((r.list || []).length) rules.list = r.list.filter((x) => x.when?.conditions?.every((c) => c.field))
  for (const k of ['visibleWhen', 'requiredWhen', 'disabledWhen', 'computed']) {
    if (r[k] && r[k].trim()) rules[k] = r[k].trim()
  }
  if (form.type === 'auto_number') {
    const prefix = String(numberCfg.prefix || 'NO').trim().toUpperCase()
    if (!/^[A-Z0-9_-]{1,12}$/.test(prefix)) {
      return ElMessage.warning('前缀只能用字母、数字、下划线，1–12 位')
    }
    form.config = {
      prefix,
      digits: Math.min(Math.max(Number(numberCfg.digits) || 4, 1), 10),
      dateMode: numberCfg.dateMode || 'yyyymmdd'
    }
  }
  if (form.type === 'lookup') {
    if (!lookup.source || !lookup.matchLocal || !lookup.matchTarget || !lookup.sourceField) {
      return ElMessage.warning('请把自动取值的来源表、匹配字段与取值字段都配上')
    }
    form.config = { ...lookup }
  }
  const payload = { ...form, rules, config: form.config || {} }
  saving.value = true
  try {
    if (isEdit.value) {
      await api.updateField(props.collection.name, props.field.name, payload)
      ElMessage.success('字段已更新')
    } else {
      await api.createField(props.collection.name, payload)
      ElMessage.success('字段已添加，物理表结构已同步')
    }
    emit('saved')
    emit('update:modelValue', false)
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.number-preview {
  display: flex; align-items: center; gap: 10px;
  margin: 2px 0 14px; padding: 10px 12px; border-radius: 9px;
  background: var(--panel-2); border: 1px dashed var(--line-strong);
}
.number-preview code { font-size: 13.5px; color: var(--primary); font-weight: 600; letter-spacing: .5px; }
.type-groups {
  width: 100%;
  max-height: 360px;
  overflow-y: auto;
  padding-right: 4px;
}
.type-group { margin-bottom: 10px; }
.type-group-name { font-size: 11px; color: var(--text-3); letter-spacing: 1px; margin-bottom: 6px; }
.type-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; }
.type-card {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 8px 6px;
  border: 1px solid var(--line);
  border-radius: 8px;
  cursor: pointer;
  background: var(--panel-2);
  font-size: 12px;
  color: var(--text-2);
  transition: all 0.15s;
}
.type-card:hover { border-color: var(--line-strong); }
.type-card.active { border-color: var(--primary); background: var(--primary-soft); color: var(--primary); font-weight: 600; }
.type-card .el-icon { font-size: 14px; }
.type-help {
  background: var(--primary-soft);
  border: 1px solid var(--primary-line);
  border-radius: 10px;
  padding: 11px 13px;
  margin-bottom: 16px;
}
.th-title { font-size: 12.5px; font-weight: 600; color: var(--primary); display: flex; align-items: center; gap: 5px; }
.th-desc { font-size: 12px; color: var(--text-2); line-height: 1.7; margin: 6px 0 4px; }
.th-eg { font-size: 11.5px; color: var(--text-3); }
</style>
