<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { loadStats } from './lib/data'
import { initTaxonomy } from './lib/taxonomy'

const router = useRouter()
const updated = ref('')
const theme = ref<'dark' | 'light'>(
  localStorage.getItem('zhoukan-theme') === 'light' ? 'light' : 'dark'
)

function applyTheme() {
  document.documentElement.dataset.theme = theme.value
  localStorage.setItem('zhoukan-theme', theme.value)
}

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  applyTheme()
}

onMounted(async () => {
  applyTheme()
  initTaxonomy() // 标签体系 id→label 映射,失败时回退显示 id
  // '/' 键全局跳到搜索页
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable
    if (e.key === '/' && !typing) {
      e.preventDefault()
      router.push({ name: 'search' })
    }
  }
  window.addEventListener('keydown', onKey)
  onUnmounted(() => window.removeEventListener('keydown', onKey))

  try {
    const stats = await loadStats()
    updated.value = stats.generatedAt?.slice(0, 10) || ''
  } catch {
    /* 统计缺失不影响使用 */
  }
})
</script>

<template>
  <header class="site">
    <div class="site-inner">
      <RouterLink class="logo" to="/">周刊<em>汇</em></RouterLink>
      <nav class="main">
        <RouterLink :to="{ name: 'home' }">首页</RouterLink>
        <RouterLink :to="{ name: 'search' }">搜索</RouterLink>
        <RouterLink :to="{ name: 'tools' }">工具库</RouterLink>
        <RouterLink :to="{ name: 'library' }">资源库</RouterLink>
        <RouterLink :to="{ name: 'quotes' }">金句</RouterLink>
        <RouterLink :to="{ name: 'stats' }">统计</RouterLink>
      </nav>
      <span class="header-right">
        <span class="kbd-hint"><kbd>/</kbd> 快速搜索</span>
        <button
          class="theme-toggle"
          :title="theme === 'dark' ? '切换到浅色' : '切换到深色'"
          @click="toggleTheme"
        >
          {{ theme === 'dark' ? '☀' : '☾' }}
        </button>
      </span>
    </div>
  </header>

  <main>
    <div class="container">
      <RouterView />
    </div>
  </main>

  <footer class="site">
    <div class="container">
      周刊汇 · 对订阅的周刊做结构化整合与检索
      <template v-if="updated"> · 数据更新于 {{ updated }}</template>
      ·
      <a href="https://github.com/ruanyf/weekly" target="_blank" rel="noopener">内容版权归原作者所有</a>
    </div>
  </footer>
</template>
