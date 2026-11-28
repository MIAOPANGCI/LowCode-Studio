<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">操作日志</h1>
        <p class="page-desc">
          记录谁（账户）、从哪（IP）、在什么时候做了什么操作。写操作全部记录，读取只记录单条详情与导出。
        </p>
      </div>
      <div class="row">
        <el-button size="small" @click="load">
          <el-icon style="margin-right: 4px"><Refresh /></el-icon>刷新
        </el-button>
        <el-button size="small" :disabled="!total" @click="exportCsv">
          <el-icon style="margin-right: 4px"><Download /></el-icon>导出 CSV
        </el-button>
        <el-button size="small" type="danger" plain @click="clearAll">
          <el-icon style="margin-right: 4px"><Delete /></el-icon>清空日志
        </el-button>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-mini">
        <div class="sm-label">日志总数</div>
        <div class="sm-value">{{ summary.total || 0 }}</div>
      </div>
      <div class="stat-mini">
        <div class="sm-label">活跃账户</div>
        <div class="sm-value">{{ (summary.users || []).length }}</div>
      </div>
      <div class="stat-mini">
        <div class="sm-label">来源 IP</div>
        <div class="sm-value">{{ (summary.ips || []).length }}</div>
      </div>
      <div class="stat-mini wide">
        <div class="sm-label">最近的活动账户</div>
        <div class="sm-tags">
          <span v-for="u in (summary.users || []).slice(0, 4)" :key="u.username" class="chip">
            {{ u.name || u.username }}<span class="mono muted"> · {{ u.n }}</span>
          </span>
          <span v-if="!(summary.users || []).length" class="tiny muted">暂无</span>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title">操作记录 <span class="card-sub">共 {{ total }} 条</span></div>
        <div class="filters">
          <el-input v-model="filters.username" placeholder="账户/姓名" clearable size="small" style="width: 150px" @keyup.enter="search">
            <template #prefix><el-icon><User /></el-icon></template>
          </el-input>
          <el-input v-model="filters.ip" placeholder="IP" clearable size="small" style="width: 130px" @keyup.enter="search" />
          <el-select v-model="filters.method" placeholder="方式" clearable size="small" style="width: 100px">
            <el-option label="POST" value="POST" />
            <el-option label="PUT" value="PUT" />
            <el-option label="DELETE" value="DELETE" />
            <el-option label="GET" value="GET" />
          </el-select>
          <el-date-picker
            v-model="filters.range"
            type="daterange"
            size="small"
            value-format="YYYY-MM-DD"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            style="width: 230px"
          />
          <el-input v-model="filters.q" placeholder="操作/路径关键字" clearable size="small" style="width: 170px" @keyup.enter="search" />
          <el-button type="primary" size="small" @click="search">查询</el-button>
          <el-button size="small" @click="reset">重置</el-button>
        </div>
      </div>

      <el-table v-loading="loading" :data="rows" style="width: 100%" size="small">
        <el-table-column label="时间" width="164">
          <template #default="{ row }"><span class="mono tiny">{{ row.created_at }}</span></template>
        </el-table-column>
        <el-table-column label="账户" width="150">
          <template #default="{ row }">
            <div class="row" style="gap: 8px">
              <div class="avatar-xs">{{ (row.name || row.username || '?').slice(0, 1) }}</div>
              <div style="min-width: 0">
                <div class="ellipsis" style="font-weight: 550">{{ row.name || row.username || '匿名' }}</div>
                <div class="tiny mono muted ellipsis">{{ row.username || '—' }}</div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="角色" width="92">
          <template #default="{ row }">
            <el-tag v-if="row.role" size="small" effect="light" :type="row.role === 'admin' ? 'danger' : 'info'">
              {{ ROLE_LABEL[row.role] || row.role }}
            </el-tag>
            <span v-else class="muted tiny">—</span>
          </template>
        </el-table-column>
        <el-table-column label="IP" width="130">
          <template #default="{ row }"><span class="mono tiny">{{ row.ip || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="方式" width="88">
          <template #default="{ row }">
            <span class="method" :class="'m-' + row.method.toLowerCase()">{{ row.method }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="200">
          <template #default="{ row }">
            <div>{{ row.summary || '—' }}</div>
            <div class="tiny mono muted ellipsis" style="max-width: 320px">{{ row.path }}</div>
          </template>
        </el-table-column>
        <el-table-column label="结果" width="96" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status < 400 ? 'success' : 'danger'" effect="light">
              {{ row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="耗时" width="86" align="right">
          <template #default="{ row }">
            <span class="tiny mono" :class="{ slow: row.duration_ms > 800 }">{{ row.duration_ms }} ms</span>
          </template>
        </el-table-column>
        <template #empty>
          <div class="empty">
            <el-icon><Tickets /></el-icon>
            <div>还没有操作记录</div>
            <div class="tiny muted">新增、修改、删除数据或修改配置后，这里会出现对应记录</div>
          </div>
        </template>
      </el-table>

      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[20, 50, 100, 200]"
          layout="total, sizes, prev, pager, next"
          background
          small
          @size-change="load"
          @current-change="load"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import api from '../api.js'
import { ROLE_LABEL } from '../auth.js'

const rows = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const summary = ref({ total: 0, users: [], ips: [] })

const filters = reactive({ username: '', ip: '', method: '', q: '', range: [] })

function params() {
  const p = {
    page: page.value,
    pageSize: pageSize.value,
    username: filters.username || '',
    ip: filters.ip || '',
    method: filters.method || '',
    q: filters.q || ''
  }
  if (Array.isArray(filters.range) && filters.range.length === 2) {
    p.from = filters.range[0]
    p.to = filters.range[1]
  }
  return p
}

async function load() {
  loading.value = true
  try {
    const [list, sum] = await Promise.all([api.operationLogs(params()), api.operationSummary()])
    rows.value = list.rows
    total.value = list.total
    summary.value = sum
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    loading.value = false
  }
}

function search() {
  page.value = 1
  load()
}

function reset() {
  Object.assign(filters, { username: '', ip: '', method: '', q: '', range: [] })
  page.value = 1
  load()
}

function exportCsv() {
  window.open(api.operationExportUrl(params()), '_blank')
}

async function clearAll() {
  try {
    await ElMessageBox.confirm(
      '清空后无法恢复，所有账户的操作记录都会被删除。建议先导出 CSV 留存。',
      '清空操作日志',
      { type: 'warning', confirmButtonText: '确认清空', cancelButtonText: '取消' }
    )
    await api.clearOperationLogs()
    ElMessage.success('已清空')
    page.value = 1
    await load()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e.message)
  }
}

onMounted(load)
</script>

<style scoped>
.stat-row {
  display: grid;
  grid-template-columns: 160px 160px 160px minmax(0, 1fr);
  gap: 12px;
  margin-bottom: 16px;
}
.stat-mini {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 14px 16px;
  box-shadow: var(--shadow);
}
.sm-label {
  font-size: 11.5px;
  color: var(--text-3);
  letter-spacing: 0.4px;
}
.sm-value {
  font-size: 24px;
  font-weight: 660;
  margin-top: 4px;
  line-height: 1.2;
}
.sm-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.chip {
  font-size: 11.5px;
  padding: 2px 9px;
  border-radius: 20px;
  background: var(--panel-2);
  border: 1px solid var(--line);
  color: var(--text-2);
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.method {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  border: 1px solid var(--line);
  background: var(--panel-2);
  color: var(--text-2);
}
.m-post {
  color: #2f9e44;
  border-color: #b7e4c7;
  background: #ebfbee;
}
.m-put,
.m-patch {
  color: #1c7ed6;
  border-color: #bfdbfe;
  background: #eff6ff;
}
.m-delete {
  color: #e03131;
  border-color: #ffc9c9;
  background: #fff5f5;
}
html.dark .m-post {
  background: #12261a;
  border-color: #1f4a2c;
  color: #74d68c;
}
html.dark .m-put,
html.dark .m-patch {
  background: #12203a;
  border-color: #24406b;
  color: #7fb2f0;
}
html.dark .m-delete {
  background: #2c1414;
  border-color: #5a2626;
  color: #ff9b9b;
}
.avatar-xs {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  border-radius: 50%;
  background: linear-gradient(135deg, #5b8bff, #3b6cf6);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
}
.slow {
  color: #e8590c;
}
.empty {
  padding: 40px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
}
.empty .el-icon {
  font-size: 26px;
  color: var(--text-3);
}
.pager {
  display: flex;
  justify-content: flex-end;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
}
@media (max-width: 1100px) {
  .stat-row {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
