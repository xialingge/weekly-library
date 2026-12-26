import { createRouter, createWebHashHistory } from 'vue-router'

// hash 模式:GitHub Pages 子路径部署零配置可用
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('./views/HomeView.vue') },
    { path: '/source/:id', name: 'source', component: () => import('./views/IssueListView.vue') },
    { path: '/source/:id/:n', name: 'issue', component: () => import('./views/IssueDetailView.vue') },
    { path: '/search', name: 'search', component: () => import('./views/SearchView.vue') },
    { path: '/tools', name: 'tools', component: () => import('./views/ToolsView.vue') },
    { path: '/library/:group?', name: 'library', component: () => import('./views/LibraryView.vue') },
    { path: '/quotes', name: 'quotes', component: () => import('./views/QuotesView.vue') },
    { path: '/stats', name: 'stats', component: () => import('./views/StatsView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
