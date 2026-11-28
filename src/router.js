import { createRouter, createWebHistory } from 'vue-router'
import { auth, isAdmin } from './auth.js'

const routes = [
  { path: '/login', name: 'login', component: () => import('./views/Login.vue'), meta: { public: true, title: '登录' } },
  { path: '/s/:token', name: 'share', component: () => import('./views/ShareView.vue'), meta: { public: true, title: '数据分享' } },
  { path: '/', name: 'dashboard', component: () => import('./views/Dashboard.vue'), meta: { title: '工作台' } },
  { path: '/modeling/:name?', name: 'modeling', component: () => import('./views/Modeling.vue'), meta: { title: '数据建模' } },
  { path: '/designer', name: 'designerList', component: () => import('./views/DesignerList.vue'), meta: { title: '页面设计' } },
  { path: '/designer/:id', name: 'designer', component: () => import('./views/Designer.vue'), meta: { title: '页面设计器' } },
  { path: '/app/:id', name: 'runtime', component: () => import('./views/Runtime.vue'), meta: { title: '应用运行时' } },
  { path: '/flows', name: 'flows', component: () => import('./views/Flows.vue'), meta: { title: '自动化流程' } },
  { path: '/users', name: 'users', component: () => import('./views/Users.vue'), meta: { title: '用户与权限', admin: true } },
  { path: '/logs', name: 'logs', component: () => import('./views/Logs.vue'), meta: { title: '操作日志', admin: true } },
  { path: '/settings', name: 'settings', component: () => import('./views/Settings.vue'), meta: { title: '系统设置', admin: true } }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

router.beforeEach((to) => {
  if (to.meta.public) {
    if (to.name === 'login' && auth.token && to.query.preview !== '1') return { path: '/' }
    return true
  }
  if (!auth.token) return { path: '/login', query: { redirect: to.fullPath } }
  if (to.meta.admin && !isAdmin()) return { path: '/' }
  return true
})

export default router
