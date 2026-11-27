<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">数据建模</h1>
        <p class="page-desc">
          配置集合与字段即完成建表；新增字段会自动执行 <span class="mono">ALTER TABLE</span> 同步物理结构，无需写 SQL。
        </p>
      </div>
      <div class="row">
        <el-button @click="helpDlg = true">
          <el-icon style="margin-right: 4px"><QuestionFilled /></el-icon>字段类型说明
        </el-button>
        <el-button type="primary" @click="openCreate">
          <el-icon style="margin-right: 4px"><Plus /></el-icon>新建数据表
        </el-button>
      </div>
    </div>

    <div class="split">
      <!-- 左侧集合列表 -->
      <div class="list-panel">
        <div class="list-panel-head">
          <span>数据表</span>
          <el-button link type="primary" size="small" @click="openCreate">新建</el-button>
        </div>
        <div style="padding: 6px; overflow-y: auto">
          <div
            v-for="c in collections"
            :key="c.name"
            class="list-item"
            :class="{ active: current?.name === c.name }"
            style="border-radius: 8px"
            @click="select(c.name)"
          >
            <div class="li-icon"><component :is="c.icon || 'Grid'" /></div>
            <div class="li-main">
              <div class="li-title">{{ c.title }}</div>
              <div class="li-sub mono">{{ c.name }}</div>
            </div>
            <span class="tag-soft">{{ c.record_count }}</span>
          </div>
          <el-empty v-if="!collections.length" description="暂无数据表" :image-size="60" />
        </div>
      </div>

      <!-- 右侧字段设计 -->
      <div v-if="current" class="card">
        <div class="card-head">
          <div>
            <div class="card-title" style="font-size: 15px">
              <el-icon><component :is="current.icon || 'Grid'" /></el-icon>
              {{ current.title }}
              <span class="mono tiny muted" style="font-weight: 400">{{ current.name }}</span>
            </div>
            <div class="tiny muted" style="margin-top: 4px">
              {{ current.description || '暂无描述' }}
            </div>
          </div>
          <div class="row">
            <el-button size="small" @click="openEditCollection">表信息</el-button>
            <el-button size="small" type="danger" plain @click="removeCollection">删除</el-button>
            <el-button size="small" type="primary" @click="openAddField">
              <el-icon style="margin-right: 3px"><Plus /></el-icon>添加字段
            </el-button>
          </div>
        </div>

        <el-table :data="current.fields" style="width: 100%">
          <el-table-column label="字段名称" min-width="150">
            <template #default="{ row }">
              <div style="font-weight: 550">{{ row.title }}</div>
              <div class="tiny mono muted">{{ row.name }}</div>
            </template>
          </el-table-column>
          <el-table-column label="类型" width="120">
            <template #default="{ row }">
              <span class="field-type">{{ TYPE_LABEL[row.type] || row.type }}</span>
            </template>
          </el-table-column>
          <el-table-column label="约束" min-width="150">
            <template #default="{ row }">
              <el-tag v-if="row.required" size="small" type="danger" effect="plain" style="margin-right: 4px">必填</el-tag>
              <el-tag v-if="row.unique_flag" size="small" type="warning" effect="plain" style="margin-right: 4px">唯一</el-tag>
              <el-tag v-if="row.type === 'relation'" size="small" effect="plain">
                → {{ row.relation_target }}{{ row.relation_multiple ? '（多）' : '' }}
              </el-tag>
              <span v-if="!row.required && !row.unique_flag && row.type !== 'relation'" class="muted tiny">—</span>
            </template>
          </el-table-column>
          <el-table-column label="选项 / 默认值" min-width="170">
            <template #default="{ row }">
              <template v-if="(row.type === 'select' || row.type === 'multiselect') && row.options?.length">
                <el-tag
                  v-for="o in row.options.slice(0, 3)"
                  :key="o.value"
                  size="small"
                  effect="light"
                  :style="{ marginRight: '4px', background: (o.color || '#909399') + '14', borderColor: (o.color || '#909399') + '33', color: o.color || '#606266' }"
                >
                  {{ o.label }}
                </el-tag>
                <span v-if="row.options.length > 3" class="tiny muted">+{{ row.options.length - 3 }}</span>
              </template>
              <span v-else-if="row.default_value" class="tiny mono">{{ row.default_value }}</span>
              <span v-else class="muted tiny">—</span>
            </template>
          </el-table-column>
          <el-table-column label="联动规则" width="150">
            <template #default="{ row }">
              <el-tooltip v-if="ruleSummary(row)" :content="ruleSummary(row)" placement="top">
                <el-tag size="small" effect="plain" type="success">已配置</el-tag>
              </el-tooltip>
              <span v-else class="muted tiny">—</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="196" align="right">
            <template #default="{ row, $index }">
              <div style="white-space: nowrap">
              <el-button link size="small" :disabled="$index === 0" @click="move(row, -1)">
                <el-icon><Top /></el-icon>
              </el-button>
              <el-button link size="small" :disabled="$index === current.fields.length - 1" @click="move(row, 1)">
                <el-icon><Bottom /></el-icon>
              </el-button>
              <el-button link type="primary" size="small" @click="openEditField(row)">编辑</el-button>
              <el-button link type="danger" size="small" @click="removeField(row)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <div v-if="!current.fields.length" style="padding: 10px 0 40px">
          <el-empty description="还没有字段，先添加一个吧" :image-size="80">
            <el-button type="primary" @click="openAddField">添加第一个字段</el-button>
          </el-empty>
        </div>
      </div>
      <div v-else class="card" style="padding: 60px; text-align: center">
        <el-empty description="请选择或新建一个数据表" :image-size="90" />
      </div>
    </div>

    <!-- 新建 / 编辑集合 -->
    <el-dialog v-model="colDlg" :title="editCol ? '编辑数据表信息' : '新建数据表'" width="520px">
      <el-form :model="colForm" label-position="top">
        <div class="form-grid">
          <el-form-item label="数据表名称" required>
            <el-input v-model="colForm.title" placeholder="例如：客户档案" />
          </el-form-item>
          <el-form-item label="标识（物理表名）" required>
            <el-input v-model="colForm.name" :disabled="editCol" placeholder="customer" class="mono" />
          </el-form-item>
        </div>
        <el-form-item label="描述">
          <el-input v-model="colForm.description" type="textarea" :rows="2" placeholder="这张表用来存什么数据" />
        </el-form-item>
        <el-form-item label="数据源">
          <el-select v-model="colForm.datasource" style="width: 100%" :disabled="editCol">
            <el-option
              v-for="d in datasources"
              :key="d.name"
              :label="`${d.title}（${d.type.toUpperCase()}）`"
              :value="d.name"
            />
          </el-select>
          <div class="tiny muted" style="margin-top: 4px">
            元数据固定在本地 SQLite；这里决定业务表建在哪个库（可在「系统设置 → 数据源」新增）
          </div>
        </el-form-item>
        <el-form-item label="图标">
          <el-select v-model="colForm.icon" style="width: 100%">
            <el-option v-for="i in icons" :key="i" :label="i" :value="i">
              <el-icon style="margin-right: 6px"><component :is="i" /></el-icon>{{ i }}
            </el-option>
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="colDlg = false">取消</el-button>
        <el-button type="primary" :loading="colSaving" @click="saveCollection">
          {{ editCol ? '保存' : '创建' }}
        </el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="helpDlg" title="字段类型说明" size="640px">
      <div class="tiny muted" style="margin-bottom: 14px; line-height: 1.7">
        共 {{ TYPE_GROUPS.reduce((n, g) => n + g.items.length, 0) }} 种字段类型。选类型时右侧会显示同样的说明。
      </div>
      <div v-for="g in TYPE_GROUPS" :key="g.name" style="margin-bottom: 18px">
        <div class="type-group-name">{{ g.name }}</div>
        <div v-for="t in g.items" :key="t.value" class="help-row">
          <div class="help-icon"><el-icon><component :is="t.icon" /></el-icon></div>
          <div class="grow">
            <div class="row" style="gap: 8px">
              <b style="font-size: 13px">{{ t.label }}</b>
              <span class="field-type mono">{{ t.value }}</span>
            </div>
            <div class="tiny" style="color: var(--text-2); line-height: 1.7; margin-top: 3px">
              <b>适用：</b>{{ t.usage }}。<b>说明：</b>{{ t.detail }}
            </div>
            <div class="tiny mono" style="color: var(--text-3); margin-top: 3px">{{ t.example }}</div>
          </div>
        </div>
      </div>
    </el-drawer>

    <FieldDialog
      v-model="fieldDlg"
      :collection="current"
      :field="editingField"
      :collections="collections"
      @saved="reloadCurrent"
    />
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, inject } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import FieldDialog from '../components/FieldDialog.vue'
import { TYPE_GROUPS, TYPE_LABEL } from '../utils/fieldTypes.js'
import { ruleSummary as summarizeRule } from '../utils/rules.js'

const route = useRoute()
const router = useRouter()
const refreshNav = inject('refreshNav', () => {})

const collections = ref([])
const current = ref(null)

const icons = ['Grid', 'User', 'Document', 'Tickets', 'Box', 'ShoppingCart', 'Money', 'OfficeBuilding', 'Setting', 'Files']

const colDlg = ref(false)
const editCol = ref(false)
const colSaving = ref(false)
const colForm = reactive({ name: '', title: '', description: '', icon: 'Grid', datasource: 'default' })
const datasources = ref([])
const helpDlg = ref(false)

const fieldDlg = ref(false)
const editingField = ref(null)

const ruleSummary = (f) => summarizeRule(f, current.value?.fields || [])

async function loadList() {
  const m = await api.meta()
  collections.value = m.collections
  datasources.value = m.datasources || []
}

async function select(name) {
  if (!name) return
  current.value = await api.collection(name)
  if (String(route.params.name) !== name) router.replace(`/modeling/${name}`)
}

async function reloadCurrent() {
  if (!current.value) return
  current.value = await api.collection(current.value.name)
  await loadList()
  refreshNav()
}

function openCreate() {
  editCol.value = false
  Object.assign(colForm, { name: '', title: '', description: '', icon: 'Grid', datasource: datasources.value[0]?.name || 'default' })
  colDlg.value = true
}

function openEditCollection() {
  editCol.value = true
  Object.assign(colForm, {
    name: current.value.name,
    title: current.value.title,
    description: current.value.description,
    icon: current.value.icon || 'Grid',
    datasource: current.value.datasource || 'default'
  })
  colDlg.value = true
}

async function saveCollection() {
  if (!colForm.title.trim()) return ElMessage.warning('请填写数据表名称')
  colSaving.value = true
  try {
    if (editCol.value) {
      await api.updateCollection(colForm.name, colForm)
      ElMessage.success('已保存')
      await reloadCurrent()
    } else {
      if (!/^[a-z][a-z0-9_]{1,40}$/.test(colForm.name)) {
        ElMessage.warning('标识需小写字母开头，2-40 位')
        return
      }
      await api.createCollection(colForm)
      ElMessage.success('数据表已创建，物理表已生成')
      await loadList()
      await select(colForm.name)
      refreshNav()
    }
    colDlg.value = false
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    colSaving.value = false
  }
}

async function removeCollection() {
  try {
    await ElMessageBox.confirm(
      `将删除数据表「${current.value.title}」及其全部数据和字段配置，该操作不可恢复。`,
      '⚠️ 危险操作',
      { type: 'error', confirmButtonText: '确认删除', confirmButtonClass: 'el-button--danger' }
    )
    await api.deleteCollection(current.value.name)
    ElMessage.success('已删除')
    current.value = null
    await loadList()
    refreshNav()
    router.replace('/modeling')
    if (collections.value[0]) select(collections.value[0].name)
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

function openAddField() {
  editingField.value = null
  fieldDlg.value = true
}

function openEditField(row) {
  editingField.value = row
  fieldDlg.value = true
}

async function removeField(row) {
  try {
    await ElMessageBox.confirm(
      `删除字段「${row.title}」会同时移除物理列与已存数据，确定继续？`,
      '删除字段',
      { type: 'warning' }
    )
    await api.deleteField(current.value.name, row.name)
    ElMessage.success('字段已删除')
    await reloadCurrent()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

async function move(row, dir) {
  const list = [...current.value.fields]
  const i = list.findIndex((f) => f.id === row.id)
  const j = i + dir
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j], list[i]]
  await api.reorderFields(current.value.name, list.map((f) => f.id))
  await reloadCurrent()
}

onMounted(async () => {
  await loadList()
  const target = route.params.name || collections.value[0]?.name
  if (target) await select(target)
})
</script>
