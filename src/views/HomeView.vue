<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { loadSourceIndex, loadStats } from '../lib/data'
import type { SourceIndex, Stats } from '../lib/types'

const stats = ref<Stats | null>(null)
const indexes = ref<Record<string, SourceIndex>>({})
const failed = ref(false)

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

const fmt = (n: number) => n.toLocaleString('zh-CN')
</script>

<template>
  <div v-if="failed" class="empty">数据尚未生成,请先运行 <code>npm run build:data</code></div>

  <template v-else-if="stats">
    <div class="stat-banner">
      <div class="stat"><b>{{ fmt(stats.totals.issues) }}</b><span>期数</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.entries) }}</b><span>条目</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.tools) }}</b><span>工具</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.quotes) }}</b><span>金句</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.domains) }}</b><span>链接域名</span></div>
    </div>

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
    </section>
  </template>
</template>
