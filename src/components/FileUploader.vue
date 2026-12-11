<template>
  <div class="uploader">
    <!-- 图片 -->
    <template v-if="type === 'image'">
      <div v-if="imageUrl" class="img-box">
        <el-image :src="imageUrl" fit="cover" :preview-src-list="[imageUrl]" preview-teleported style="width: 100%; height: 100%" />
        <div class="img-mask">
          <el-button link size="small" style="color: #fff" @click="clear">删除</el-button>
        </div>
      </div>
      <el-upload
        v-else
        :show-file-list="false"
        :http-request="doUpload"
        :before-upload="beforeUpload"
        accept="image/*"
        class="upload-tile"
      >
        <el-icon v-if="!uploading"><Plus /></el-icon>
        <el-icon v-else class="is-loading"><Loading /></el-icon>
        <div class="tiny">{{ uploading ? '上传中' : '上传图片' }}</div>
      </el-upload>
      <div class="tiny muted" style="margin-top: 4px">不超过 {{ maxMb }}MB</div>
    </template>

    <!-- 附件 -->
    <template v-else>
      <div v-for="(f, i) in fileList" :key="i" class="file-row">
        <el-icon><Document /></el-icon>
        <a :href="f.url" target="_blank" class="grow ellipsis" style="font-size: 12.5px">{{ f.name }}</a>
        <span class="tiny muted">{{ sizeText(f.size) }}</span>
        <el-button link type="danger" size="small" @click="removeFile(i)">
          <el-icon><Delete /></el-icon>
        </el-button>
      </div>
      <el-upload
        :show-file-list="false"
        :http-request="doUpload"
        :before-upload="beforeUpload"
        :disabled="reachedMax"
        multiple
      >
        <el-button size="small" :loading="uploading" :disabled="reachedMax">
          <el-icon style="margin-right: 4px"><Upload /></el-icon>上传附件
        </el-button>
        <span class="tiny muted" style="margin-left: 8px">
          单个不超过 {{ maxMb }}MB<template v-if="maxCount">{{ ' · ' }}最多 {{ maxCount }} 个（已有 {{ fileList.length }}）</template>
        </span>
      </el-upload>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api.js'

const props = defineProps({
  modelValue: { type: [String, Array], default: '' },
  type: { type: String, default: 'file' },
  maxMb: { type: Number, default: 8 },
  /* 附件最多几个；0 表示不限 */
  maxCount: { type: Number, default: 0 }
})
const emit = defineEmits(['update:modelValue'])

const uploading = ref(false)
const imageUrl = computed(() => (typeof props.modelValue === 'string' ? props.modelValue : ''))
const fileList = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []))
const reachedMax = computed(() => props.maxCount > 0 && fileList.value.length >= props.maxCount)

function beforeUpload(file) {
  if (file.size > props.maxMb * 1024 * 1024) {
    ElMessage.error(`文件不能超过 ${props.maxMb}MB`)
    return false
  }
  return true
}

const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

async function doUpload({ file }) {
  if (props.type !== 'image' && props.maxCount > 0 && fileList.value.length >= props.maxCount) {
    ElMessage.error(`最多只能上传 ${props.maxCount} 个文件`)
    return
  }
  uploading.value = true
  try {
    const dataUrl = await readAsDataUrl(file)
    const res = await api.upload(file.name, dataUrl)
    if (props.type === 'image') {
      emit('update:modelValue', res.url)
    } else {
      emit('update:modelValue', [...fileList.value, { name: res.name, url: res.url, size: res.size }])
    }
    ElMessage.success('上传成功')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    uploading.value = false
  }
}

function clear() {
  emit('update:modelValue', '')
}
function removeFile(i) {
  const list = [...fileList.value]
  list.splice(i, 1)
  emit('update:modelValue', list)
}
const sizeText = (n) => (!n ? '' : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`)
</script>

<style scoped>
.uploader { width: 100%; }
.upload-tile {
  width: 104px; height: 104px; border: 1px dashed var(--line-strong); border-radius: 10px;
  display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 4px;
  color: var(--text-3); background: var(--panel-2); transition: all 0.15s; cursor: pointer;
}
.upload-tile:hover { border-color: var(--primary); color: var(--primary); }
.img-box { position: relative; width: 104px; height: 104px; border-radius: 10px; overflow: hidden; border: 1px solid var(--line); }
.img-mask {
  position: absolute; inset: 0; background: rgba(0, 0, 0, 0.45); display: flex;
  align-items: center; justify-content: center; opacity: 0; transition: opacity 0.15s;
}
.img-box:hover .img-mask { opacity: 1; }
.file-row {
  display: flex; align-items: center; gap: 8px; padding: 6px 8px; border: 1px solid var(--line);
  border-radius: 8px; margin-bottom: 6px; background: var(--panel-2);
}
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
