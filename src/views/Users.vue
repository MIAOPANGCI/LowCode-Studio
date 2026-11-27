<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">用户与权限</h1>
        <p class="page-desc">三级角色：管理员掌握全局，编辑者负责建设与录数，查看者只能浏览查询。</p>
      </div>
      <el-button type="primary" @click="openCreate">
        <el-icon style="margin-right: 4px"><Plus /></el-icon>新建用户
      </el-button>
    </div>

    <div class="role-cards">
      <div v-for="(r, key) in ROLES" :key="key" class="card role-card" :class="`role-${key}`">
        <div class="row" style="justify-content: space-between">
          <div class="row" style="gap: 8px">
            <div class="role-icon"><el-icon><component :is="roleIcon(key)" /></el-icon></div>
            <div>
              <div style="font-weight: 650">{{ r.label }}</div>
              <div class="tiny mono muted">{{ key }}</div>
            </div>
          </div>
          <span class="tag-soft">{{ countOf(key) }} 人</span>
        </div>
        <div class="tiny" style="color: var(--text-2); line-height: 1.7; margin-top: 10px">{{ r.desc }}</div>
        <div class="role-perms">
          <span v-for="p in permsOf(key)" :key="p" class="perm">{{ p }}</span>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top: 16px">
      <div class="card-head">
        <div class="card-title">账号列表 <span class="card-sub">{{ users.length }} 个账号</span></div>
        <el-input v-model="keyword" placeholder="搜索用户名/姓名" clearable style="width: 200px" size="small">
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
      </div>
      <el-table :data="filtered" style="width: 100%">
        <el-table-column label="用户名" min-width="150">
          <template #default="{ row }">
            <div class="row" style="gap: 8px">
              <div class="avatar-sm">{{ (row.name || row.username).slice(0, 1) }}</div>
              <div>
                <div style="font-weight: 550">{{ row.name }}</div>
                <div class="tiny mono muted">{{ row.username }}</div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="角色" width="130">
          <template #default="{ row }">
            <el-tag size="small" :type="row.role === 'admin' ? 'danger' : row.role === 'manager' ? 'primary' : 'info'" effect="light">
              {{ ROLES[row.role]?.label || row.role }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status ? 'success' : 'info'" effect="plain">{{ row.status ? '启用' : '禁用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="last_login" label="最后登录" width="170">
          <template #default="{ row }">
            <span class="tiny muted">{{ row.last_login || '从未登录' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" align="right">
          <template #default="{ row }">
            <el-button link type="primary" size="small" @click="openEdit(row)">编辑</el-button>
            <el-button link size="small" @click="resetPassword(row)">重置密码</el-button>
            <el-button link type="danger" size="small" :disabled="row.id === auth.user?.id" @click="removeUser(row)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="dlg" :title="editing ? '编辑用户' : '新建用户'" width="480px">
      <el-form :model="form" label-position="top">
        <div class="form-grid">
          <el-form-item label="用户名" required>
            <el-input v-model="form.username" :disabled="!!editing" placeholder="登录账号" />
          </el-form-item>
          <el-form-item label="姓名">
            <el-input v-model="form.name" placeholder="显示名称" />
          </el-form-item>
        </div>
        <el-form-item :label="editing ? '重置密码（留空不改）' : '初始密码'" :required="!editing">
          <el-input v-model="form.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <el-form-item label="角色">
          <el-radio-group v-model="form.role">
            <el-radio-button v-for="(r, k) in ROLES" :key="k" :value="k">{{ r.label }}</el-radio-button>
          </el-radio-group>
          <div class="tiny muted" style="margin-top: 6px">{{ ROLES[form.role]?.desc }}</div>
        </el-form-item>
        <el-form-item v-if="editing" label="账号状态">
          <el-switch v-model="form.status" active-text="启用" inactive-text="禁用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ editing ? '保存' : '创建' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import { auth, ROLES } from '../auth.js'

const users = ref([])
const keyword = ref('')
const dlg = ref(false)
const editing = ref(null)
const saving = ref(false)
const form = reactive({ username: '', name: '', password: '', role: 'viewer', status: true })

const filtered = computed(() => {
  const k = keyword.value.trim()
  if (!k) return users.value
  return users.value.filter((u) => u.username.includes(k) || u.name.includes(k))
})

const countOf = (role) => users.value.filter((u) => u.role === role).length
const roleIcon = (k) => ({ admin: 'Key', manager: 'EditPen', viewer: 'View' })[k] || 'User'
const permsOf = (k) => ({
  admin: ['建模', '设计', '数据', '用户', '备份', '更新'],
  manager: ['建模', '设计', '数据', '导出'],
  viewer: ['浏览', '查询']
})[k] || []

async function load() {
  users.value = await api.users()
}

function openCreate() {
  editing.value = null
  Object.assign(form, { username: '', name: '', password: '', role: 'viewer', status: true })
  dlg.value = true
}

function openEdit(row) {
  editing.value = row
  Object.assign(form, { username: row.username, name: row.name, password: '', role: row.role, status: !!row.status })
  dlg.value = true
}

async function save() {
  saving.value = true
  try {
    if (editing.value) {
      await api.updateUser(editing.value.id, {
        name: form.name,
        role: form.role,
        status: form.status,
        password: form.password || undefined
      })
      ElMessage.success('已保存')
    } else {
      await api.createUser(form)
      ElMessage.success('用户已创建')
    }
    dlg.value = false
    await load()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    saving.value = false
  }
}

async function resetPassword(row) {
  try {
    const { value } = await ElMessageBox.prompt(`为「${row.name}」设置新密码`, '重置密码', {
      inputType: 'password',
      inputPlaceholder: '至少 6 位',
      inputValidator: (v) => (v && v.length >= 6) || '密码至少 6 位'
    })
    await api.updateUser(row.id, { password: value })
    ElMessage.success('密码已重置')
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

async function removeUser(row) {
  try {
    await ElMessageBox.confirm(`删除用户「${row.name}」？该操作不可恢复。`, '删除用户', { type: 'warning' })
    await api.deleteUser(row.id)
    ElMessage.success('已删除')
    await load()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

onMounted(load)
</script>

<style scoped>
.role-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.role-card { padding: 16px 18px; border-top: 3px solid var(--primary); }
.role-admin { border-top-color: #f56c6c; }
.role-manager { border-top-color: #3b6cf6; }
.role-viewer { border-top-color: #909399; }
.role-icon {
  width: 32px; height: 32px; border-radius: 9px; background: var(--panel-2);
  display: flex; align-items: center; justify-content: center; color: var(--text-2);
}
.role-perms { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.perm {
  font-size: 11px; padding: 2px 8px; border-radius: 20px;
  background: var(--panel-2); border: 1px solid var(--line); color: var(--text-2);
}
.avatar-sm {
  width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #5b8bff, #3b6cf6);
  color: #fff; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600;
}
</style>
