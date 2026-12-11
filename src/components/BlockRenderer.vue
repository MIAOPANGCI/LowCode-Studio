<template>
  <!-- 表格区块 -->
  <div v-if="block.type === 'table'" class="card" style="overflow: hidden">
    <SchemaTable
      :name="block.collection_name"
      :config="cfg"
      :block-title="block.title"
      :page-id="block.page_id"
      :block-id="block.id"
    />
  </div>

  <!-- 表单区块 -->
  <div v-else-if="block.type === 'form'" class="card">
    <div class="card-head">
      <div class="card-title">{{ block.title || '新建记录' }}</div>
      <span class="card-sub">{{ collectionTitle }}</span>
    </div>
    <div class="card-body">
      <el-empty v-if="!fields.length" description="请先选择数据表并配置表单字段" :image-size="70" />
      <template v-else>
        <SchemaForm
          ref="formRef"
          :fields="formFields"
          v-model="model"
          :cols="Number(cfg.formLayout?.columns) || 2"
          :layout="cfg.formLayout || null"
        />
        <div class="row" style="justify-content: flex-end">
          <el-button @click="reset">重置</el-button>
          <el-button type="primary" :loading="saving" @click="submit">提交</el-button>
        </div>
      </template>
    </div>
  </div>

  <!-- 说明区块 -->
  <div v-else-if="block.type === 'markdown'" class="card">
    <div class="card-head" v-if="block.title">
      <div class="card-title">{{ block.title }}</div>
    </div>
    <div class="card-body">
      <div class="rich-text" v-html="rendered" />
    </div>
  </div>

  <div v-else class="card">
    <div class="card-body muted">未知区块类型：{{ block.type }}</div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { ElMessage } from 'element-plus'
import SchemaTable from './SchemaTable.vue'
import SchemaForm from './SchemaForm.vue'
import api from '../api.js'

const props = defineProps({
  block: { type: Object, required: true }
})

const cfg = computed(() => props.block.config || {})
const fields = ref([])
const collectionTitle = ref('')
const model = ref({})
const formRef = ref()
const saving = ref(false)

const formFields = computed(() => {
  const pick = cfg.value.formFields
  if (Array.isArray(pick) && pick.length) {
    return pick.map((n) => fields.value.find((f) => f.name === n)).filter(Boolean)
  }
  return fields.value
})

async function loadFields() {
  if (!props.block.collection_name) {
    fields.value = []
    return
  }
  fields.value = await api.fields(props.block.collection_name)
  const col = await api.collection(props.block.collection_name).catch(() => null)
  collectionTitle.value = col?.title || props.block.collection_name
}

async function submit() {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  saving.value = true
  try {
    await api.createRecord(props.block.collection_name, model.value, {
      pageId: props.block.page_id,
      blockId: props.block.id,
      action: 'create'
    })
    ElMessage.success('提交成功')
    reset()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    saving.value = false
  }
}

function reset() {
  model.value = {}
  formRef.value?.clearValidate()
}

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const rendered = computed(() => {
  const text = cfg.value.content || ''
  return escapeHtml(text)
    .replace(/^### (.*)$/gm, '<h4>$1</h4>')
    .replace(/^## (.*)$/gm, '<h3>$1</h3>')
    .replace(/^# (.*)$/gm, '<h2>$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^- (.*)$/gm, '<li>$1</li>')
    .replace(/\n/g, '<br/>')
})

onMounted(loadFields)
watch(() => props.block.collection_name, loadFields)
</script>

<style scoped>
.rich-text { line-height: 1.85; font-size: 13.5px; color: #3d485b; }
.rich-text :deep(h2) { font-size: 17px; margin: 6px 0 10px; }
.rich-text :deep(h3) { font-size: 15px; margin: 6px 0 8px; }
.rich-text :deep(code) { background: #f2f5fa; padding: 1px 5px; border-radius: 4px; font-family: var(--mono); font-size: 12px; }
.rich-text :deep(li) { margin-left: 18px; }
</style>
