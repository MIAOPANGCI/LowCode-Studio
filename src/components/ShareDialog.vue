<template>
  <el-dialog
    :model-value="modelValue"
    title="分享页面（只读）"
    width="540px"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="tiny muted" style="line-height: 1.8; margin-bottom: 14px">
      分享出去的链接只能<b>浏览和查询</b>：不能新建、编辑、删除，也看不到设计与配置入口。删除或停用后，已打开的页面会在 10 秒内提示失效。
    </div>

    <template v-if="!created">
      <div class="tiny" style="color: var(--text-2); margin-bottom: 8px">有效期</div>
      <ExpiryPicker v-model="expiry" />
      <div v-if="page" class="tiny muted" style="margin-top: 12px">
        页面：{{ page.title }}（{{ page.blocks?.length || 0 }} 个区块）
      </div>
    </template>

    <template v-else>
      <el-alert
        type="success"
        :closable="false"
        show-icon
        :title="expiryText"
      />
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
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api.js'
import ExpiryPicker from './ExpiryPicker.vue'

const props = defineProps({
  modelValue: Boolean,
  page: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue'])

const expiry = ref({ hours: 24, expiresAt: '' })
const loading = ref(false)
const created = ref(false)
const url = ref('')
const expiryText = ref('')

const computedExpiry = computed(() => {
  if (expiry.value.expiresAt) return `有效期至 ${expiry.value.expiresAt}`
  if (expiry.value.hours === 0) return '链接长期有效'
  const h = Number(expiry.value.hours)
  return `有效期 ${h >= 24 ? h / 24 + ' 天' : h + ' 小时'}`
})

watch(
  () => props.modelValue,
  (v) => {
    if (v) {
      created.value = false
      url.value = ''
      expiry.value = { hours: 24, expiresAt: '' }
    }
  }
)

async function create() {
  if (!props.page?.id) return
  if (expiry.value.expiresAt) {
    if (new Date(expiry.value.expiresAt.replace(' ', 'T')).getTime() < Date.now()) {
      return ElMessage.warning('到期时间必须晚于现在')
    }
  }
  loading.value = true
  try {
    const payload = { page_id: props.page.id }
    if (expiry.value.expiresAt) payload.expires_at = expiry.value.expiresAt
    else payload.hours = Number(expiry.value.hours)
    const res = await api.createShare(payload)
    url.value = location.origin + res.url
    expiryText.value = computedExpiry.value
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
