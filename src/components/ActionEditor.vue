<template>
  <el-dialog
    :model-value="modelValue"
    :title="isEdit ? '编辑操作按钮' : '添加操作按钮'"
    width="600px"
    destroy-on-close
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <el-form :model="form" label-position="top">
      <div class="btn-preview">
        <div class="tiny muted" style="margin-bottom: 6px">效果预览（按钮会长成这样）</div>
        <button type="button" class="pv-btn" :style="previewStyle">
          <el-icon v-if="form.icon" style="margin-right: 4px"><component :is="form.icon" /></el-icon>
          {{ form.title || '按钮文字' }}
        </button>
      </div>

      <el-form-item label="从常用预设开始（点一下就填好）">
        <div class="preset-grid">
          <button
            v-for="p in PRESETS"
            :key="p.key"
            type="button"
            class="preset-card"
            :class="{ active: presetKey === p.key }"
            @click="applyPreset(p.key)"
          >
            <el-icon class="pc-icon"><component :is="p.data.icon || 'Pointer'" /></el-icon>
            <span class="pc-title">{{ p.label }}</span>
            <span class="pc-desc">{{ p.desc }}</span>
          </button>
        </div>
      </el-form-item>

      <div class="form-grid">
        <el-form-item label="按钮文字" required>
          <el-input v-model="form.title" placeholder="例如：批量审核" @input="autoKey" />
        </el-form-item>
        <el-form-item label="动作类型" required>
          <el-select v-model="form.type" style="width: 100%">
            <el-option v-for="t in actionTypes" :key="t.value" :label="t.label" :value="t.value" />
          </el-select>
        </el-form-item>
      </div>

      <div class="form-grid">
        <el-form-item label="按钮位置">
          <el-radio-group v-model="form.scope">
            <el-radio-button value="toolbar">工具栏</el-radio-button>
            <el-radio-button value="row">行内</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="按钮外观（选一种，或自己配色）">
          <div class="style-row">
            <button
              v-for="s2 in styleOptions"
              :key="s2.value"
              type="button"
              class="style-chip"
              :class="[`chip-${s2.value}`, { active: !form.color && form.style === s2.value }]"
              @click="pickStyle(s2.value)"
            >
              {{ s2.label }}
            </button>
            <span class="tiny muted" style="align-self: center; margin: 0 4px">或</span>
            <el-color-picker v-model="form.color" :predefine="presetColors" size="small" @change="onPickColor" />
            <el-button v-if="form.color" link size="small" @click="form.color = ''">恢复</el-button>
          </div>
          <div class="tiny muted" style="margin-top: 4px">
            点色块是预设外观；自己调色则以调的颜色为准（实心按钮、白字）。
          </div>
        </el-form-item>
      </div>

      <div class="form-grid">
        <el-form-item label="图标">
          <el-select v-model="form.icon" clearable placeholder="不设置" style="width: 100%">
            <el-option v-for="i in icons" :key="i" :label="i" :value="i">
              <el-icon style="margin-right: 6px"><component :is="i" /></el-icon>{{ i }}
            </el-option>
          </el-select>
        </el-form-item>
        <el-form-item label="标识 key">
          <el-input v-model="form.key" class="mono" placeholder="batch_approve" />
        </el-form-item>
      </div>

      <el-form-item label="二次确认提示">
        <el-input v-model="form.confirm" placeholder="留空表示不弹确认框，例如：确定要提交审核吗？" />
      </el-form-item>

      <template v-if="form.type === 'script'">
        <el-form-item label="脚本（服务端执行）">
          <el-input
            v-model="scriptCode"
            type="textarea"
            :rows="11"
            class="code-area"
            placeholder="// 可用变量：ids、recordId、payload、db、message()"
          />
        </el-form-item>
        <div class="row" style="justify-content: space-between; margin: -6px 0 10px">
          <span class="tiny muted">message() 的内容会以提示条展示；return 的值默认不打扰用户</span>
          <el-switch v-model="showResult" active-text="弹窗显示返回值" size="small" />
        </div>
        <div class="hint">
          <b>可用上下文：</b><code>ids</code> 选中记录 ID 数组、<code>recordId</code> 行内操作记录 ID、
          <code>db.query(sql, params)</code>、<code>db.run(sql, params)</code>、
          <code>db.insert(collection, obj)</code>、<code>message(text)</code>，支持 <code>await</code>。
          <div style="margin-top: 6px">
            示例：<code>for (const id of ids) { db.run('UPDATE t_customer SET level = ? WHERE id = ?', ['A', id]) }</code>
          </div>
        </div>
      </template>

      <template v-if="form.type === 'request'">
        <div class="form-grid">
          <el-form-item label="请求方法">
            <el-select v-model="req.method" style="width: 100%">
              <el-option label="POST" value="POST" />
              <el-option label="GET" value="GET" />
              <el-option label="PUT" value="PUT" />
            </el-select>
          </el-form-item>
          <el-form-item label="成功提示">
            <el-input v-model="req.successMessage" placeholder="操作已完成" />
          </el-form-item>
        </div>
        <el-form-item label="请求地址">
          <el-input v-model="req.url" placeholder="https://example.com/api/hook" class="mono" />
        </el-form-item>
        <div class="hint">请求体将携带 <code>{ ids, payload }</code>，可作为外部系统对接入口。</div>
      </template>

      <template v-if="['noop'].includes(form.type)">
        <div class="hint">占位按钮，点击后仅提示成功，适合先占位再补逻辑。</div>
      </template>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" @click="save">确定</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, reactive, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'

const props = defineProps({
  modelValue: Boolean,
  action: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'save'])

const presetKey = ref('')

const PRESETS = [
  {
    key: 'create',
    label: '新建',
    desc: '工具栏 · 打开空白表单',
    data: { title: '新建', type: 'create', scope: 'toolbar', style: 'primary', icon: 'Plus', confirm: '' }
  },
  {
    key: 'edit',
    label: '编辑',
    desc: '行内 · 打开表单',
    data: { title: '编辑', type: 'edit', scope: 'row', style: 'primary', icon: '', confirm: '' }
  },
  {
    key: 'delete',
    label: '删除',
    desc: '行内 · 二次确认',
    data: { title: '删除', type: 'delete', scope: 'row', style: 'danger', icon: '', confirm: '确定删除该记录？' }
  },
  {
    key: 'bulkDelete',
    label: '批量删除',
    desc: '工具栏 · 删除选中',
    data: { title: '批量删除', type: 'bulkDelete', scope: 'toolbar', style: 'default', icon: 'Delete', confirm: '确定删除选中的记录？' }
  },
  {
    key: 'export',
    label: '导出',
    desc: '工具栏 · 导出 Excel / CSV',
    data: { title: '导出', type: 'export', scope: 'toolbar', style: 'default', icon: 'Download', confirm: '' }
  },
  {
    key: 'print',
    label: '打印',
    desc: '工具栏 · 按版式出 PDF / 打印',
    data: { title: '打印', type: 'print', scope: 'toolbar', style: 'default', icon: 'Printer', confirm: '' }
  },
  {
    key: 'refresh',
    label: '刷新',
    desc: '工具栏 · 重新加载',
    data: { title: '刷新', type: 'refresh', scope: 'toolbar', style: 'default', icon: 'Refresh', confirm: '' }
  },
  {
    key: 'approve',
    label: '提交审核',
    desc: '工具栏 · 批量改状态（脚本）',
    data: {
      title: '提交审核',
      type: 'script',
      scope: 'toolbar',
      style: 'success',
      icon: 'Check',
      confirm: '确定把选中的记录提交审核？',
      script: `if (!ids.length) throw new Error('请先选择记录')
for (const id of ids) {
  await db.run('UPDATE 表名 SET 状态字段 = ? WHERE id = ?', ['待审核', id])
}
message('已提交 ' + ids.length + ' 条')
return { affected: ids.length }`
    }
  },
  {
    key: 'done',
    label: '标记完成',
    desc: '行内 · 单条改状态（脚本）',
    data: {
      title: '标记完成',
      type: 'script',
      scope: 'row',
      style: 'default',
      icon: 'Select',
      confirm: '',
      script: `await db.run('UPDATE 表名 SET 状态字段 = ? WHERE id = ?', ['已完成', recordId])
message('已标记完成')`
    }
  },
  {
    key: 'noop',
    label: '占位按钮',
    desc: '先占位，后补逻辑',
    data: { title: '按钮', type: 'noop', scope: 'toolbar', style: 'default', icon: '', confirm: '' }
  }
]

function pickStyle(v) {
  form.style = v
  form.color = ''
}

function onPickColor(v) {
  if (!v) return
  form.style = 'primary'
}

function applyPreset(key) {
  presetKey.value = key
  const preset = PRESETS.find((p) => p.key === key)
  if (!preset) return
  Object.assign(form, {
    key: '',
    title: preset.data.title,
    type: preset.data.type,
    scope: preset.data.scope,
    style: preset.data.style,
    icon: preset.data.icon,
    confirm: preset.data.confirm
  })
  scriptCode.value = preset.data.script || ''
  showResult.value = false
}

const styleOptions = [
  { value: 'default', label: '普通' },
  { value: 'primary', label: '主要' },
  { value: 'success', label: '成功' },
  { value: 'warning', label: '警告' },
  { value: 'danger', label: '危险' }
]

const STYLE_COLOR = { primary: '#2d7ff9', success: '#22a06b', warning: '#e6a23c', danger: '#d64545', default: '#8b95a7' }

/** 预览按钮的实际样子：选的颜色优先，否则按样式给个代表色 */
const previewStyle = computed(() => {
  const base = form.color || (form.style === 'default' ? '' : STYLE_COLOR[form.style])
  if (!base) return { borderColor: 'var(--line)', color: 'var(--text-2)', background: 'transparent' }
  return { background: base, borderColor: base, color: '#fff' }
})

const icons = ['Plus', 'Edit', 'Delete', 'Download', 'Refresh', 'Star', 'Check', 'Upload', 'Setting', 'Promotion', 'Printer', 'Search', 'Select']
const actionTypes = [
  { value: 'create', label: '新建记录（打开表单）' },
  { value: 'edit', label: '编辑记录（打开表单）' },
  { value: 'delete', label: '删除记录' },
  { value: 'bulkDelete', label: '批量删除选中' },
  { value: 'export', label: '导出 CSV' },
  { value: 'refresh', label: '刷新数据' },
  { value: 'script', label: '执行脚本（自定义操作）' },
  { value: 'request', label: '调用外部接口' },
  { value: 'noop', label: '占位按钮' }
]

const blank = () => ({ key: '', title: '', type: 'script', scope: 'toolbar', style: 'default', icon: '', confirm: '', color: '' })
const presetColors = ['#2f6f8f', '#1f7a5a', '#b8860b', '#c0392b', '#6a4f9f', '#2d7ff9', '#e6a23c']
const form = reactive(blank())
const scriptCode = ref('')
const showResult = ref(false)
const req = reactive({ url: '', method: 'POST', successMessage: '' })

const isEdit = computed(() => !!props.action?.key)

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return
    Object.assign(form, blank())
    presetKey.value = ''
    scriptCode.value = ''
    showResult.value = false
    Object.assign(req, { url: '', method: 'POST', successMessage: '' })
    if (props.action) {
      Object.assign(form, props.action)
      const cfg = props.action.config || {}
      if (props.action.type === 'script') {
        scriptCode.value = cfg.code || ''
        showResult.value = !!cfg.showResult
      }
      if (props.action.type === 'request') {
        Object.assign(req, {
          url: cfg.url || '',
          method: cfg.method || 'POST',
          successMessage: cfg.successMessage || ''
        })
      }
    }
  }
)

const autoKey = () => {
  if (!form.key && form.title) form.key = 'a_' + Math.random().toString(36).slice(2, 7)
}

function save() {
  if (!form.title.trim()) return ElMessage.warning('请填写按钮文字')
  const action = {
    key: form.key || 'a_' + Math.random().toString(36).slice(2, 7),
    title: form.title.trim(),
    type: form.type,
    scope: form.scope,
    style: form.style,
    icon: form.icon || '',
    confirm: form.confirm || ''
  }
  if (form.type === 'script') action.config = { code: scriptCode.value, showResult: showResult.value }
  if (form.type === 'request') action.config = { ...req }
  emit('save', action)
  emit('update:modelValue', false)
}
</script>

<style scoped>
.btn-preview { background: var(--panel-2); border: 1px dashed var(--line); border-radius: 10px; padding: 10px 12px; margin-bottom: 14px; }
.pv-btn { display: inline-flex; align-items: center; border: 1px solid var(--line); background: transparent; color: var(--text-2); border-radius: 8px; padding: 6px 14px; font-size: 12.5px; cursor: default; }
.preset-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; }
.preset-card {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left;
  padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--panel);
  cursor: pointer; transition: all .15s; line-height: 1.35;
}
.preset-card:hover { border-color: var(--primary); background: var(--primary-soft); }
.preset-card.active { border-color: var(--primary); box-shadow: 0 0 0 2px var(--primary-soft); }
.pc-icon { color: var(--text-3); font-size: 14px; }
.pc-title { font-size: 12.5px; font-weight: 550; color: var(--text-1); }
.pc-desc { font-size: 10.5px; color: var(--text-3); }
.style-row { display: flex; gap: 6px; flex-wrap: wrap; width: 100%; }
.style-chip { border: 1px solid var(--line); background: var(--panel); color: var(--text-2); border-radius: 7px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
.chip-primary { border-color: #2d7ff9; color: #2d7ff9; }
.chip-success { border-color: #22a06b; color: #22a06b; }
.chip-warning { border-color: #e6a23c; color: #e6a23c; }
.chip-danger { border-color: #d64545; color: #d64545; }
.style-chip.active { background: var(--primary); border-color: var(--primary); color: #fff; }
.chip-primary.active { background: #2d7ff9; border-color: #2d7ff9; }
.chip-success.active { background: #22a06b; border-color: #22a06b; }
.chip-warning.active { background: #e6a23c; border-color: #e6a23c; }
.chip-danger.active { background: #d64545; border-color: #d64545; }

.hint {
  background: #f6f9ff; border: 1px dashed #cfe0ff; color: #4a5f85;
  padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.8;
}
.hint code { background: #e9f0ff; padding: 1px 5px; border-radius: 4px; font-family: var(--mono); }
</style>
