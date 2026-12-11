import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 发布件的入口就是 /index.html；直接按文件名打开时同样落到运营概览。
    { path: '/index.html', redirect: '/' },
    { path: '/', name: 'overview', component: Overview },
    { path: '/handover/materials', name: 'handover-materials', component: () => import('@/views/MaterialDesk.vue') },
    { path: '/handover/desk', name: 'handover-desk', component: () => import('@/views/HandoverDesk.vue') },
    { path: '/handover/published', name: 'handover-published', component: () => import('@/views/PublishedMaterial.vue') },
    { path: '/handover/audit', name: 'handover-audit', component: () => import('@/views/HandoverAudit.vue') },
    { path: '/handover/review', name: 'receipt-review', component: () => import('@/views/ReceiptReview.vue') },
    { path: '/handover/deployment', name: 'deployment-receipt', component: () => import('@/views/DeploymentReceipt.vue') },
    // 模块 key 不含点号，避免把 index.html 之类的静态文件名当成模块。
    { path: '/:moduleKey([^.]+)', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
