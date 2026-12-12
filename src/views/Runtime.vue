<template>
  <div v-if="page" class="runtime">
    <div class="rt-head">
      <div>
        <h1 class="page-title">
          <el-icon style="margin-right: 6px; color: var(--primary); vertical-align: -2px">
            <component :is="page.icon || 'Document'" />
          </el-icon>
          {{ page.title }}
        </h1>
        <p class="page-desc">
          该页面由 {{ page.blocks.length }} 个区块组成，界面由元数据实时渲染，修改设计后刷新即可生效。
        </p>
      </div>
      <div class="row">
        <el-tag effect="plain" type="info" size="small" class="mono">/app/{{ page.id }}</el-tag>
        <el-button size="small" @click="shareDlg = true">
          <el-icon style="margin-right: 4px"><Share /></el-icon>分享
        </el-button>
        <el-button v-if="canWrite()" size="small" @click="$router.push(`/designer/${page.id}`)">
          <el-icon style="margin-right: 4px"><SetUp /></el-icon>编辑页面
        </el-button>
      </div>
    </div>

    <div v-if="!page.blocks.length" class="card" style="padding: 50px">
      <el-empty description="这个页面还没有区块，去设计器添加吧">
        <el-button type="primary" @click="$router.push(`/designer/${page.id}`)">打开设计器</el-button>
      </el-empty>
    </div>

    <BlockRenderer v-for="b in page.blocks" :key="b.id" :block="b" style="margin-bottom: 16px" />

    <ShareDialog v-model="shareDlg" :page="page" />
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import api from '../api.js'
import BlockRenderer from '../components/BlockRenderer.vue'
import ShareDialog from '../components/ShareDialog.vue'
import { canWrite } from '../auth.js'

const route = useRoute()
const page = ref(null)
const shareDlg = ref(false)

async function load() {
  try {
    page.value = await api.page(route.params.id)
  } catch (e) {
    page.value = null
  }
}
onMounted(load)
watch(() => route.params.id, load)
</script>

<style scoped>
.runtime { width: 100%; max-width: 1680px; margin: 0 auto; }
.rt-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
</style>
