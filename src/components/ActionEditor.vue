<template>
  <el-dialog
    :model-value="modelValue"
    :title="isEdit ? '编辑操作按钮' : '添加操作按钮'"
    width="600px"
    destroy-on-close
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <el-form :model="form" label-position="top">
      <el-form-item label="从常用预设开始（可选）">
        <el-select
          :model-value="presetKey"
          placeholder="选择一个常用按钮，自动填好配置"
          clearable
          style="width: 100%"
          @update:model-value="applyPreset"
        >
          <el-option v-for="p in PRESETS" :key="p.key" :label="p.label" :value="p.key">
            <span>{{ p.label }}</span>
            <span class="tiny muted" style="float: right">{{ p.desc }}</span>
          </el-option>
        </el-select>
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
        <el-form-item label="按钮样式">
          <el-select v-model="form.style" style="width: 100%">
            <el-option label="默认" value="default" />
            <el-option label="主要 primary" value="primary" />
            <el-option label="成功 success" value="success" />
            <el-option label="警告 warning" value="warning" />
            <el-option label="危险 danger" value="danger" />
          </el-select>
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
    desc: '工具栏 · 可选模板',
    data: { title: '导出', type: 'export', scope: 'toolbar', style: 'default', icon: 'Download', confirm: '' }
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

const blank = () => ({ key: '', title: '', type: 'script', scope: 'toolbar', style: 'default', icon: '', confirm: '' })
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
.hint {
  background: #f6f9ff; border: 1px dashed #cfe0ff; color: #4a5f85;
  padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.8;
}
.hint code { background: #e9f0ff; padding: 1px 5px; border-radius: 4px; font-family: var(--mono); }
</style>
