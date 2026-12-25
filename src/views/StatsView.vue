<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { loadStats } from '../lib/data'
import type { Stats } from '../lib/types'

const stats = ref<Stats | null>(null)
const error = ref('')

onMounted(async () => {
  try {
    stats.value = await loadStats()
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
})

const fmt = (n: number) => n.toLocaleString('zh-CN')
function barWidth(count: number, list: { count: number }[]) {
  const max = Math.max(...list.map((x) => x.count), 1)
  return Math.max(2, Math.round((count / max) * 100))
}
</script>

<template>
  <div v-if="error" class="empty">加载失败: {{ error }}</div>
  <template v-else-if="stats">
    <h1 class="page-title">统计</h1>
    <p class="page-sub">数据生成于 {{ stats.generatedAt?.slice(0, 19).replace('T', ' ') }}</p>

    <div class="stat-banner">
      <div class="stat"><b>{{ fmt(stats.totals.issues) }}</b><span>期数</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.entries) }}</b><span>条目</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.tools) }}</b><span>工具</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.quotes) }}</b><span>金句</span></div>
      <div class="stat"><b>{{ fmt(stats.totals.domains) }}</b><span>链接域名</span></div>
    </div>

    <div class="panel">
      <h3>每年条目数</h3>
      <div v-for="y in stats.perYear" :key="y.year" class="bar-row">
        <span class="label">{{ y.year }}</span>
        <div class="track"><div class="fill" :style="{ width: barWidth(y.entries, stats.perYear) + '%' }" /></div>
        <span class="num">{{ fmt(y.entries) }}</span>
      </div>
    </div>

    <div v-if="stats.tags?.length" class="panel">
      <h3>主题标签分布(LLM 标注)</h3>
      <div v-for="t in stats.tags.slice(0, 15)" :key="t.id" class="bar-row">
        <span class="label">{{ t.label }}</span>
        <div class="track"><div class="fill" :style="{ width: barWidth(t.count, stats.tags!) + '%' }" /></div>
        <span class="num">{{ fmt(t.count) }}</span>
      </div>
    </div>

    <div v-if="stats.toolTypes?.length" class="panel">
      <h3>工具类型分布</h3>
      <div v-for="t in stats.toolTypes" :key="t.id" class="bar-row">
        <span class="label">{{ t.label }}</span>
        <div class="track"><div class="fill" :style="{ width: barWidth(t.count, stats.toolTypes!) + '%' }" /></div>
        <span class="num">{{ fmt(t.count) }}</span>
      </div>
    </div>

    <div class="panel">
      <h3>栏目分布</h3>
      <div v-for="c in stats.categories.slice(0, 15)" :key="c.group + c.name" class="bar-row">
        <span class="label">{{ c.name }}</span>
        <div class="track"><div class="fill" :style="{ width: barWidth(c.count, stats.categories) + '%' }" /></div>
        <span class="num">{{ fmt(c.count) }}</span>
      </div>
    </div>

    <div class="panel">
      <h3>外链域名 Top 20</h3>
      <div v-for="d in stats.topDomains" :key="d.domain" class="bar-row">
        <span class="label">{{ d.domain }}</span>
        <div class="track"><div class="fill" :style="{ width: barWidth(d.count, stats.topDomains) + '%' }" /></div>
        <span class="num">{{ fmt(d.count) }}</span>
      </div>
    </div>
  </template>
  <div v-else class="empty">加载中…</div>
</template>
