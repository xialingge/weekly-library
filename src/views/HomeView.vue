<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { loadSourceIndex, loadStats } from '../lib/data'
import type { SourceIndex, Stats } from '../lib/types'

const router = useRouter()
const stats = ref<Stats | null>(null)
const indexes = ref<Record<string, SourceIndex>>({})
const failed = ref(false)
const q = ref('')

onMounted(async () => {
  try {
    stats.value = await loadStats()
    for (const s of stats.value.sources) {
      loadSourceIndex(s.id)
        .then((idx) => (indexes.value[s.id] = idx))
        .catch(() => {})
    }
  } catch {
    failed.value = true
  }
})

function goSearch() {
  router.push({ name: 'search', query: q.value.trim() ? { q: q.value.trim() } : {} })
}

const fmt = (n: number) => n.toLocaleString('zh-CN')
</script>

<template>
  <div v-if="failed" class="empty">数据尚未生成,请先运行 <code>npm run build:data</code></div>

  <template v-else-if="stats">
    <section class="hero">
      <span class="hero-badge">科技周刊 · 结构化索引</span>
      <h1 class="hero-title">把每周看到的<em>好内容</em><br />变成随取随查的知识库</h1>
      <p class="hero-sub">
        对订阅的科技周刊做结构化整合 —— 找回那条「记得看过,却忘了在哪」的内容:全文检索、
        标签筛选、工具库与金句集。
      </p>
      <form class="hero-search" @submit.prevent="goSearch">
        <div class="search-field">
          <input v-model="q" type="search" placeholder="搜索工具、文章、金句…(如:RSS 部署)" />
        </div>
        <button type="submit">搜索</button>
      </form>
      <div class="hero-stats">
        <span class="hero-stat"><b>{{ fmt(stats.totals.issues) }}</b>期</span>
        <span class="hero-stat"><b>{{ fmt(stats.totals.entries) }}</b>条目</span>
        <span class="hero-stat"><b>{{ fmt(stats.totals.tools) }}</b>工具</span>
        <span class="hero-stat"><b>{{ fmt(stats.totals.quotes) }}</b>金句</span>
        <span class="hero-stat"><b>{{ fmt(stats.totals.domains) }}</b>链接域名</span>
      </div>
    </section>

    <section v-for="s in stats.sources" :key="s.id" class="source-card">
      <h3>
        <RouterLink :to="{ name: 'source', params: { id: s.id } }">{{ s.name }}</RouterLink>
        <a v-if="s.homepage" :href="s.homepage" target="_blank" rel="noopener" style="font-size: 12px; color: var(--muted); font-weight: 400"> ↗官网</a>
      </h3>
      <p class="desc">
        收录 {{ fmt(s.issues) }} 期 · {{ fmt(s.entries) }} 条目 · 工具 {{ fmt(s.tools) }} · 金句
        {{ fmt(s.quotes) }}
      </p>
      <div class="latest-list">
        <RouterLink
          v-for="it in (indexes[s.id]?.issues || []).slice(-5).reverse()"
          :key="it.number"
          :to="{ name: 'issue', params: { id: s.id, n: it.number } }"
        >
          <span class="no">第 {{ it.number }} 期</span>
          <span class="theme">{{ it.theme || it.title }}</span>
          <span class="date">{{ it.date }}</span>
        </RouterLink>
      </div>
      <RouterLink class="browse-all" :to="{ name: 'source', params: { id: s.id } }"
        >浏览全部 {{ s.issues }} 期 →</RouterLink
      >
    </section>
  </template>
</template>
