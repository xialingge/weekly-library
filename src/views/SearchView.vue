<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { loadManifest } from '../lib/data'
import { ensureSearchLoaded, facets, query, recordToEntry, searchState } from '../lib/search'
import { GROUP_LABELS } from '../lib/types'
import { topicLabel } from '../lib/taxonomy'
import type { SearchRecord } from '../lib/types'
import EntryCard from '../components/EntryCard.vue'

const route = useRoute()
const router = useRouter()

const q = ref(String(route.query.q || ''))
const fSource = ref(String(route.query.source || ''))
const fGroup = ref(String(route.query.group || ''))
const fYear = ref(String(route.query.year || ''))
const fDomain = ref(String(route.query.domain || ''))
// 标签多选(AND),query 形如 tags=ai,security
const fTags = ref(String(route.query.tags || '').split(',').filter(Boolean))

function toggleTag(id: string) {
  const i = fTags.value.indexOf(id)
  if (i === -1) fTags.value = [...fTags.value, id]
  else fTags.value = fTags.value.filter((t) => t !== id)
}

const PAGE = 50
const shown = ref(PAGE)
const inputEl = ref<HTMLInputElement | null>(null)
const manifestLoaded = ref(false)
const sources = ref<{ id: string; name: string }[]>([])

onMounted(async () => {
  inputEl.value?.focus()
  try {
    const m = await loadManifest()
    sources.value = m.sources
    manifestLoaded.value = true
  } catch {
    /* sources 筛选缺席不致命 */
  }
  await run()
})

// URL 同步(可分享/可回退)
watch([q, fSource, fGroup, fYear, fDomain, fTags], () => {
  router.replace({
    query: {
      ...(q.value ? { q: q.value } : {}),
      ...(fSource.value ? { source: fSource.value } : {}),
      ...(fGroup.value ? { group: fGroup.value } : {}),
      ...(fYear.value ? { year: fYear.value } : {}),
      ...(fDomain.value ? { domain: fDomain.value } : {}),
      ...(fTags.value.length ? { tags: fTags.value.join(',') } : {}),
    },
  })
  run()
})

let timer: ReturnType<typeof setTimeout> | null = null
function run() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    shown.value = PAGE
    if (!searchState.loaded && !searchState.loading) {
      ensureSearchLoaded().catch(() => {})
    }
  }, 150)
}

// 搜索索引加载完成后重算结果
watch(
  () => searchState.loaded,
  (v) => v && run()
)

const result = computed(() => {
  if (!searchState.loaded) return { total: 0, items: [] as SearchRecord[] }
  const { total, items } = query(q.value, {
    source: fSource.value || undefined,
    group: fGroup.value || undefined,
    year: fYear.value || undefined,
    domain: fDomain.value || undefined,
    tags: fTags.value.length ? fTags.value : undefined,
  })
  return { total, items: items.slice(0, shown.value) }
})

// 结果卡片的关键词高亮
const activeTerms = computed(() => q.value.trim().toLowerCase().split(/\s+/).filter((t) => t.length > 0))

const facetList = computed(() => (searchState.loaded ? facets() : { domains: [], years: [], tags: [] }))
const yearOptions = computed(() => facetList.value.years.slice(0, 30))
const domainOptions = computed(() => {
  const selected = fDomain.value
  const top = facetList.value.domains.slice(0, 100)
  if (selected && !top.includes(selected)) top.unshift(selected)
  return top
})
// 标签筛选行:按条目数排序取前 24,当前选中的即使不在前 24 也保留
const tagOptions = computed(() => {
  const top = (facetList.value.tags || []).slice(0, 24)
  for (const t of fTags.value) if (!top.some((x) => x.id === t)) top.push({ id: t, count: 0 })
  return top
})

const loadProgress = computed(() =>
  searchState.loading ? Math.round((searchState.progress.done / Math.max(1, searchState.progress.total)) * 100) : 0
)
</script>

<template>
  <h1 class="page-title">搜索</h1>
  <p class="page-sub">全站条目全文检索,支持空格分隔多关键字与多维筛选;快捷键 <kbd>/</kbd></p>

  <div class="filter-bar">
    <input
      ref="inputEl"
      v-model="q"
      type="search"
      placeholder="搜索标题、摘要、域名…(如: RSS 部署)"
    />
    <select v-model="fSource">
      <option value="">全部来源</option>
      <option v-for="s in sources" :key="s.id" :value="s.id">{{ s.name }}</option>
    </select>
    <select v-model="fGroup">
      <option value="">全部栏目</option>
      <option v-for="(label, g) in GROUP_LABELS" :key="g" :value="g">{{ label }}</option>
    </select>
    <select v-model="fYear">
      <option value="">全部年份</option>
      <option v-for="y in yearOptions" :key="y" :value="y">{{ y === 'unknown' ? '未知' : y }}</option>
    </select>
    <select v-model="fDomain">
      <option value="">全部域名</option>
      <option v-for="d in domainOptions" :key="d" :value="d">{{ d }}</option>
    </select>
  </div>

  <div v-if="tagOptions.length" class="tag-filter">
    <button
      v-for="t in tagOptions"
      :key="t.id"
      class="tag"
      :class="{ 'tag-active': fTags.includes(t.id) }"
      @click="toggleTag(t.id)"
    >
      {{ topicLabel(t.id) }}
    </button>
    <button v-if="fTags.length" class="tag tag-clear" @click="fTags = []">清除 ✕</button>
  </div>

  <div v-if="searchState.loading" class="progress-box">
    正在加载检索索引 {{ searchState.progress.done }}/{{ searchState.progress.total }} 块…
    <div class="progress-track"><div class="progress-fill" :style="{ width: loadProgress + '%' }" /></div>
  </div>
  <div v-else-if="searchState.error" class="empty">索引加载失败: {{ searchState.error }}(刷新可重试)</div>

  <template v-else>
    <p class="result-line" v-if="q || fGroup || fYear || fDomain || fSource || fTags.length">
      {{ q ? `“${q}” ` : '' }}共 {{ result.total.toLocaleString('zh-CN') }} 条结果
    </p>

    <div v-if="result.items.length === 0" class="empty">
      {{ q || fGroup || fYear || fDomain || fSource || fTags.length ? '没有匹配的条目' : '输入关键字开始检索' }}
    </div>
    <div class="grid">
      <EntryCard
        v-for="{ rec } in result.items"
        :key="rec.id"
        :entry="recordToEntry(rec)"
        :highlight="activeTerms"
        :meta="{ sourceId: rec.sid, sourceName: rec.src, issue: rec.i, date: rec.d, group: rec.g, category: rec.c }"
      />
    </div>
    <button v-if="result.total > shown" class="load-more" @click="shown += PAGE">
      加载更多(已显示 {{ shown }} / {{ result.total.toLocaleString('zh-CN') }})
    </button>
  </template>
</template>
