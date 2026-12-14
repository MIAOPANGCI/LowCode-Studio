<template>
  <div class="uploader">
    <!-- 图片（可多张） -->
    <template v-if="type === 'image'">
      <div class="img-grid">
        <div v-for="(u, i) in imageList" :key="u + i" class="img-box">
          <el-image
            :src="u"
            fit="cover"
            :preview-src-list="imageList"
            :initial-index="i"
            preview-teleported
            style="width: 100%; height: 100%"
          />
          <div class="img-mask">
            <el-button link size="small" style="color: #fff" @click="removeImage(i)">删除</el-button>
          </div>
        </div>
        <el-upload
          v-if="!reachedMax"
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
      </div>
      <div class="tiny muted" style="margin-top: 4px">
        最多 {{ maxCount || 9 }} 张，单张不超过 {{ maxMb }}MB
        <template v-if="imageList.length"> · 已有 {{ imageList.length }} 张</template>
      </div>
    </template>

    <!-- 附件 -->
    <template v-else>
      <div v-for="(f, i) in fileList" :key="i" class="file-row">
        <el-icon><Document /></el-icon>
        <a :href="downloadUrl(f.url)" target="_blank" class="grow ellipsis" style="font-size: 12.5px">{{ f.name }}</a>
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
/** 图片统一按数组处理，兼容历史单张字符串 */
const imageList = computed(() => {
  const v = props.modelValue
  if (Array.isArray(v)) return v.filter(Boolean)
  if (typeof v === 'string' && v.trim()) return [v.trim()]
  return []
})
const fileList = computed(() => (Array.isArray(props.modelValue) ? props.modelValue : []))
const reachedMax = computed(() =>
  props.type === 'image'
    ? imageList.value.length >= (props.maxCount || 9)
    : props.maxCount > 0 && fileList.value.length >= props.maxCount
)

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
  if (props.type === 'image') {
    const limit = props.maxCount || 9
    if (imageList.value.length >= limit) {
      ElMessage.error(`最多只能上传 ${limit} 张图片`)
      return
    }
  } else if (props.maxCount > 0 && fileList.value.length >= props.maxCount) {
    ElMessage.error(`最多只能上传 ${props.maxCount} 个文件`)
    return
  }
  uploading.value = true
  try {
    const dataUrl = await readAsDataUrl(file)
    const res = await api.upload(file.name, dataUrl)
    if (props.type === 'image') {
      emit('update:modelValue', [...imageList.value, res.url])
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
  emit('update:modelValue', [])
}
function removeImage(i) {
  const list = [...imageList.value]
  list.splice(i, 1)
  emit('update:modelValue', list)
}
function removeFile(i) {
  const list = [...fileList.value]
  list.splice(i, 1)
  emit('update:modelValue', list)
}
const sizeText = (n) => (!n ? '' : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`)
/** 附件走下载而不是浏览器内预览 */
const downloadUrl = (url) => (url && url.startsWith('/api/file/') ? `${url}?dl=1` : url)
</script>

<style scoped>
.uploader { width: 100%; }
.upload-tile {
  width: 104px; height: 104px; border: 1px dashed var(--line-strong); border-radius: 10px;
  display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 4px;
  color: var(--text-3); background: var(--panel-2); transition: all 0.15s; cursor: pointer;
}
.upload-tile:hover { border-color: var(--primary); color: var(--primary); }
.img-grid { display: flex; flex-wrap: wrap; gap: 8px; }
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
