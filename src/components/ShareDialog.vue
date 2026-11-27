<template>
  <el-dialog
    :model-value="modelValue"
    title="分享页面（只读）"
    width="520px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="tiny muted" style="line-height: 1.8; margin-bottom: 14px">
      分享出去的链接只能<b>浏览和查询</b>数据：不能新建、编辑、删除，也看不到设计与配置入口。
    </div>

    <template v-if="!created">
      <div class="panel-row" style="justify-content: flex-start; gap: 10px">
        <span>有效期</span>
        <el-radio-group v-model="hours">
          <el-radio-button :value="1">1 小时</el-radio-button>
          <el-radio-button :value="24">1 天</el-radio-button>
          <el-radio-button :value="168">7 天</el-radio-button>
          <el-radio-button :value="0">永久</el-radio-button>
        </el-radio-group>
      </div>
      <div v-if="page" class="tiny muted" style="margin-top: 10px">页面：{{ page.title }}（{{ page.blocks?.length || 0 }} 个区块）</div>
    </template>

    <template v-else>
      <el-alert type="success" :closable="false" show-icon :title="`链接已生成，${hours === 0 ? '长期有效' : '有效期 ' + hours + ' 小时'}`" />
      <el-input v-model="url" readonly style="margin-top: 12px">
        <template #append>
          <el-button @click="copy">复制</el-button>
        </template>
      </el-input>
      <div class="tiny muted" style="margin-top: 8px">可以直接发给客户或同事，无需登录。</div>
    </template>

    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">关闭</el-button>
      <el-button v-if="!created" type="primary" :loading="loading" @click="create">生成链接</el-button>
      <el-button v-else type="primary" @click="open">打开链接</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api.js'

const props = defineProps({
  modelValue: Boolean,
  page: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue'])

const hours = ref(24)
const loading = ref(false)
const created = ref(false)
const url = ref('')

watch(
  () => props.modelValue,
  (v) => {
    if (v) {
      created.value = false
      url.value = ''
    }
  }
)

async function create() {
  if (!props.page?.id) return
  loading.value = true
  try {
    const res = await api.createShare({ page_id: props.page.id, hours: hours.value })
    url.value = location.origin + res.url
    created.value = true
    ElMessage.success('分享链接已生成')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    loading.value = false
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    ElMessage.success('已复制')
  } catch {
    ElMessage.info(url.value)
  }
}

function open() {
  window.open(url.value, '_blank')
}
</script>
