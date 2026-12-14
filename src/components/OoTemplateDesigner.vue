<!-- OnlyOffice 版式设计器（整屏）：左侧字段、中间编辑器、右侧效果预览 -->
<template>
  <el-dialog
    v-model="visible"
    :title="`Excel 版式设计 · ${localTitle}`"
    fullscreen
    :close-on-click-modal="false"
    destroy-on-close
    class="oo-dialog"
    @closed="onClosed"
  >
    <div class="oo-design">
      <aside class="oo-fields">
        <div class="oo-fields-head">
          <span>字段</span>
          <span class="tiny muted">点一下插入到当前格</span>
        </div>
        <el-input v-model="fieldQuery" size="small" placeholder="搜索字段" clearable />
        <div class="oo-field-list">
          <div v-for="f in designFieldList" :key="f.name" class="oo-field" @click="insertField(f.name)">
            <span class="oo-field-title">{{ f.title }}</span>
            <span class="mono oo-field-tag">{{ fieldTag(f.name) }}</span>
          </div>
          <div v-if="!designFieldList.length" class="tiny muted">没有匹配的字段</div>
        </div>
        <div class="oo-fields-foot">
          <div class="tiny muted">动态日期</div>
          <div class="oo-chips">
            <span class="oo-chip" @click="insertRaw(tagToday)">{{ tagToday }}</span>
            <span class="oo-chip" @click="insertRaw(tagToday7)">{{ tagToday7 }}</span>
          </div>
          <div class="tiny muted" style="margin-top: 6px">关联字段可写 {{ tagRelation }}</div>
          <el-divider style="margin: 10px 0" />
          <div class="tiny muted" style="line-height: 1.8">
            从 Excel 复制粘贴只带「值和格式」，<strong>列宽和行高会沿用这里的</strong>，看着会挤。
            整份表请直接导进来：
          </div>
          <el-button size="small" style="width: 100%; margin-top: 6px" :loading="importing" @click="pickXlsx">
            导入我的 Excel（含列宽行高）
          </el-button>
          <input ref="xlsxInput" type="file" accept=".xlsx" style="display: none" @change="onXlsxPicked" />
        </div>
      </aside>

      <div class="oo-host-wrap">
        <div v-if="loading" class="oo-loading">
          <el-icon class="is-loading" style="margin-right: 6px"><Loading /></el-icon>
          正在打开 OnlyOffice 设计器…
        </div>
        <!-- 这个容器由 DocsAPI 接管，别再让 Vue 管里面，否则会 insertBefore 报错 -->
        <div ref="host" class="oo-host"></div>
      </div>

      <aside v-if="previewOpen" class="oo-preview">
        <div class="oo-fields-head">
          <span>效果预览 <span class="tiny muted">（第一条记录）</span></span>
          <div class="row" style="gap: 4px">
            <el-button link size="small" :loading="previewBusy" @click="refreshPreview">刷新</el-button>
            <el-button link size="small" @click="openPreviewTab">新窗口</el-button>
            <el-button link size="small" @click="previewOpen = false">收起</el-button>
          </div>
        </div>
        <iframe :src="previewSrc" class="oo-preview-frame" />
      </aside>
    </div>
    <template #footer>
      <span class="tiny muted" style="margin-right: auto">改动会自动保存；点「预览效果」会先存一次再出一个 PDF</span>
      <el-button @click="refitArea">按内容重设打印区域</el-button>
      <el-button :loading="previewBusy" @click="refreshPreview">预览效果</el-button>
      <el-button type="primary" @click="visible = false">关闭编辑器</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { ElMessage } from 'element-plus'
import api from '../api.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  template: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

const localTitle = ref('')
const loading = ref(false)
const fields = ref([])
const fieldQuery = ref('')
const previewOpen = ref(false)
const previewBusy = ref(false)
const previewSrc = ref('')
const importing = ref(false)
const xlsxInput = ref(null)
const host = ref(null)
let editor = null
let scriptPromise = null
let skipForceSave = false
let tplId = null

const designFieldList = computed(() => {
  const q = fieldQuery.value.trim().toLowerCase()
  const list = fields.value
  if (!q) return list
  return list.filter((f) => f.title.toLowerCase().includes(q) || f.name.toLowerCase().includes(q))
})

const B = '{'
const E = '}'
const fieldTag = (n) => `${B}${B}${n}${E}${E}`
const quickTags = [`${B}${B}seq${E}${E}`, `${B}${B}today${E}${E}`, `${B}${B}now${E}${E}`, `${B}${B}yyyy${E}${E}`, `${B}${B}MM${E}${E}`, `${B}${B}dd${E}${E}`]
/* 分组：精确到年月日时分秒、季度、工作日、相对日期 */
const dateGroups = [
  {
    name: '序号 / 计数',
    options: [
      { value: `${B}${B}seq${E}${E}`, label: '序号（第几条）' },
      { value: `${B}${B}total${E}${E}`, label: '总条数' }
    ]
  },
  {
    name: '日期',
    options: [
      { value: `${B}${B}today${E}${E}`, label: '今天 2026-12-14' },
      { value: `${B}${B}yyyy${E}${E}`, label: '年' },
      { value: `${B}${B}MM${E}${E}`, label: '月' },
      { value: `${B}${B}dd${E}${E}`, label: '日' },
      { value: `${B}${B}yyyy-MM${E}${E}`, label: '年-月' },
      { value: `${B}${B}year_month${E}${E}`, label: '2026年12月' }
    ]
  },
  {
    name: '时间',
    options: [
      { value: `${B}${B}now${E}${E}`, label: '此刻（到秒）' },
      { value: `${B}${B}HH${E}${E}`, label: '时' },
      { value: `${B}${B}mm${E}${E}`, label: '分' },
      { value: `${B}${B}ss${E}${E}`, label: '秒' },
      { value: `${B}${B}yyyy-MM-dd HH:mm:ss${E}${E}`, label: '完整时间' }
    ]
  },
  {
    name: '相对日期',
    options: [
      { value: `${B}${B}yesterday${E}${E}`, label: '昨天' },
      { value: `${B}${B}tomorrow${E}${E}`, label: '明天' },
      { value: `${B}${B}today-7d${E}${E}`, label: '7 天前' },
      { value: `${B}${B}today+7d${E}${E}`, label: '7 天后' },
      { value: `${B}${B}workday${E}${E}`, label: '最近工作日' }
    ]
  },
  {
    name: '周 / 月 / 季 / 年',
    options: [
      { value: `${B}${B}week_start${E}${E}`, label: '本周一' },
      { value: `${B}${B}week_end${E}${E}`, label: '本周日' },
      { value: `${B}${B}month_start${E}${E}`, label: '本月 1 号' },
      { value: `${B}${B}month_end${E}${E}`, label: '本月末' },
      { value: `${B}${B}quarter_start${E}${E}`, label: '本季首日' },
      { value: `${B}${B}quarter_end${E}${E}`, label: '本季末' },
      { value: `${B}${B}year_start${E}${E}`, label: '年初' },
      { value: `${B}${B}year_end${E}${E}`, label: '年末' }
    ]
  }
]
const tagToday = `${B}${B}today${E}${E}`
const tagToday7 = `${B}${B}today-7d${E}${E}`
const tagRelation = `${B}${B}customer_id.name${E}${E}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

watch(
  () => props.modelValue,
  async (open) => {
    if (open) await start()
  }
)

function loadScript(src) {
  if (window.DocsAPI) return Promise.resolve()
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      scriptPromise = null
      reject(new Error('加载 OnlyOffice 脚本失败，检查「服务地址」是否浏览器可访问'))
    }
    document.head.appendChild(s)
  })
  return scriptPromise
}

async function start() {
  const row = props.template
  if (!row?.id) return
  tplId = row.id
  localTitle.value = row.name
  loading.value = true
  previewOpen.value = false
  previewSrc.value = ''
  fieldQuery.value = ''
  fields.value = []
  skipForceSave = false
  try {
    api
      .fields(row.collection_name)
      .then((list) => {
        fields.value = (list || []).filter((f) => !['created_at', 'updated_at'].includes(f.type))
      })
      .catch(() => {})
    const res = await api.designTemplate(row.id)
    await loadScript(res.apiJs)
    await nextTick()
    const wrap = host.value
    if (!wrap) throw new Error('编辑器容器没准备好，请重试')
    wrap.innerHTML = ''
    const div = document.createElement('div')
    div.id = 'lc-oo-host'
    div.style.cssText = 'width:100%;height:100%'
    wrap.appendChild(div)
    editor = new window.DocsAPI.DocEditor('lc-oo-host', {
      ...res.config,
      events: {
        onError: (e) => {
          const msg = e?.data?.errorDescription || e?.data?.errorCode || '未知错误'
          ElMessage.error(`OnlyOffice：${msg}`)
        },
        onRequestClose: () => {
          visible.value = false
        }
      }
    })
  } catch (e) {
    ElMessage.error(e.message)
    visible.value = false
  } finally {
    loading.value = false
  }
}

async function onClosed() {
  const id = tplId
  if (editor) {
    try {
      editor.destroyEditor()
    } catch {
      /* ignore */
    }
    editor = null
  }
  if (host.value) host.value.innerHTML = ''
  tplId = null
  if (!id) return
  emit('saved', { id })
  if (skipForceSave) {
    skipForceSave = false
    return
  }
  /* 关掉编辑器后 DS 还会补一次保存，稍等一下让回调落库 */
  await sleep(800)
  try {
    await api.forceSaveTemplate(id)
  } catch {
    /* 文档可能已经关了 */
  }
  await sleep(1200)
  emit('saved', { id, saved: true })
}

/** 往当前选中的格子写占位符；拿不到连接器就退回复制 */
async function insertRaw(text) {
  let inserted = false
  try {
    const conn = editor?.createConnector?.()
    if (conn?.callCommand) {
      const fn = new Function(`Api.GetActiveSheet().GetSelection().SetValue(${JSON.stringify(text)});`)
      conn.callCommand(fn)
      inserted = true
    }
  } catch {
    inserted = false
  }
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    /* 浏览器不给剪贴板就算了 */
  }
  ElMessage.success(inserted ? `已写入 ${text}` : `已复制 ${text}，在格子里 Ctrl+V 粘贴`)
}

const insertField = (name) => insertRaw(`{{${name}}}`)

async function refreshPreview() {
  if (!tplId) return
  previewBusy.value = true
  try {
    const before = (await api.templates()).find((t) => t.id === tplId)
    await api.forceSaveTemplate(tplId).catch(() => null)
    const rev = Number(before?.xlsx_rev || 0)
    for (let i = 0; i < 12; i += 1) {
      await sleep(500)
      const now = (await api.templates()).find((t) => t.id === tplId)
      if (Number(now?.xlsx_rev || 0) > rev) break
    }
    previewSrc.value = `${api.templatePdfUrl(tplId, { limit: 1 })}&_t=${Date.now()}`
    previewOpen.value = true
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    previewBusy.value = false
  }
}

async function refitArea() {
  if (!tplId) return
  try {
    const res = await api.refitPrintArea(tplId)
    ElMessage.success(`打印区域已设为 ${res.area || '按内容'}（原来是 ${res.before || '未设置'}）`)
    previewOpen.value = false
  } catch (e) {
    ElMessage.error(e.message)
  }
}

function openPreviewTab() {
  if (!tplId) return
  window.open(api.templatePdfUrl(tplId, { limit: 5 }), '_blank')
}

function pickXlsx() {
  if (!tplId) return
  xlsxInput.value?.click()
}

async function onXlsxPicked(e) {
  const file = e.target.files?.[0]
  e.target.value = ''
  if (!file || !tplId) return
  if (!/\.xlsx$/i.test(file.name)) return ElMessage.warning('请选择 .xlsx 文件（.xls 请先另存为 .xlsx）')
  if (file.size > 30 * 1024 * 1024) return ElMessage.warning('模板文件不要超过 30MB')
  const id = tplId
  importing.value = true
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result)
      r.onerror = reject
      r.readAsDataURL(file)
    })
    await api.importTemplateXlsx(id, { data: dataUrl, filename: file.name })
    skipForceSave = true
    visible.value = false
    ElMessage.success(`已导入「${file.name}」，正在重新打开…`)
    await sleep(900)
    const list = await api.templates()
    const fresh = list.find((t) => t.id === id)
    emit('saved', { id, saved: true })
    if (fresh) {
      /* 重新挂载：交给父组件重新打开（避免在这里改 props） */
      emit('reopen', fresh)
    }
  } catch (err) {
    ElMessage.error(err.message)
  } finally {
    importing.value = false
  }
}
</script>

<style scoped>
.oo-design { display: flex; gap: 12px; height: calc(100vh - 172px); }
.oo-fields {
  flex: 0 0 232px; width: 232px; display: flex; flex-direction: column; gap: 8px;
  padding-right: 12px; border-right: 1px dashed var(--line); min-height: 0;
}
.oo-fields-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 12.5px; font-weight: 600; }
.oo-field-list { flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 2px; }
.oo-field {
  display: flex; justify-content: space-between; gap: 8px; padding: 5px 8px;
  border-radius: 7px; cursor: pointer; font-size: 12px; color: var(--text-2);
}
.oo-field:hover { background: var(--primary-soft); color: var(--primary); }
.oo-field-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oo-field-tag { font-size: 10.5px; color: var(--text-3); flex: 0 0 auto; }
.oo-field:hover .oo-field-tag { color: var(--primary); }
.oo-fields-foot { border-top: 1px dashed var(--line); padding-top: 8px; }
.oo-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.oo-chip {
  font-size: 11px; padding: 2px 8px; border-radius: 14px; cursor: pointer;
  border: 1px solid var(--line); color: var(--text-2); background: var(--panel); font-family: var(--mono);
}
.oo-chip:hover { border-color: var(--primary); color: var(--primary); background: var(--primary-soft); }
.oo-host-wrap { position: relative; flex: 1 1 auto; min-width: 0; height: 100%; }
.oo-host { width: 100%; height: 100%; }
.oo-host :deep(iframe) { width: 100% !important; height: 100% !important; border: 0; }
.oo-loading {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  z-index: 5; font-size: 13px; color: var(--text-3); background: var(--panel);
}
.oo-preview {
  flex: 0 0 40%; width: 40%; display: flex; flex-direction: column; gap: 8px;
  padding-left: 12px; border-left: 1px dashed var(--line); min-height: 0;
}
.oo-preview-frame { flex: 1; width: 100%; border: 1px solid var(--line); border-radius: 10px; background: #fff; min-height: 0; }
</style>
