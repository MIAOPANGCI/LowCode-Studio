<template>
  <router-view v-if="route.meta.public" />

  <div v-else class="shell">
    <aside class="sidebar">
      <div class="brand">
        <img v-if="settings.logo" :src="settings.logo" class="brand-logo" alt="logo" />
        <div v-else class="brand-mark">L</div>
        <div>
          {{ settings.title || 'LowCode Studio' }}
          <small>META DRIVEN</small>
        </div>
      </div>

      <nav class="nav">
        <div class="nav-group">构建</div>
        <router-link to="/" class="nav-item" :class="{ active: route.name === 'dashboard' }">
          <el-icon><HomeFilled /></el-icon> 工作台
        </router-link>
        <router-link v-if="hasMenu('modeling')" to="/modeling" class="nav-item" :class="{ active: route.name === 'modeling' }">
          <el-icon><Coin /></el-icon> 数据建模
          <span class="grow" />
          <span class="tiny" style="color: #66718a">{{ meta.collections.length }}</span>
        </router-link>
        <router-link v-if="hasMenu('designer')" to="/designer" class="nav-item" :class="{ active: route.name === 'designer' || route.name === 'designerList' }">
          <el-icon><Grid /></el-icon> 页面设计
          <span class="grow" />
          <span class="tiny" style="color: #66718a">{{ pages.length }}</span>
        </router-link>
        <router-link v-if="hasMenu('flows')" to="/flows" class="nav-item" :class="{ active: route.name === 'flows' }">
          <el-icon><MagicStick /></el-icon> 自动化流程
        </router-link>

        <div class="nav-group">应用</div>
        <router-link
          v-for="p in pages"
          :key="p.id"
          :to="`/app/${p.id}`"
          class="nav-item"
          :class="{ active: route.name === 'runtime' && String(route.params.id) === String(p.id) }"
        >
          <span class="dot" />
          <span class="grow ellipsis">{{ p.title }}</span>
          <el-tag v-if="p.is_home" size="small" effect="plain" style="height: 17px; padding: 0 5px; font-size: 10px">首页</el-tag>
        </router-link>

        <template v-if="isAdmin()">
          <div class="nav-group">系统</div>
          <router-link to="/users" class="nav-item" :class="{ active: route.name === 'users' }">
            <el-icon><UserFilled /></el-icon> 用户与权限
          </router-link>
          <router-link to="/logs" class="nav-item" :class="{ active: route.name === 'logs' }">
            <el-icon><Tickets /></el-icon> 操作日志
          </router-link>
          <router-link to="/settings" class="nav-item" :class="{ active: route.name === 'settings' }">
            <el-icon><Setting /></el-icon> 系统设置
          </router-link>
        </template>
      </nav>

      <div class="sidebar-foot">
        <el-dropdown trigger="click" @command="onUserCommand">
          <div class="user-chip">
            <div class="avatar">{{ (auth.user?.name || 'U').slice(0, 1) }}</div>
            <div class="grow" style="min-width: 0">
              <div class="ellipsis" style="color: #dfe6f2; font-size: 12.5px">{{ auth.user?.name }}</div>
              <div class="tiny" style="color: #66718a">{{ roleLabel }}</div>
            </div>
            <el-icon style="color: #66718a"><ArrowUp /></el-icon>
          </div>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="changelog">版本 v{{ version }}</el-dropdown-item>
              <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="crumb">
          <span>{{ route.name === 'runtime' ? '应用' : route.meta.admin ? '系统' : '构建' }}</span>
          <span class="sep">/</span>
          <b>{{ crumbTitle }}</b>
        </div>
        <div class="row" style="gap: 10px">
          <el-tag v-if="!canWrite()" size="small" type="warning" effect="plain">只读模式</el-tag>
          <span class="tag-soft mono">{{ meta.collections.length }} 表 / {{ pages.length }} 页面</span>
          <el-button v-if="canWrite()" text bg @click="$router.push('/designer')">
            <el-icon style="margin-right: 4px"><SetUp /></el-icon> 设计器
          </el-button>
        </div>
      </header>

      <main class="content" :class="{ flush: route.name === 'designer' }">
        <router-view :key="route.fullPath" />
      </main>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, provide, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from './api.js'
import { auth, clearAuth, isAdmin, canWrite, hasMenu, syncPerms, ROLE_LABEL } from './auth.js'
import { applyTheme } from './theme.js'

const route = useRoute()
const router = useRouter()
const pages = ref([])
const meta = ref({ collections: [], pages: [] })
const settings = ref({ title: 'LowCode Studio', logo: '', theme: 'auto', accent: '#3b6cf6' })
const version = ref('0.2.0')

const roleLabel = computed(() => auth.user?.role_name || ROLE_LABEL[auth.user?.role] || '')
const crumbTitle = computed(() => {
  if (route.name === 'runtime') {
    return pages.value.find((p) => String(p.id) === String(route.params.id))?.title || '应用页面'
  }
  return route.meta.title || ''
})

async function load() {
  if (route.meta.public) return
  try {
    const [m, p] = await Promise.all([api.meta(), api.pages()])
    meta.value = m
    pages.value = p
    if (m.me) syncPerms(m.me)
  } catch (e) {
    console.error(e)
  }
}

async function loadSettings() {
  try {
    settings.value = await api.publicSettings()
    applyTheme(settings.value)
  } catch {}
}

provide('refreshNav', load)
provide('settings', settings)
provide('reloadSettings', loadSettings)

onMounted(async () => {
  await loadSettings()
  const mql = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (settings.value.theme === 'auto') applyTheme(settings.value)
  }
  mql.addEventListener('change', onChange)
  onUnmounted(() => mql.removeEventListener('change', onChange))
})

watch(() => route.fullPath, load, { immediate: true })
watch(() => route.fullPath, loadSettings)

async function onUserCommand(cmd) {
  if (cmd === 'logout') {
    try {
      await ElMessageBox.confirm('确定退出登录？', '退出', { type: 'warning' })
      clearAuth()
      router.replace('/login')
    } catch {}
  } else if (cmd === 'changelog') {
    try {
      const { content } = await api.changelog()
      ElMessageBox.alert(
        `<pre style="max-height:60vh;overflow:auto;white-space:pre-wrap;font-size:12px;line-height:1.7">${content.replace(/</g, '&lt;')}</pre>`,
        `更新日志 · v${version.value}`,
        { dangerouslyUseHTMLString: true, confirmButtonText: '知道了' }
      )
    } catch (e) {
      ElMessage.error(e.message)
    }
  }
}
</script>

<style scoped>
.brand-logo { width: 26px; height: 26px; border-radius: 7px; object-fit: contain; background: #fff; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.user-chip { display: flex; align-items: center; gap: 9px; cursor: pointer; padding: 4px 2px; border-radius: 8px; }
.user-chip:hover { background: rgba(255, 255, 255, 0.05); }
.avatar {
  width: 28px; height: 28px; border-radius: 50%; flex: 0 0 28px;
  background: linear-gradient(135deg, #5b8bff, #3b6cf6); color: #fff;
  display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 600;
}
</style>
