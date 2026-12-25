<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ensureSearchLoaded, facets, query, recordToEntry, searchState } from '../lib/search'
import { loadStats } from '../lib/data'
import type { SearchRecord, Stats } from '../lib/types'
import EntryCard from '../components/EntryCard.vue'

const q = ref('')
const fYear = ref('')
const fCat = ref('')
const PAGE = 60
const shown = ref(PAGE)
const stats = ref<Stats | null>(null)

onMounted(() => {
  if (!searchState.loaded && !searchState.loading) ensureSearchLoaded().catch(() => {})
  loadStats().then((s) => (stats.value = s)).catch(() => {})
})

const result = computed(() => {
  if (!searchState.loaded) return { total: 0, items: [] as SearchRecord[] }
  const { total, items } = query(q.value, {
    group: 'quote',
    year: fYear.value || undefined,
    qc: fCat.value || undefined,
  })
  return { total, items: items.slice(0, shown.value) }
})

const facetList = computed(() => (searchState.loaded ? facets() : { domains: [], years: [] }))
const yearOptions = computed(() => facetList.value.years.slice(0, 30))

const loadProgress = computed(() =>
  searchState.loading ? Math.round((searchState.progress.done / Math.max(1, searchState.progress.total)) * 100) : 0
)
</script>

<template>
  <h1 class="page-title">金句</h1>
  <p class="page-sub">周刊「言论」栏目收录的语录,按期号可溯源</p>

  <div class="filter-bar">
    <input v-model="q" type="search" placeholder="在金句中搜索…" />
    <select v-model="fCat">
      <option value="">全部归属</option>
      <option v-for="c in stats?.quoteCats || []" :key="c.id" :value="c.id">{{ c.label }}({{ c.count }})</option>
    </select>
    <select v-model="fYear">
      <option value="">全部年份</option>
      <option v-for="y in yearOptions" :key="y" :value="y">{{ y === 'unknown' ? '未知' : y }}</option>
    </select>
  </div>

  <div v-if="searchState.loading" class="progress-box">
    正在加载检索索引 {{ searchState.progress.done }}/{{ searchState.progress.total }} 块…
    <div class="progress-track"><div class="progress-fill" :style="{ width: loadProgress + '%' }" /></div>
  </div>
  <div v-else-if="searchState.error" class="empty">索引加载失败: {{ searchState.error }}</div>
  <template v-else>
    <p class="result-line">共 {{ result.total.toLocaleString('zh-CN') }} 条</p>
    <div class="grid">
      <EntryCard
        v-for="{ rec } in result.items"
        :key="rec.id"
        :entry="recordToEntry(rec)"
        :meta="{ sourceId: rec.sid, issue: rec.i, date: rec.d, group: rec.g, category: rec.c }"
        :show-image="false"
      />
    </div>
    <button v-if="result.total > shown" class="load-more" @click="shown += PAGE">加载更多</button>
  </template>
</template>
