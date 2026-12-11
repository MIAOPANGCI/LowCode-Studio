<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">用户与权限</h1>
        <p class="page-desc">
          账号绑定角色，角色决定能看到哪些菜单、哪些页面、页面里的哪些区块与操作。
        </p>
      </div>
      <div class="row">
        <el-button v-if="tab === 'roles'" @click="openRole(null)">
          <el-icon style="margin-right: 4px"><Plus /></el-icon>新建角色
        </el-button>
        <el-button v-else type="primary" @click="openUser(null)">
          <el-icon style="margin-right: 4px"><Plus /></el-icon>新建用户
        </el-button>
      </div>
    </div>

    <el-tabs v-model="tab">
      <!-- 账号 -->
      <el-tab-pane label="账号" name="users">
        <div class="card">
          <div class="card-head">
            <div class="card-title">账号列表 <span class="card-sub">{{ users.length }} 个</span></div>
            <el-input v-model="keyword" placeholder="搜索用户名/姓名" clearable style="width: 200px" size="small">
              <template #prefix><el-icon><Search /></el-icon></template>
            </el-input>
          </div>
          <el-table :data="filteredUsers" style="width: 100%">
            <el-table-column label="用户" min-width="170">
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
            <el-table-column label="角色" width="160">
              <template #default="{ row }">
                <el-tag size="small" :type="row.role === 'admin' ? 'danger' : 'primary'" effect="light">
                  {{ row.role_name || row.role }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="权限概要" min-width="240">
              <template #default="{ row }">
                <span class="tiny muted">{{ summaryOf(row.role) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="90">
              <template #default="{ row }">
                <el-tag size="small" :type="row.status ? 'success' : 'info'" effect="plain">{{ row.status ? '启用' : '禁用' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="220" align="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="openUser(row)">编辑</el-button>
                <el-button link size="small" @click="resetPassword(row)">重置密码</el-button>
                <el-button link type="danger" size="small" :disabled="row.id === auth.user?.id" @click="removeUser(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- 角色 -->
      <el-tab-pane label="角色与页面权限" name="roles">
        <div class="role-grid">
          <div v-for="r in roles" :key="r.key" class="card role-card">
            <div class="row" style="justify-content: space-between">
              <div class="row" style="gap: 9px">
                <div class="role-icon"><el-icon><component :is="roleIcon(r.key)" /></el-icon></div>
                <div>
                  <div class="row" style="gap: 6px">
                    <span style="font-weight: 650">{{ r.name }}</span>
                    <el-tag v-if="r.is_system" size="small" effect="plain" type="info">内置</el-tag>
                  </div>
                  <div class="tiny mono muted">{{ r.key }} · {{ userCountOf(r.key) }} 个账号</div>
                </div>
              </div>
              <div class="row" style="gap: 4px">
              <el-button
                v-if="r.key !== 'admin'"
                text
                size="small"
                @click="openRole(r)"
              >编辑权限</el-button>
              <el-dropdown trigger="click" @command="(c) => onRoleCommand(c, r)">
                <el-button text size="small"><el-icon><MoreFilled /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="edit" :disabled="r.key === 'admin'">
                    编辑权限{{ r.key === 'admin' ? '（固定为全部）' : '' }}
                  </el-dropdown-item>
                    <el-dropdown-item command="copy">复制为新角色</el-dropdown-item>
                    <el-dropdown-item command="delete" :disabled="r.is_system" divided>删除</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
              </div>
            </div>

            <div class="tiny" style="color: var(--text-2); line-height: 1.7; margin-top: 10px">
              {{ r.description || '暂无说明' }}
            </div>

            <div class="perm-tags">
              <span class="perm" :class="{ off: !r.perms.canDesign }">建模设计</span>
              <span class="perm" :class="{ off: !r.perms.canWrite }">数据写入</span>
              <span class="perm" :class="{ off: !r.perms.canExport }">导出</span>
              <span class="perm">{{ pageScopeText(r) }}</span>
              <span class="perm" :class="{ off: r.perms.dataScope !== 'own' }">仅本人数据</span>
            </div>
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>

    <!-- 用户编辑 -->
    <el-dialog v-model="userDlg" :title="editingUser ? '编辑用户' : '新建用户'" width="480px">
      <el-form :model="userForm" label-position="top">
        <div class="form-grid">
          <el-form-item label="用户名" required>
            <el-input v-model="userForm.username" :disabled="!!editingUser" placeholder="登录账号" />
          </el-form-item>
          <el-form-item label="姓名">
            <el-input v-model="userForm.name" placeholder="显示名称" />
          </el-form-item>
        </div>
        <el-form-item :label="editingUser ? '重置密码（留空不改）' : '初始密码'" :required="!editingUser">
          <el-input v-model="userForm.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="userForm.role" style="width: 100%">
            <el-option v-for="r in roles" :key="r.key" :label="r.name" :value="r.key">
              <span>{{ r.name }}</span>
              <span class="tiny muted mono" style="float: right">{{ r.key }}</span>
            </el-option>
          </el-select>
          <div class="tiny muted" style="margin-top: 6px">{{ roleDesc(userForm.role) }}</div>
        </el-form-item>
        <el-form-item v-if="editingUser" label="账号状态">
          <el-switch
            v-model="userForm.status"
            active-text="启用"
            inactive-text="禁用"
            :disabled="editingUser.id === auth.user?.id"
          />
          <div v-if="editingUser.id === auth.user?.id" class="tiny muted" style="margin-top: 4px">
            当前登录账号不能停用自己，需要其他管理员操作
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="userDlg = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveUser">{{ editingUser ? '保存' : '创建' }}</el-button>
      </template>
    </el-dialog>

    <!-- 角色编辑（权限矩阵） -->
    <el-drawer v-model="roleDlg" :title="editingRole ? `编辑角色 · ${roleForm.name}` : '新建角色'" size="720px">
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="角色名称" required>
            <el-input v-model="roleForm.name" placeholder="例如：车间主管" />
          </el-form-item>
          <el-form-item label="角色标识" required>
            <el-input v-model="roleForm.key" :disabled="!!editingRole" placeholder="supervisor" class="mono" />
          </el-form-item>
        </div>
        <el-form-item label="说明">
          <el-input v-model="roleForm.description" type="textarea" :rows="2" placeholder="这个角色负责什么" />
        </el-form-item>

        <el-divider content-position="left"><span class="tiny">基础能力</span></el-divider>
        <div class="cap-row">
          <div class="cap-item">
            <el-switch v-model="roleForm.perms.canDesign" />
            <div>
              <div style="font-weight: 550">建模与设计</div>
              <div class="tiny muted">建表、改字段、设计页面与自动化</div>
            </div>
          </div>
          <div class="cap-item">
            <el-switch v-model="roleForm.perms.canWrite" />
            <div>
              <div style="font-weight: 550">数据写入</div>
              <div class="tiny muted">新建、编辑、删除、批量删除、执行脚本</div>
            </div>
          </div>
          <div class="cap-item">
            <el-switch v-model="roleForm.perms.canExport" />
            <div>
              <div style="font-weight: 550">导出数据</div>
              <div class="tiny muted">导出 CSV、使用导出模板</div>
            </div>
          </div>
        </div>

        <el-divider content-position="left"><span class="tiny">数据范围</span></el-divider>
        <div class="panel-row" style="justify-content: flex-start; gap: 14px">
          <el-radio-group v-model="roleForm.perms.dataScope" size="default">
            <el-radio-button value="all">全部数据</el-radio-button>
            <el-radio-button value="own">仅本人创建</el-radio-button>
          </el-radio-group>
          <span class="tiny muted">
            {{ roleForm.perms.dataScope === 'own'
              ? '列表、导出都只包含自己创建的记录（管理员不受限）'
              : '能看到数据表里的所有记录' }}
          </span>
        </div>

        <el-divider content-position="left"><span class="tiny">可访问菜单</span></el-divider>
        <el-checkbox-group v-model="roleForm.perms.menus">
          <el-checkbox value="dashboard">工作台</el-checkbox>
          <el-checkbox value="modeling">数据建模</el-checkbox>
          <el-checkbox value="designer">页面设计</el-checkbox>
          <el-checkbox value="flows">自动化流程</el-checkbox>
        </el-checkbox-group>
        <div class="tiny muted" style="margin-top: 4px">用户管理与系统设置仅管理员可见。</div>

        <el-divider content-position="left"><span class="tiny">页面与区块权限</span></el-divider>
        <div class="panel-row" style="justify-content: flex-start; gap: 10px">
          <el-switch v-model="allPages" active-text="全部页面" inactive-text="按页面授权" />
          <span class="tiny muted">「全部页面」包含以后新增的页面</span>
        </div>

        <div v-if="!allPages" class="page-perm-list">
          <div v-for="p in catalog" :key="p.id" class="page-perm">
            <div class="row" style="justify-content: space-between">
              <el-checkbox :model-value="!!pageCfg[p.id]" @change="(v) => togglePage(p, v)">
                {{ p.title }}
              </el-checkbox>
              <span class="tiny muted">{{ p.blocks.length }} 个区块</span>
            </div>

            <div v-if="pageCfg[p.id]" class="page-perm-body">
              <div class="tiny muted" style="margin-bottom: 4px">可见区块</div>
              <el-checkbox-group v-model="pageCfg[p.id].blocks">
                <el-checkbox value="*">全部区块</el-checkbox>
                <el-checkbox v-for="b in p.blocks" :key="b.id" :value="String(b.id)">{{ b.title }}</el-checkbox>
              </el-checkbox-group>

              <div class="tiny muted" style="margin: 10px 0 4px">可用操作</div>
              <el-checkbox-group v-model="pageCfg[p.id].actions">
                <el-checkbox value="*">全部操作</el-checkbox>
                <el-checkbox v-for="t in actionOptions(p)" :key="t" :value="t">{{ ACTION_LABEL[t] || t }}</el-checkbox>
              </el-checkbox-group>
            </div>
          </div>
        </div>
        <el-empty v-if="!allPages && !catalog.length" description="还没有页面" :image-size="60" />
      </el-form>

      <template #footer>
        <el-button @click="roleDlg = false">取消</el-button>
        <el-button type="primary" :loading="savingRole" @click="saveRole">保存角色</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import { auth } from '../auth.js'

const tab = ref('users')
const users = ref([])
const roles = ref([])
const catalog = ref([])
const keyword = ref('')

const userDlg = ref(false)
const editingUser = ref(null)
const saving = ref(false)
const userForm = reactive({ username: '', name: '', password: '', role: 'viewer', status: true })

const roleDlg = ref(false)
const editingRole = ref(null)
const savingRole = ref(false)
const allPages = ref(true)
const pageCfg = reactive({})
const roleForm = reactive({
  key: '',
  name: '',
  description: '',
  perms: { menus: ['dashboard'], canDesign: false, canWrite: false, canExport: false, dataScope: 'all', pages: '*' }
})

const ACTION_LABEL = {
  create: '新建',
  edit: '编辑',
  delete: '删除',
  bulkDelete: '批量删除',
  export: '导出',
  refresh: '刷新',
  script: '脚本操作',
  request: '接口调用',
  noop: '占位'
}

const filteredUsers = computed(() => {
  const k = keyword.value.trim()
  if (!k) return users.value
  return users.value.filter((u) => u.username.includes(k) || u.name.includes(k))
})

const userCountOf = (key) => users.value.filter((u) => u.role === key).length
const roleIcon = (k) => (k === 'admin' ? 'Key' : k === 'manager' ? 'EditPen' : k === 'viewer' ? 'View' : 'Avatar')
const roleDesc = (key) => roles.value.find((r) => r.key === key)?.description || ''

const pageScopeText = (r) => {
  if (r.perms.pages === '*') return '全部页面'
  const n = Object.keys(r.perms.pages || {}).length
  return n ? `${n} 个页面` : '无页面'
}

const summaryOf = (key) => {
  const r = roles.value.find((x) => x.key === key)
  if (!r) return '—'
  const bits = []
  if (r.perms.canDesign) bits.push('可设计')
  if (r.perms.canWrite) bits.push('可写入')
  if (r.perms.canExport) bits.push('可导出')
  bits.push(pageScopeText(r))
  return bits.join(' · ')
}

const actionOptions = (page) => {
  const set = new Set()
  for (const b of page.blocks) for (const t of b.actionTypes) set.add(t)
  if (!set.size) ['create', 'edit', 'delete', 'export', 'refresh'].forEach((t) => set.add(t))
  return [...set]
}

async function load() {
  const [u, r, c] = await Promise.all([api.users(), api.roles(), api.permissionsCatalog()])
  users.value = u
  roles.value = r
  catalog.value = c
}

function openUser(row) {
  editingUser.value = row
  Object.assign(userForm, {
    username: row?.username || '',
    name: row?.name || '',
    password: '',
    role: row?.role || roles.value[0]?.key || 'viewer',
    status: row ? !!row.status : true
  })
  userDlg.value = true
}

async function saveUser() {
  saving.value = true
  try {
    if (editingUser.value) {
      await api.updateUser(editingUser.value.id, {
        name: userForm.name,
        role: userForm.role,
        status: userForm.status,
        password: userForm.password || undefined
      })
      ElMessage.success('已保存')
    } else {
      await api.createUser(userForm)
      ElMessage.success('用户已创建')
    }
    userDlg.value = false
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

/* -------------------------------- 角色 ---------------------------------- */

function openRole(role, copy = false) {
  editingRole.value = copy ? null : role
  const p = role?.perms || {
    menus: ['dashboard'],
    canDesign: false,
    canWrite: false,
    canExport: false,
    dataScope: 'all',
    pages: '*'
  }
  Object.assign(roleForm, {
    key: copy ? '' : role?.key || '',
    name: copy ? `${role.name} 副本` : role?.name || '',
    description: role?.description || '',
    perms: {
      menus: [...(p.menus || ['dashboard'])],
      canDesign: !!p.canDesign,
      canWrite: !!p.canWrite,
      canExport: !!p.canExport,
      dataScope: p.dataScope === 'own' ? 'own' : 'all',
      pages: p.pages === '*' ? '*' : { ...(p.pages || {}) }
    }
  })
  allPages.value = roleForm.perms.pages === '*'
  Object.keys(pageCfg).forEach((k) => delete pageCfg[k])
  if (!allPages.value) {
    for (const [pid, cfg] of Object.entries(roleForm.perms.pages)) {
      pageCfg[pid] = {
        blocks: [...(cfg.blocks || [])],
        actions: [...(cfg.actions || [])]
      }
    }
  }
  roleDlg.value = true
}

function togglePage(page, checked) {
  if (checked) pageCfg[page.id] = { blocks: ['*'], actions: ['*'] }
  else delete pageCfg[page.id]
}

async function saveRole() {
  if (!roleForm.name.trim()) return ElMessage.warning('请填写角色名称')
  if (!editingRole.value && !/^[a-z][a-z0-9_]{1,20}$/.test(roleForm.key)) {
    return ElMessage.warning('角色标识需小写字母开头，2-20 位')
  }
  const perms = {
    menus: roleForm.perms.menus,
    canDesign: roleForm.perms.canDesign,
    canWrite: roleForm.perms.canWrite,
    canExport: roleForm.perms.canExport,
    dataScope: roleForm.perms.dataScope === 'own' ? 'own' : 'all',
    pages: allPages.value ? '*' : { ...pageCfg }
  }
  savingRole.value = true
  try {
    if (editingRole.value) await api.updateRole(editingRole.value.key, { name: roleForm.name, description: roleForm.description, perms })
    else await api.createRole({ key: roleForm.key, name: roleForm.name, description: roleForm.description, perms })
    ElMessage.success('角色已保存')
    roleDlg.value = false
    await load()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    savingRole.value = false
  }
}

async function onRoleCommand(cmd, r) {
  if (cmd === 'edit') {
    if (r.key === 'admin') {
      ElMessage.info('管理员权限固定为全部，不可修改')
      return
    }
    openRole(r)
  }
  else if (cmd === 'copy') openRole(r, true)
  else if (cmd === 'delete') {
    try {
      await ElMessageBox.confirm(`删除角色「${r.name}」？`, '删除角色', { type: 'warning' })
      await api.deleteRole(r.key)
      ElMessage.success('已删除')
      await load()
    } catch (e) {
      if (e !== 'cancel') ElMessage.error(e.message)
    }
  }
}

onMounted(load)
</script>

<style scoped>
.role-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.role-card { padding: 16px 18px; }
.role-icon {
  width: 32px; height: 32px; border-radius: 9px; background: var(--primary-soft); color: var(--primary);
  display: flex; align-items: center; justify-content: center; flex: 0 0 32px;
}
.perm-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.perm { font-size: 11px; padding: 2px 8px; border-radius: 20px; background: var(--primary-soft); color: var(--primary); border: 1px solid var(--primary-line); }
.perm.off { background: var(--panel-2); color: var(--text-3); border-color: var(--line); text-decoration: line-through; }
.cap-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.cap-item { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--panel-2); }
.page-perm-list { display: flex; flex-direction: column; gap: 10px; }
.page-perm { border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; background: var(--panel); }
.page-perm-body { margin-top: 8px; padding: 10px 12px; background: var(--panel-2); border-radius: 8px; }
.avatar-sm {
  width: 28px; height: 28px; border-radius: 50%; background: linear-gradient(135deg, #5b8bff, #3b6cf6);
  color: #fff; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600;
}
</style>
