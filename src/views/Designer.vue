<template>
  <div class="dz">
    <div class="dz-head">
      <div class="row" style="gap: 10px">
        <el-button text @click="$router.push('/designer')">
          <el-icon><ArrowLeft /></el-icon>
        </el-button>
        <div>
          <div class="row" style="gap: 8px">
            <b style="font-size: 15px">{{ page?.title || '加载中…' }}</b>
            <el-tag v-if="page?.is_home" size="small" effect="plain">首页</el-tag>
            <el-tag size="small" type="info" effect="plain">{{ blocks.length }} 区块</el-tag>
          </div>
          <div class="tiny muted mono">/app/{{ page?.id }}</div>
        </div>
      </div>
      <div class="row" style="gap: 10px">
        <span class="tiny" :style="{ color: dirty ? '#e6a23c' : '#8b95a7' }">
          <el-icon v-if="dirty"><Loading /></el-icon>
          {{ dirty ? '保存中…' : '配置已自动保存' }}
        </span>
        <el-button size="small" @click="$router.push('/designer')">页面列表</el-button>
        <el-button size="small" @click="shareDlg = true">
          <el-icon style="margin-right: 4px"><Share /></el-icon>分享
        </el-button>
        <el-button size="small" type="primary" @click="$router.push(`/app/${page.id}`)">
          <el-icon style="margin-right: 4px"><View /></el-icon>预览运行
        </el-button>
      </div>
    </div>

    <div class="dz-body">
      <!-- 左：区块库与区块列表 -->
      <aside class="dz-col dz-left">
        <div class="panel-label">添加区块</div>
        <div class="palette">
          <div class="palette-item" @click="addBlock('table')">
            <el-icon><Grid /></el-icon>表格区块
          </div>
          <div class="palette-item" @click="addBlock('form')">
            <el-icon><EditPen /></el-icon>表单区块
          </div>
          <div class="palette-item" @click="addBlock('markdown')">
            <el-icon><Document /></el-icon>说明区块
          </div>
          <div class="palette-item" @click="addBlock('table')">
            <el-icon><CopyDocument /></el-icon>再来一张表
          </div>
        </div>

        <div class="panel-label" style="margin-top: 18px">页面区块</div>
        <div
          v-for="(b, i) in blocks"
          :key="b.id"
          class="block-row"
          :class="{ active: selectedId === b.id }"
          @click="selectedId = b.id"
        >
          <el-icon class="drag-handle"><Rank /></el-icon>
          <div class="grow" style="min-width: 0">
            <div class="block-row-title">{{ b.title || typeLabel(b.type) }}</div>
            <div class="tiny muted mono">{{ b.collection_name || b.type }}</div>
          </div>
          <el-button link size="small" :disabled="i === 0" @click.stop="moveBlock(b, -1)">
            <el-icon><Top /></el-icon>
          </el-button>
          <el-button link size="small" :disabled="i === blocks.length - 1" @click.stop="moveBlock(b, 1)">
            <el-icon><Bottom /></el-icon>
          </el-button>
          <el-button link type="danger" size="small" @click.stop="removeBlock(b)">
            <el-icon><Delete /></el-icon>
          </el-button>
        </div>
        <el-empty v-if="!blocks.length" description="从上方添加区块" :image-size="60" />

        <div class="tip">
          提示：切换数据表后需要在右侧勾选要展示的列；操作按钮支持内置动作与服务端脚本。
        </div>
      </aside>

      <!-- 中：画布 -->
      <section class="dz-col canvas">
        <div class="app-preview-bar">
          <div class="row" style="gap: 8px">
            <el-icon><Monitor /></el-icon>
            <span class="tiny">运行时预览</span>
          </div>
          <span class="tiny muted">点击区块进行配置</span>
        </div>

        <div v-if="!blocks.length" class="canvas-empty">
          <el-icon style="font-size: 26px"><Grid /></el-icon>
          <div style="margin-top: 10px">页面还没有区块</div>
          <div class="tiny" style="margin-top: 6px">从左侧「添加区块」开始搭建</div>
        </div>

        <div
          v-for="b in blocks"
          :key="b.id"
          class="canvas-block"
          :class="{ selected: selectedId === b.id }"
          @click.self="selectedId = b.id"
        >
          <div class="canvas-block-bar" @click="selectedId = b.id">
            <div class="row" style="gap: 6px">
              <el-icon class="drag-handle"><Rank /></el-icon>
              <span class="tag-soft">{{ typeLabel(b.type) }}</span>
              <span style="font-weight: 550; color: var(--text)">{{ b.title || '未命名区块' }}</span>
            </div>
            <div class="row">
              <span v-if="b.collection_name" class="tiny mono muted">{{ b.collection_name }}</span>
              <el-button link size="small" @click.stop="selectedId = b.id">
                <el-icon><Setting /></el-icon>
              </el-button>
            </div>
          </div>
          <div style="padding: 8px">
            <BlockRenderer :block="b" />
          </div>
        </div>
      </section>

      <!-- 右：属性面板 -->
      <aside class="dz-col dz-right">
        <template v-if="selected">
          <div class="panel-section">
            <div class="panel-label">区块属性</div>
            <el-form label-position="top" size="small">
              <el-form-item label="区块标题">
                <el-input v-model="selected.title" placeholder="区块标题" />
              </el-form-item>
              <el-form-item v-if="selected.type === 'table' || selected.type === 'form'" label="绑定数据表">
                <el-select
                  v-model="selected.collection_name"
                  placeholder="选择数据表"
                  style="width: 100%"
                  @change="onCollectionChange"
                >
                  <el-option v-for="c in collections" :key="c.name" :label="`${c.title}（${c.name}）`" :value="c.name" />
                </el-select>
              </el-form-item>
              <el-form-item v-if="selected.type === 'markdown'" label="内容">
                <el-input v-model="selected.config.content" type="textarea" :rows="8" placeholder="支持 # 标题、**加粗**、`代码`、- 列表" />
              </el-form-item>
            </el-form>
          </div>

          <template v-if="selected.type === 'table'">
            <div class="panel-section">
              <div class="panel-label">表格行为</div>
              <div class="panel-row">
                <span>每页条数</span>
                <el-input-number v-model="selected.config.pageSize" :min="5" :max="100" size="small" controls-position="right" style="width: 100px" />
              </div>
              <div class="panel-row">
                <span>默认排序</span>
                <el-select v-model="selected.config.orderBy" size="small" clearable style="width: 130px">
                  <el-option label="ID" value="id" />
                  <el-option v-for="f in currentFields" :key="f.name" :label="f.title" :value="f.name" />
                </el-select>
              </div>
              <div class="panel-row">
                <span>排序方向</span>
                <el-radio-group v-model="selected.config.orderDir" size="small">
                  <el-radio-button value="asc">升序</el-radio-button>
                  <el-radio-button value="desc">降序</el-radio-button>
                </el-radio-group>
              </div>
              <div class="panel-row">
                <span>支持搜索</span>
                <el-switch v-model="selected.config.searchable" size="small" />
              </div>
              <div class="panel-row">
                <span>显示勾选列</span>
                <el-switch v-model="selected.config.selection" size="small" />
              </div>
              <div class="panel-row">
                <span>显示序号列</span>
                <el-switch v-model="selected.config.showIndex" size="small" />
              </div>
            </div>

            <div class="panel-section">
              <div class="panel-label">显示列（{{ (selected.config.columns || []).length }}）</div>
              <el-checkbox-group v-model="selected.config.columns">
                <div v-for="f in currentFields" :key="f.name" class="col-pick">
                  <el-checkbox :value="f.name">
                    <span>{{ f.title }}</span>
                    <span class="field-type" style="margin-left: 6px">{{ TYPE_LABEL[f.type] }}</span>
                  </el-checkbox>
                </div>
              </el-checkbox-group>
              <div class="row" style="margin-top: 8px; gap: 8px">
                <el-button size="small" text @click="selectAllColumns">全选</el-button>
                <el-button size="small" text @click="selected.config.columns = []">清空</el-button>
              </div>
            </div>
          </template>

          <div v-if="selected.type === 'table' || selected.type === 'form'" class="panel-section">
            <div class="panel-label">表单字段</div>
            <div class="tiny muted" style="margin-bottom: 8px">不勾选表示使用全部字段</div>
            <el-checkbox-group v-model="selected.config.formFields">
              <div v-for="f in currentFields" :key="f.name" class="col-pick">
                <el-checkbox :value="f.name">{{ f.title }}</el-checkbox>
              </div>
            </el-checkbox-group>
          </div>

          <div v-if="selected.type === 'table'" class="panel-section">
            <div class="row" style="justify-content: space-between; margin-bottom: 10px">
              <div class="panel-label" style="margin: 0">操作按钮（{{ (selected.config.actions || []).length }}）</div>
              <div class="row" style="gap: 6px">
                <el-dropdown trigger="click" @command="applyActionGroup">
                  <el-button size="small" plain>
                    <el-icon style="margin-right: 3px"><Files /></el-icon>标准按钮组
                  </el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="crud">增删改查 + 导出刷新</el-dropdown-item>
                      <el-dropdown-item command="readonly">只读：搜索 + 导出 + 刷新</el-dropdown-item>
                      <el-dropdown-item command="clear" divided>清空按钮</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
                <el-button size="small" type="primary" plain @click="openAction(null)">
                  <el-icon><Plus /></el-icon>添加
                </el-button>
              </div>
            </div>
            <div v-for="(a, i) in selected.config.actions || []" :key="a.key" class="action-row">
              <el-icon v-if="a.icon"><component :is="a.icon" /></el-icon>
              <el-icon v-else><Pointer /></el-icon>
              <div class="grow" style="min-width: 0">
                <div style="font-size: 12.5px; font-weight: 550">{{ a.title }}</div>
                <div class="tiny muted">{{ actionTypeLabel(a.type) }} · {{ a.scope === 'row' ? '行内' : '工具栏' }}</div>
              </div>
              <el-button link size="small" @click="openAction(a, i)"><el-icon><Edit /></el-icon></el-button>
              <el-button link type="danger" size="small" @click="selected.config.actions.splice(i, 1)">
                <el-icon><Delete /></el-icon>
              </el-button>
            </div>
            <div v-if="!(selected.config.actions || []).length" class="tiny muted">还没有操作按钮</div>
          </div>
        </template>

        <template v-else>
          <div class="panel-section">
            <div class="panel-label">页面设置</div>
            <el-form label-position="top" size="small">
              <el-form-item label="页面名称">
                <el-input v-model="pageForm.title" @change="savePage" />
              </el-form-item>
              <el-form-item label="图标">
                <el-select v-model="pageForm.icon" style="width: 100%" @change="savePage">
                  <el-option v-for="i in iconList" :key="i" :label="i" :value="i">
                    <el-icon style="margin-right: 6px"><component :is="i" /></el-icon>{{ i }}
                  </el-option>
                </el-select>
              </el-form-item>
            </el-form>
          </div>
          <div class="panel-section">
            <div class="panel-label">说明</div>
            <div class="tiny muted" style="line-height: 1.8">
              选中画布中的区块可配置数据表、显示列、表单字段与操作按钮。所有修改都会即时保存到元数据。
            </div>
          </div>
        </template>
      </aside>
    </div>

    <ActionEditor v-model="actionDlg" :action="editingAction" @save="saveAction" />
    <ShareDialog v-model="shareDlg" :page="page" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, inject } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import BlockRenderer from '../components/BlockRenderer.vue'
import ActionEditor from '../components/ActionEditor.vue'
import ShareDialog from '../components/ShareDialog.vue'
import { TYPE_LABEL } from '../utils/format.js'

const route = useRoute()
const router = useRouter()
const refreshNav = inject('refreshNav', () => {})

const page = ref(null)
const blocks = ref([])
const collections = ref([])
const selectedId = ref(null)
const dirty = ref(false)
const fieldsCache = reactive({})
const pageForm = reactive({ title: '', icon: 'Document' })
const iconList = ['Document', 'User', 'Tickets', 'Grid', 'DataAnalysis', 'Files', 'Setting']

const actionDlg = ref(false)
const shareDlg = ref(false)
const editingAction = ref(null)
const editingActionIndex = ref(-1)

const selected = computed(() => blocks.value.find((b) => b.id === selectedId.value) || null)
const currentFields = computed(() =>
  selected.value?.collection_name ? fieldsCache[selected.value.collection_name] || [] : []
)

const typeLabel = (t) => ({ table: '表格区块', form: '表单区块', markdown: '说明区块' })[t] || t
const actionTypeLabel = (t) =>
  ({
    create: '新建',
    edit: '编辑',
    delete: '删除',
    bulkDelete: '批量删除',
    export: '导出',
    refresh: '刷新',
    script: '脚本',
    request: '接口',
    noop: '占位'
  })[t] || t

async function loadFields(name) {
  if (!name || fieldsCache[name]) return fieldsCache[name] || []
  try {
    fieldsCache[name] = await api.fields(name)
  } catch {
    fieldsCache[name] = []
  }
  return fieldsCache[name]
}

async function load() {
  const [p, m] = await Promise.all([api.page(route.params.id), api.meta()])
  page.value = p
  collections.value = m.collections
  blocks.value = p.blocks.map((b) => ({
    ...b,
    config: {
      columns: [],
      pageSize: 10,
      orderBy: 'id',
      orderDir: 'desc',
      searchable: true,
      selection: true,
      showIndex: false,
      formFields: [],
      actions: [],
      ...(b.config || {})
    }
  }))
  Object.assign(pageForm, { title: p.title, icon: p.icon || 'Document' })
  if (!blocks.value.length) selectedId.value = null
  else if (!blocks.value.some((b) => b.id === selectedId.value)) selectedId.value = blocks.value[0].id

  hydrating = true
  for (const b of blocks.value) {
    if ((b.type === 'table' || b.type === 'form') && b.collection_name) {
      const fs = await loadFields(b.collection_name)
      if (b.type === 'table' && (!b.config.columns || !b.config.columns.length)) {
        b.config.columns = fs.map((f) => f.name)
      }
    }
  }
  hydrating = false
}

/* ---------------------------- 区块增删改与保存 ---------------------------- */
let hydrating = false
const timers = new Map()

function queueSave(block) {
  dirty.value = true
  clearTimeout(timers.get(block.id))
  timers.set(
    block.id,
    setTimeout(async () => {
      timers.delete(block.id)
      try {
        await api.updateBlock(block.id, {
          type: block.type,
          title: block.title,
          collection_name: block.collection_name,
          config: block.config
        })
      } catch (e) {
        ElMessage.error('保存失败：' + e.message)
      }
      if (!timers.size) dirty.value = false
    }, 450)
  )
}

watch(
  blocks,
  (list) => {
    if (hydrating) return
    list.forEach((b) => queueSave(b))
  },
  { deep: true }
)

const defaultConfig = (type) => {
  if (type === 'table') {
    return {
      columns: [],
      pageSize: 10,
      orderBy: 'id',
      orderDir: 'desc',
      searchable: true,
      selection: true,
      showIndex: false,
      filter: {},
      formFields: [],
      actions: [
        { key: 'create', title: '新建', type: 'create', scope: 'toolbar', icon: 'Plus', style: 'primary' },
        { key: 'export', title: '导出', type: 'export', scope: 'toolbar', icon: 'Download' },
        { key: 'refresh', title: '刷新', type: 'refresh', scope: 'toolbar', icon: 'Refresh' },
        { key: 'edit', title: '编辑', type: 'edit', scope: 'row', style: 'primary' },
        { key: 'delete', title: '删除', type: 'delete', scope: 'row', style: 'danger', confirm: '确定删除该记录？' }
      ]
    }
  }
  if (type === 'form') return { formFields: [] }
  return { content: '## 说明\n\n在右侧编辑这段文字，支持 **加粗**、`代码` 与 - 列表。' }
}

async function addBlock(type) {
  const collection = collections.value[0]?.name || ''
  const res = await api.createBlock(route.params.id, {
    type,
    title: { table: '数据列表', form: '新建记录', markdown: '说明' }[type],
    collection_name: type === 'markdown' ? '' : collection,
    config: defaultConfig(type)
  })
  await load()
  selectedId.value = res.id
  refreshNav()
}

async function removeBlock(b) {
  try {
    await ElMessageBox.confirm(`删除区块「${b.title || typeLabel(b.type)}」？`, '删除区块', { type: 'warning' })
    await api.deleteBlock(b.id)
    if (selectedId.value === b.id) selectedId.value = null
    await load()
    ElMessage.success('已删除')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

async function moveBlock(b, dir) {
  const list = [...blocks.value]
  const i = list.findIndex((x) => x.id === b.id)
  const j = i + dir
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j], list[i]]
  blocks.value = list
  await api.reorderBlocks(route.params.id, list.map((x) => x.id))
}

function selectAllColumns() {
  selected.value.config.columns = currentFields.value.map((f) => f.name)
}

async function savePage() {
  await api.updatePage(page.value.id, { title: pageForm.title, icon: pageForm.icon, is_home: page.value.is_home })
  page.value.title = pageForm.title
  page.value.icon = pageForm.icon
  refreshNav()
  ElMessage.success('页面信息已保存')
}

/* ------------------------------- 标准按钮组 ------------------------------- */
const ACTION_PRESETS = {
  crud: [
    { key: 'create', title: '新建', type: 'create', scope: 'toolbar', icon: 'Plus', style: 'primary' },
    { key: 'bulkDelete', title: '批量删除', type: 'bulkDelete', scope: 'toolbar', icon: 'Delete', confirm: '确定删除选中的记录？' },
    { key: 'export', title: '导出', type: 'export', scope: 'toolbar', icon: 'Download' },
    { key: 'refresh', title: '刷新', type: 'refresh', scope: 'toolbar', icon: 'Refresh' },
    { key: 'edit', title: '编辑', type: 'edit', scope: 'row', style: 'primary' },
    { key: 'delete', title: '删除', type: 'delete', scope: 'row', style: 'danger', confirm: '确定删除该记录？' }
  ],
  readonly: [
    { key: 'export', title: '导出', type: 'export', scope: 'toolbar', icon: 'Download' },
    { key: 'refresh', title: '刷新', type: 'refresh', scope: 'toolbar', icon: 'Refresh' }
  ],
  clear: []
}

function applyActionGroup(cmd) {
  if (!selected.value) return
  selected.value.config.actions = JSON.parse(JSON.stringify(ACTION_PRESETS[cmd] || []))
  ElMessage.success(cmd === 'clear' ? '已清空按钮' : '已套用标准按钮组')
}

/* -------------------------------- 操作配置 -------------------------------- */
function openAction(action, index = -1) {
  editingAction.value = action
  editingActionIndex.value = index
  actionDlg.value = true
}

function saveAction(action) {
  if (!selected.value) return
  const list = selected.value.config.actions || (selected.value.config.actions = [])
  if (editingActionIndex.value >= 0) list.splice(editingActionIndex.value, 1, action)
  else list.push(action)
  ElMessage.success('操作已保存')
}

/* 切换数据表：重置列与表单字段为该表的全部字段 */
async function onCollectionChange(name) {
  if (!name || !selected.value) return
  const fs = await loadFields(name)
  selected.value.config.columns = fs.map((f) => f.name)
  selected.value.config.formFields = []
}

onMounted(load)
watch(() => route.params.id, load)
</script>

<style scoped>
.dz { display: flex; flex-direction: column; height: calc(100vh - 60px); overflow: hidden; }
.dz-head {
  height: 58px; flex: 0 0 58px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 18px; background: var(--panel); border-bottom: 1px solid var(--line); gap: 12px;
}
.dz-body { flex: 1; display: grid; grid-template-columns: 246px minmax(0, 1fr) 340px; overflow: hidden; }
.dz-col { overflow-y: auto; }
.dz-left { background: var(--panel); border-right: 1px solid var(--line); padding: 14px; }
.canvas { background: var(--canvas); padding: 16px 18px 40px; }
.dz-right { background: var(--panel); border-left: 1px solid var(--line); }

.app-preview-bar {
  display: flex; align-items: center; justify-content: space-between;
  background: var(--panel); border: 1px solid var(--line); border-radius: 10px;
  padding: 8px 12px; margin-bottom: 14px; color: var(--text-2);
}

.block-row {
  display: flex; align-items: center; gap: 6px; padding: 8px 8px; border-radius: 8px;
  cursor: pointer; font-size: 13px; margin-bottom: 2px;
}
.block-row:hover { background: #f6f8fd; }
.block-row.active { background: var(--primary-soft); box-shadow: inset 2px 0 0 var(--primary); }
.block-row-title { font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.action-row { display: flex; align-items: center; gap: 6px; padding: 7px 0; border-bottom: 1px dashed var(--line); }
.action-row:last-child { border-bottom: none; }

.tip {
  margin-top: 18px; font-size: 11.5px; line-height: 1.7; color: var(--text-3);
  background: var(--panel-2); border: 1px dashed var(--line-strong); border-radius: 8px; padding: 10px;
}
</style>
