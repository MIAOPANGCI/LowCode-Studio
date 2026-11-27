<template>
  <div class="expiry">
    <el-radio-group :model-value="preset" size="small" @update:model-value="onPreset">
      <el-radio-button value="1">1 小时</el-radio-button>
      <el-radio-button value="24">1 天</el-radio-button>
      <el-radio-button value="168">7 天</el-radio-button>
      <el-radio-button value="720">30 天</el-radio-button>
      <el-radio-button value="0">永久</el-radio-button>
      <el-radio-button value="custom">自定义</el-radio-button>
    </el-radio-group>
    <el-date-picker
      v-if="preset === 'custom'"
      v-model="customAt"
      type="datetime"
      value-format="YYYY-MM-DD HH:mm:ss"
      placeholder="选择到期时间"
      size="small"
      style="width: 210px; margin-top: 10px"
      :disabled-date="(d) => d.getTime() < Date.now() - 86400000"
      @change="onCustom"
    />
    <div v-if="hint" class="tiny muted" style="margin-top: 8px">{{ hint }}</div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Object, default: () => ({ hours: 24, expiresAt: '' }) }
})
const emit = defineEmits(['update:modelValue'])

const preset = ref('24')
const customAt = ref('')
const hint = ref('')

const onPreset = (v) => {
  preset.value = v
  if (v === 'custom') {
    hint.value = '选择一个具体的到期时间，到期后链接立即失效'
    emit('update:modelValue', { hours: null, expiresAt: customAt.value })
    return
  }
  hint.value = Number(v) === 0 ? '链接长期有效，随时可以手动停用或删除' : `从创建时起 ${Number(v) >= 24 ? Number(v) / 24 + ' 天' : v + ' 小时'}后失效`
  emit('update:modelValue', { hours: Number(v), expiresAt: '' })
}

const onCustom = (v) => {
  emit('update:modelValue', { hours: null, expiresAt: v || '' })
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return
    if (v.expiresAt) {
      preset.value = 'custom'
      customAt.value = v.expiresAt
    } else if (v.hours !== null && v.hours !== undefined) {
      preset.value = String(v.hours)
    }
  },
  { immediate: true, deep: true }
)
</script>

<style scoped>
.expiry { width: 100%; }
</style>
