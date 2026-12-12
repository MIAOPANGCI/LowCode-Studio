<template>
  <div class="share-page">
    <header class="share-head">
      <div class="row" style="gap: 10px">
        <div class="brand-mark" style="width: 28px; height: 28px; font-size: 13px">L</div>
        <div>
          <div style="font-weight: 650; font-size: 15px">{{ page?.page?.title || '数据分享' }}</div>
          <div class="tiny muted">
            <el-icon style="vertical-align: -2px"><View /></el-icon>
            只读分享 · 仅可浏览与查询
          </div>
        </div>
      </div>
      <div class="row" style="gap: 10px">
        <el-tag v-if="page?.expires_at" size="small" effect="plain" type="warning">
          有效期至 {{ page.expires_at }}
        </el-tag>
        <el-tag v-else size="small" effect="plain">长期有效</el-tag>
        <span class="tiny muted">由 {{ page?.created_by || '管理员' }} 分享</span>
      </div>
    </header>

    <main class="share-body">
      <div v-if="error" class="card" style="padding: 50px">
        <el-result icon="warning" :title="expired ? '链接已失效' : '链接不可用'" :sub-title="error">
          <template #extra>
            <div class="tiny muted">该分享可能已被删除、停用或到期，请联系分享人重新生成。</div>
            <el-button style="margin-top: 14px" @click="reloadPage">重新加载</el-button>
          </template>
        </el-result>
      </div>

      <template v-else-if="page">
        <div v-for="b in page.blocks" :key="b.id" class="share-block">
          <div v-if="b.type === 'table'" class="card" style="overflow: hidden; width: 100%">
            <SchemaTable
              :name="b.collection_name"
              :config="b.config"
              :block-title="b.title"
              :read-only="true"
              :share-token="token"
            />
          </div>
          <div v-else class="card">
            <div class="card-body">
              <div v-if="b.title" class="card-title" style="margin-bottom: 8px">{{ b.title }}</div>
              <div class="rich" v-html="renderMd(b.config.content)" />
            </div>
          </div>
        </div>
        <div v-if="!page.blocks.length" class="card" style="padding: 40px">
          <el-empty description="该页面没有可分享的区块" />
        </div>
      </template>

      <div v-else style="padding: 80px; text-align: center" v-loading="loading">
        <span class="muted">加载中…</span>
      </div>
    </main>

    <footer class="share-foot">
      <span class="tiny muted">本页面为只读分享，数据实时来自系统</span>
      <span class="tiny muted mono">LowCode Studio</span>
    </footer>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import api from '../api.js'
import SchemaTable from '../components/SchemaTable.vue'

const route = useRoute()
const token = ref(route.params.token)
const page = ref(null)
const error = ref('')
const expired = ref(false)
const loading = ref(true)
let timer = null

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const renderMd = (text = '') =>
  escapeHtml(text)
    .replace(/^### (.*)$/gm, '<h4>$1</h4>')
    .replace(/^## (.*)$/gm, '<h3>$1</h3>')
    .replace(/^# (.*)$/gm, '<h2>$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/- (.*)$/gm, '<li>$1</li>')
    .replace(/\n/g, '<br/>')

function reloadPage() {
  location.reload()
}

async function checkAlive() {
  try {
    await api.shareStatus(token.value)
  } catch (e) {
    expired.value = true
    page.value = null
    error.value = e.message || '分享链接已失效'
  }
}

onMounted(async () => {
  try {
    page.value = await api.sharePage(token.value)
  } catch (e) {
    error.value = e.message
    expired.value = true
  } finally {
    loading.value = false
  }
  // 每 10 秒检查一次，链接被删除/停用/到期后立即提示
  timer = setInterval(checkAlive, 10000)
  document.addEventListener('visibilitychange', onVisible)
})

function onVisible() {
  if (!document.hidden) checkAlive()
}

onUnmounted(() => {
  if (timer) clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<style scoped>
.share-page { min-height: 100vh; background: var(--bg); display: flex; flex-direction: column; }
.share-head {
  height: 60px; background: var(--panel); border-bottom: 1px solid var(--line);
  display: flex; align-items: center; justify-content: space-between; padding: 0 24px; gap: 16px;
}
.share-body { flex: 1; padding: 20px 24px; width: 100%; max-width: 1680px; margin: 0 auto; }
.share-block { margin-bottom: 16px; width: 100%; }
.share-block > .card { width: 100%; }
@media (max-width: 900px) {
  .share-body { padding: 14px; }
}
.share-foot {
  height: 44px; border-top: 1px solid var(--line); display: flex; align-items: center;
  justify-content: space-between; padding: 0 24px; background: var(--panel);
}
.rich { font-size: 13.5px; line-height: 1.85; color: var(--text-2); }
</style>
