<template>
  <div>
    <div class="page-head">
      <div>
        <h1 class="page-title">工作台</h1>
        <p class="page-desc">
          一套元数据驱动的低代码平台：建表配字段 → 拖区块配页面 → 运行时自动生成增删改查。
        </p>
      </div>
      <div class="row">
        <el-button @click="$router.push('/flows')">自动化流程</el-button>
        <el-button v-if="canWrite()" @click="$router.push('/designer')">页面设计</el-button>
        <el-button v-if="canWrite()" type="primary" @click="$router.push('/modeling')">
          <el-icon style="margin-right: 4px"><Plus /></el-icon>新建数据表
        </el-button>
      </div>
    </div>

    <div class="stat-grid" style="margin-bottom: 16px">
      <div class="stat">
        <div class="stat-icon"><Coin /></div>
        <div class="stat-label">数据表</div>
        <div class="stat-value">{{ stats.collections }}</div>
        <div class="stat-hint">含 {{ totalFields }} 个自定义字段</div>
      </div>
      <div class="stat">
        <div class="stat-icon"><Document /></div>
        <div class="stat-label">数据记录</div>
        <div class="stat-value">{{ stats.records }}</div>
        <div class="stat-hint">存储于 SQLite（data/lowcode.db）</div>
      </div>
      <div class="stat">
        <div class="stat-icon"><Grid /></div>
        <div class="stat-label">应用页面</div>
        <div class="stat-value">{{ stats.pages }}</div>
        <div class="stat-hint">{{ stats.blocks }} 个可配置区块</div>
      </div>
      <div class="stat">
        <div class="stat-icon"><MagicStick /></div>
        <div class="stat-label">自动化流程</div>
        <div class="stat-value">{{ stats.flows || 0 }}</div>
        <div class="stat-hint">{{ stats.users || 0 }} 个账号 · {{ typeCount }} 种字段类型</div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1.15fr 1fr; gap: 16px; margin-bottom: 16px">
      <div class="card">
        <div class="card-head">
          <div class="card-title">数据资产</div>
          <el-button link type="primary" @click="$router.push('/modeling')">管理字段 →</el-button>
        </div>
        <div style="padding: 6px 8px 12px">
          <div
            v-for="c in collections"
            :key="c.name"
            class="list-item"
            style="border-radius: 8px"
            @click="$router.push(`/modeling/${c.name}`)"
          >
            <div class="li-icon"><component :is="c.icon || 'Grid'" /></div>
            <div class="li-main">
              <div class="li-title">{{ c.title }}</div>
              <div class="li-sub mono">{{ c.name }} · {{ c.field_count }} 字段</div>
            </div>
            <span class="tag-soft">{{ c.record_count }} 条</span>
          </div>
          <el-empty v-if="!collections.length" description="还没有数据表" :image-size="70" />
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div class="card-title">应用页面</div>
          <el-button link type="primary" @click="$router.push('/designer')">设计页面 →</el-button>
        </div>
        <div style="padding: 6px 8px 12px">
          <div v-for="p in pages" :key="p.id" class="list-item" style="border-radius: 8px">
            <div class="li-icon"><component :is="p.icon || 'Document'" /></div>
            <div class="li-main" @click="$router.push(`/app/${p.id}`)" style="cursor: pointer">
              <div class="li-title">
                {{ p.title }}
                <el-tag v-if="p.is_home" size="small" effect="plain" style="margin-left: 6px">首页</el-tag>
              </div>
              <div class="li-sub">{{ p.block_count }} 个区块</div>
            </div>
            <el-button link type="primary" size="small" @click="$router.push(`/designer/${p.id}`)">设计</el-button>
            <el-button link size="small" @click="$router.push(`/app/${p.id}`)">预览</el-button>
          </div>
          <el-empty v-if="!pages.length" description="还没有页面" :image-size="70" />
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div class="card-title"><el-icon><Connection /></el-icon>运行原理</div>
        <span class="card-sub">改配置不用改代码</span>
      </div>
      <div class="card-body">
        <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px">
          <div v-for="(s, i) in flow" :key="s.title" class="flow-step">
            <div class="flow-idx">{{ i + 1 }}</div>
            <div>
              <div style="font-weight: 600; font-size: 13.5px">{{ s.title }}</div>
              <div class="tiny muted" style="margin-top: 4px; line-height: 1.6">{{ s.desc }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import api from '../api.js'
import { canWrite } from '../auth.js'

const collections = ref([])
const pages = ref([])
const stats = ref({ collections: 0, records: 0, pages: 0, blocks: 0, users: 0, flows: 0 })
const typeCount = ref(15)

const totalFields = computed(() => collections.value.reduce((s, c) => s + c.field_count, 0))

const flow = [
  { title: '数据建模', desc: '配置集合与字段，平台自动建物理表 / 加列 / 建唯一索引' },
  { title: '页面编排', desc: '页面下添加表格、表单、说明区块，绑定数据表' },
  { title: '操作与联动', desc: '按钮操作、脚本、显隐/必填/计算规则全部配置化' },
  { title: '运行时渲染', desc: '统一 CRUD API + SchemaForm / SchemaTable 自动出界面' }
]

onMounted(async () => {
  const [m, p, s, t] = await Promise.all([api.meta(), api.pages(), api.stats(), api.fieldTypes()])
  collections.value = m.collections
  pages.value = p
  stats.value = s
  typeCount.value = t.length
})
</script>

<style scoped>
.flow-step { display: flex; gap: 10px; padding: 12px; background: var(--panel-2); border: 1px solid var(--line); border-radius: 10px; }
.flow-idx { width: 22px; height: 22px; flex: 0 0 22px; border-radius: 50%; background: var(--primary); color: #fff; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
</style>
