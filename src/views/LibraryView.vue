<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ensureSearchLoaded, facets, query, recordToEntry, searchState } from '../lib/search'
import type { SearchRecord } from '../lib/types'
import EntryCard from '../components/EntryCard.vue'

const GROUPS = [
  { id: 'resource', label: '资源', sub: '周刊推荐过的书单、资料与学习资源' },
  { id: 'image', label: '图片', sub: '周刊「图片」栏目收录的图片与视觉故事' },
  { id: 'excerpt', label: '文摘', sub: '值得反复阅读的长文摘录' },
] as const

const route = useRoute()
const router = useRouter()
const group = computed(() =>
  GROUPS.some((g) => g.id === route.params.group) ? String(route.params.group) : 'resource'
)
const meta = computed(() => GROUPS.find((g) => g.id === group.value) || GROUPS[0])

const q = ref('')
const fYear = ref('')
const fDomain = ref('')
const PAGE = 60
const shown = ref(PAGE)

onMounted(() => {
  if (!searchState.loaded && !searchState.loading) ensureSearchLoaded().catch(() => {})
})

function switchTo(g: string) {
  if (g !== group.value) router.replace({ name: 'library', params: { group: g } })
}

watch(group, () => {
  // 切换栏目时重置筛选
  q.value = ''
  fYear.value = ''
  fDomain.value = ''
  shown.value = PAGE
})

const result = computed(() => {
  if (!searchState.loaded) return { total: 0, items: [] as SearchRecord[] }
  const { total, items } = query(q.value, {
    group: group.value,
    year: fYear.value || undefined,
    domain: fDomain.value || undefined,
  })
  return { total, items: items.slice(0, shown.value) }
})

watch([q, fYear, fDomain], () => (shown.value = PAGE))

const facetList = computed(() => (searchState.loaded ? facets() : { domains: [], years: [], tags: [] }))
const yearOptions = computed(() => facetList.value.years.slice(0, 30))
const domainOptions = computed(() => facetList.value.domains.slice(0, 100))

const loadProgress = computed(() =>
  searchState.loading ? Math.round((searchState.progress.done / Math.max(1, searchState.progress.total)) * 100) : 0
)
</script>

<template>
  <h1 class="page-title">{{ meta.label }}库</h1>
  <p class="page-sub">{{ meta.sub }}</p>

  <div class="tag-filter">
    <button
      v-for="g in GROUPS"
      :key="g.id"
      class="tag"
      :class="{ 'tag-active': g.id === group }"
      @click="switchTo(g.id)"
    >
      {{ g.label }}
    </button>
  </div>

  <div class="filter-bar">
    <input v-model="q" type="search" :placeholder="`在${meta.label}中搜索…`" />
    <select v-model="fYear">
      <option value="">全部年份</option>
      <option v-for="y in yearOptions" :key="y" :value="y">{{ y === 'unknown' ? '未知' : y }}</option>
    </select>
    <select v-model="fDomain">
      <option value="">全部域名</option>
      <option v-for="d in domainOptions" :key="d" :value="d">{{ d }}</option>
    </select>
  </div>

  <div v-if="searchState.loading" class="progress-box">
    正在加载检索索引 {{ searchState.progress.done }}/{{ searchState.progress.total }} 块…
    <div class="progress-track"><div class="progress-fill" :style="{ width: loadProgress + '%' }" /></div>
  </div>
  <div v-else-if="searchState.error" class="empty">索引加载失败: {{ searchState.error }}</div>
  <template v-else>
    <p class="result-line">共 {{ result.total.toLocaleString('zh-CN') }} 条</p>
    <div v-if="result.items.length === 0" class="empty">没有匹配的条目</div>
    <div class="grid">
      <EntryCard
        v-for="{ rec } in result.items"
        :key="rec.id"
        :entry="recordToEntry(rec)"
        :meta="{ sourceId: rec.sid, issue: rec.i, date: rec.d, group: rec.g, category: rec.c }"
      />
    </div>
    <button v-if="result.total > shown" class="load-more" @click="shown += PAGE">加载更多</button>
  </template>
</template>
