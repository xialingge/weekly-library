<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { loadSourceIndex } from '../lib/data'
import type { SourceIndex } from '../lib/types'

const route = useRoute()
const index = ref<SourceIndex | null>(null)
const error = ref('')

async function load(id: string) {
  index.value = null
  error.value = ''
  try {
    index.value = await loadSourceIndex(id)
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

onMounted(() => load(String(route.params.id)))
watch(
  () => route.params.id,
  (id) => id && load(String(id))
)

// 按年分组,新→旧
const byYear = computed(() => {
  const groups = new Map<string, typeof index.value.issues>()
  for (const it of [...(index.value?.issues || [])].reverse()) {
    const y = String(it.year ?? '未知')
    if (!groups.has(y)) groups.set(y, [] as any)
    groups.get(y)!.push(it)
  }
  return [...groups.entries()]
})
</script>

<template>
  <div v-if="error" class="empty">加载失败: {{ error }}</div>
  <template v-else-if="index">
    <h1 class="page-title">{{ index.name }}</h1>
    <p class="page-sub">
      共 {{ index.count }} 期 · {{ index.entries.toLocaleString('zh-CN') }} 条目
      <a v-if="index.homepage" :href="index.homepage" target="_blank" rel="noopener">官网 ↗</a>
      · 数据更新 {{ index.updated }}
    </p>

    <template v-for="[year, issues] in byYear" :key="year">
      <div class="year-head">{{ year }} 年 · {{ (issues as any[]).length }} 期</div>
      <div v-for="it in issues as any[]" :key="it.number" class="issue-row">
        <RouterLink class="no" :to="{ name: 'issue', params: { id: $route.params.id, n: it.number } }"
          >第 {{ it.number }} 期</RouterLink
        >
        <RouterLink :to="{ name: 'issue', params: { id: $route.params.id, n: it.number } }">{{
          it.theme || it.title
        }}</RouterLink>
        <span class="date">{{ it.date || '' }}</span>
      </div>
    </template>
  </template>
  <div v-else class="empty">加载中…</div>
</template>
