<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">页面设计</h1>
        <p class="page-desc">每个页面由若干区块组成，区块绑定数据表并配置列、表单字段与操作按钮。</p>
      </div>
      <el-button type="primary" @click="openCreate">
        <el-icon style="margin-right: 4px"><Plus /></el-icon>新建页面
      </el-button>
    </div>

    <div class="page-grid">
      <div v-for="p in pages" :key="p.id" class="card page-card">
        <div class="page-card-top">
          <div class="page-icon"><component :is="p.icon || 'Document'" /></div>
          <div class="grow">
            <div class="row" style="gap: 6px">
              <span style="font-weight: 650; font-size: 14.5px">{{ p.title }}</span>
              <el-tag v-if="p.is_home" size="small" effect="plain">首页</el-tag>
            </div>
            <div class="tiny muted mono" style="margin-top: 3px">{{ p.name }}</div>
          </div>
          <el-dropdown trigger="click" @command="(c) => onCommand(c, p)">
            <el-button text><el-icon><MoreFilled /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="home" :disabled="!!p.is_home">设为首页</el-dropdown-item>
                <el-dropdown-item command="share">分享（只读）</el-dropdown-item>
                <el-dropdown-item command="edit">重命名</el-dropdown-item>
                <el-dropdown-item command="delete" divided>删除页面</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>

        <div class="page-card-meta">
          <span class="tag-soft">{{ p.block_count }} 个区块</span>
          <span class="tag-soft mono">/app/{{ p.id }}</span>
        </div>

        <div class="row" style="gap: 8px; margin-top: 14px">
          <el-button type="primary" plain size="small" style="flex: 1" @click="$router.push(`/designer/${p.id}`)">
            <el-icon style="margin-right: 4px"><SetUp /></el-icon>设计
          </el-button>
          <el-button size="small" style="flex: 1" @click="$router.push(`/app/${p.id}`)">
            <el-icon style="margin-right: 4px"><View /></el-icon>预览
          </el-button>
        </div>
      </div>

      <div class="card page-card add-card" @click="openCreate">
        <el-icon style="font-size: 22px"><Plus /></el-icon>
        <span>新建页面</span>
      </div>
    </div>

    <div v-if="!pages.length" style="margin-top: 40px">
      <el-empty description="还没有页面，先创建一个吧" :image-size="90" />
    </div>

    <el-dialog v-model="dlg" :title="editing ? '编辑页面' : '新建页面'" width="480px">
      <el-form :model="form" label-position="top">
        <el-form-item label="页面名称" required>
          <el-input v-model="form.title" placeholder="例如：客户运营" />
        </el-form-item>
        <el-form-item label="图标">
          <el-select v-model="form.icon" style="width: 100%">
            <el-option v-for="i in icons" :key="i" :label="i" :value="i">
              <el-icon style="margin-right: 6px"><component :is="i" /></el-icon>{{ i }}
            </el-option>
          </el-select>
        </el-form-item>
        <el-checkbox v-model="form.is_home" :disabled="editing && editing.is_home">设为首页</el-checkbox>
      </el-form>
      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" @click="save">{{ editing ? '保存' : '创建并设计' }}</el-button>
      </template>
    </el-dialog>

    <ShareDialog v-model="shareDlg" :page="sharePage" />
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, inject } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import ShareDialog from '../components/ShareDialog.vue'

const router = useRouter()
const refreshNav = inject('refreshNav', () => {})
const pages = ref([])
const dlg = ref(false)
const editing = ref(null)
const shareDlg = ref(false)
const sharePage = ref(null)
const form = reactive({ title: '', icon: 'Document', is_home: false })
const icons = ['Document', 'User', 'Tickets', 'Grid', 'DataAnalysis', 'Files', 'Setting']

async function load() {
  pages.value = await api.pages()
}

function openCreate() {
  editing.value = null
  Object.assign(form, { title: '', icon: 'Document', is_home: false })
  dlg.value = true
}

async function save() {
  if (!form.title.trim()) return ElMessage.warning('请填写页面名称')
  try {
    if (editing.value) {
      await api.updatePage(editing.value.id, { title: form.title, icon: form.icon })
      ElMessage.success('已保存')
      dlg.value = false
      await load()
      refreshNav()
    } else {
      const res = await api.createPage({ ...form, name: `page_${Date.now()}` })
      ElMessage.success('页面已创建')
      dlg.value = false
      await load()
      refreshNav()
      router.push(`/designer/${res.page.id}`)
    }
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function onCommand(cmd, p) {
  if (cmd === 'home') {
    await api.updatePage(p.id, { is_home: 1 })
    await load()
    refreshNav()
    ElMessage.success('已设为首页')
  } else if (cmd === 'share') {
    sharePage.value = p
    shareDlg.value = true
  } else if (cmd === 'edit') {
    editing.value = p
    Object.assign(form, { title: p.title, icon: p.icon, is_home: !!p.is_home })
    dlg.value = true
  } else if (cmd === 'delete') {
    try {
      await ElMessageBox.confirm(`删除页面「${p.title}」及其所有区块配置？`, '删除页面', { type: 'warning' })
      await api.deletePage(p.id)
      ElMessage.success('已删除')
      await load()
      refreshNav()
    } catch (e) {
      if (e !== 'cancel') ElMessage.error(e.message)
    }
  }
}

onMounted(load)
</script>

<style scoped>
.page-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 16px; }
.page-card { padding: 18px; }
.page-card-top { display: flex; align-items: flex-start; gap: 12px; }
.page-icon {
  width: 38px; height: 38px; border-radius: 10px; flex: 0 0 38px;
  background: linear-gradient(135deg, #eef3ff, #e2ebff); color: var(--primary);
  display: flex; align-items: center; justify-content: center; font-size: 18px;
}
.page-card-meta { display: flex; gap: 8px; margin-top: 14px; }
.add-card {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
  min-height: 176px; border-style: dashed; cursor: pointer; color: var(--text-3);
  box-shadow: none; background: transparent;
}
.add-card:hover { color: var(--primary); border-color: var(--primary); background: var(--primary-soft); }
</style>
