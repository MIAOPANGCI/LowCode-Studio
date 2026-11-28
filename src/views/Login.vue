<template>
  <div class="login-page">
    <div class="login-left" :class="{ 'no-glow': !showGlow }" :style="bgStyle">
      <div class="login-brand">
        <img v-if="settings.logo" :src="settings.logo" class="brand-logo" alt="logo" />
        <div v-else class="brand-mark" style="width: 34px; height: 34px; font-size: 16px">L</div>
        <span style="font-size: 17px; font-weight: 700; color: #fff">{{ settings.title || 'LowCode Studio' }}</span>
      </div>

      <div class="login-hero">
        <h1 class="hero-title">{{ heroTitle }}</h1>
        <p v-if="settings.loginHeroDesc">{{ settings.loginHeroDesc }}</p>
        <div v-if="heroPoints.length" class="login-points">
          <div v-for="(p, i) in heroPoints" :key="i" class="login-point">
            <el-icon><Check /></el-icon>{{ p }}
          </div>
        </div>
      </div>

      <div class="login-foot">v{{ version }} · 元数据驱动</div>
      <el-button v-if="isPreview" class="preview-back" size="small" @click="backToAdmin">
        返回管理后台
      </el-button>
    </div>

    <div class="login-right">
      <div class="login-box">
        <h2>登录</h2>
        <p class="muted" style="margin: 6px 0 24px">{{ settings.loginSubtitle || '请输入账号密码' }}</p>
        <el-form :model="form" @submit.prevent="submit">
          <el-form-item>
            <el-input v-model="form.username" size="large" placeholder="用户名" @keyup.enter="submit">
              <template #prefix><el-icon><User /></el-icon></template>
            </el-input>
          </el-form-item>
          <el-form-item>
            <el-input v-model="form.password" type="password" size="large" show-password placeholder="密码" @keyup.enter="submit">
              <template #prefix><el-icon><Lock /></el-icon></template>
            </el-input>
          </el-form-item>
          <el-button type="primary" size="large" style="width: 100%" :loading="loading" @click="submit">
            登录
          </el-button>
        </el-form>

        <div v-if="demoAccounts.length" class="demo-accounts">
          <div class="tiny muted" style="margin-bottom: 8px">演示账号（点击填充）</div>
          <div class="row" style="gap: 8px; flex-wrap: wrap">
            <div v-for="(a, i) in demoAccounts" :key="i" class="demo-chip" @click="fill(a)">
              <b>{{ a.label || a.username }}</b>
              <span class="mono">{{ a.username }}<template v-if="a.password"> / {{ a.password }}</template></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import api from '../api.js'
import { setAuth, auth } from '../auth.js'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const form = reactive({ username: '', password: '' })
const settings = ref({})
const version = ref('')
const isPreview = computed(() => route.query.preview === '1' && !!auth.token)

function backToAdmin() {
  router.push('/')
}

const heroTitle = computed(() => settings.value.loginHeroTitle || '配置出业务系统\n不用等排期')
const heroPoints = computed(() =>
  Array.isArray(settings.value.loginPoints) ? settings.value.loginPoints.filter((p) => p && p.trim()) : []
)
const demoAccounts = computed(() => {
  if (!settings.value.showDemoAccounts) return []
  const list = Array.isArray(settings.value.demoAccounts) ? settings.value.demoAccounts : []
  return list.filter((a) => a && a.username)
})

const showGlow = computed(() => settings.value.loginGlow !== false)

const bgStyle = computed(() => {
  const bg = settings.value.loginBg
  const style = {
    '--glow-color': settings.value.loginGlowColor || '#3b6cf6',
    '--glow-opacity': String((Number(settings.value.loginGlowOpacity ?? 35) || 0) / 100)
  }
  if (!bg) return style
  return {
    ...style,
    backgroundImage: `linear-gradient(rgba(10, 15, 26, 0.72), rgba(10, 15, 26, 0.88)), url(${bg})`,
    backgroundSize: 'cover',
    backgroundPosition: 'center'
  }
})

function fill(a) {
  form.username = a.username
  form.password = a.password
}

async function submit() {
  if (!form.username || !form.password) return ElMessage.warning('请输入用户名和密码')
  loading.value = true
  try {
    const res = await api.login(form)
    setAuth(res.token, res.user)
    ElMessage.success(`欢迎回来，${res.user.name}`)
    router.replace(route.query.redirect || '/')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  try {
    settings.value = await api.publicSettings()
  } catch {}
  try {
    const h = await api.health()
    version.value = h.version
  } catch {}
})
</script>

<style scoped>
.login-page { display: grid; grid-template-columns: 1.05fr 1fr; height: 100vh; }
.login-left {
  background: radial-gradient(120% 120% at 0% 0%, #2a3a63 0%, #151b28 55%, #0f141e 100%);
  padding: 34px 44px; display: flex; flex-direction: column; justify-content: space-between;
  position: relative; overflow: hidden;
}
.login-left::after {
  content: ''; position: absolute; width: 520px; height: 520px; right: -180px; bottom: -200px;
  background: radial-gradient(circle, var(--glow-color, #3b6cf6), transparent 65%);
  opacity: var(--glow-opacity, 0.35);
  border-radius: 50%;
  pointer-events: none;
}
.login-left.no-glow::after { display: none; }
.login-brand { display: flex; align-items: center; gap: 10px; position: relative; z-index: 1; }
.brand-logo { height: 32px; max-width: 160px; object-fit: contain; border-radius: 6px; background: rgba(255, 255, 255, 0.06); }
.login-hero { position: relative; z-index: 1; }
.hero-title {
  font-size: 40px; line-height: 1.25; color: #fff; margin: 0 0 16px;
  letter-spacing: -0.5px; white-space: pre-line;
}
.login-hero p { color: #98a4ba; font-size: 14px; margin: 0 0 26px; }
.login-points { display: flex; flex-direction: column; gap: 12px; }
.login-point { display: flex; align-items: center; gap: 8px; color: #ccd6e8; font-size: 13.5px; }
.login-point .el-icon { color: #67c23a; }
.login-foot { color: #5c6779; font-size: 12px; position: relative; z-index: 1; }
.preview-back { position: absolute; right: 24px; bottom: 24px; z-index: 2; }
.login-right { display: flex; align-items: center; justify-content: center; background: var(--bg); padding: 30px; }
.login-box { width: 100%; max-width: 380px; }
.login-box h2 { font-size: 26px; margin: 0; letter-spacing: -0.3px; }
.demo-accounts { margin-top: 28px; padding-top: 18px; border-top: 1px dashed var(--line-strong); }
.demo-chip {
  display: flex; flex-direction: column; gap: 2px; padding: 7px 11px; border: 1px solid var(--line);
  border-radius: 9px; background: var(--panel); cursor: pointer; font-size: 12px; transition: all 0.15s;
}
.demo-chip:hover { border-color: var(--primary); background: var(--primary-soft); }
.demo-chip span { color: var(--text-3); font-size: 11px; }
@media (max-width: 900px) {
  .login-page { grid-template-columns: 1fr; }
  .login-left { display: none; }
}
</style>
