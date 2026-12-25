<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { loadIssue, loadSourceIndex } from '../lib/data'
import type { Issue, SourceIndex } from '../lib/types'
import EntryCard from '../components/EntryCard.vue'

const route = useRoute()
const issue = ref<Issue | null>(null)
const srcName = ref('')
const error = ref('')
const showCover = ref(true)

async function load(id: string, n: string) {
  issue.value = null
  error.value = ''
  try {
    issue.value = await loadIssue(id, n)
    loadSourceIndex(id)
      .then((idx: SourceIndex) => (srcName.value = idx.name))
      .catch(() => {})
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  }
}

onMounted(() => load(String(route.params.id), String(route.params.n)))
watch(
  () => [route.params.id, route.params.n],
  ([id, n]) => id && n && load(String(id), String(n))
)

// 相邻期导航
const index = ref<SourceIndex | null>(null)
onMounted(() => {
  loadSourceIndex(String(route.params.id))
    .then((idx) => (index.value = idx))
    .catch(() => {})
})
const prevIssue = computed(() => {
  if (!index.value || !issue.value) return null
  const nums = index.value.issues.map((i) => i.number)
  const pos = nums.indexOf(issue.value!.number)
  return pos > 0 ? nums[pos - 1] : null
})
const nextIssue = computed(() => {
  if (!index.value || !issue.value) return null
  const nums = index.value.issues.map((i) => i.number)
  const pos = nums.indexOf(issue.value!.number)
  return pos >= 0 && pos < nums.length - 1 ? nums[pos + 1] : null
})
</script>

<template>
  <div v-if="error" class="empty">加载失败: {{ error }}</div>
  <template v-else-if="issue">
    <p class="page-sub" style="margin-bottom: 6px">
      <RouterLink :to="{ name: 'source', params: { id: issue.source } }">{{ srcName || '返回目录' }}</RouterLink>
    </p>
    <h1 class="page-title">{{ issue.title }}</h1>
    <p class="page-sub">
      <span v-if="issue.date">{{ issue.date }}</span>
      <span v-if="issue.entryCount"> · {{ issue.entryCount }} 条</span>
      · <a :href="issue.original" target="_blank" rel="noopener">查看原文 ↗</a>
    </p>

    <div v-if="issue.cover && showCover" class="card-img" style="margin-bottom: 14px">
      <img :src="issue.cover" loading="lazy" referrerpolicy="no-referrer" @error="showCover = false" />
    </div>

    <section v-for="sec in issue.sections" :key="sec.name">
      <h2 class="sec">{{ sec.name }} <span class="chip">{{ sec.entries.length }} 条</span></h2>
      <div class="grid">
        <EntryCard
          v-for="e in sec.entries"
          :key="e.id"
          :entry="e"
          :meta="{ sourceId: issue.source, issue: issue.number, date: issue.date, group: sec.group, category: sec.name }"
        />
      </div>
    </section>

    <p style="display: flex; gap: 14px; margin-top: 30px; font-size: 14px">
      <RouterLink v-if="prevIssue" :to="{ name: 'issue', params: { id: issue.source, n: prevIssue } }"
        >← 第 {{ prevIssue }} 期</RouterLink
      >
      <RouterLink v-if="nextIssue" :to="{ name: 'issue', params: { id: issue.source, n: nextIssue } }"
        >第 {{ nextIssue }} 期 →</RouterLink
      >
    </p>
  </template>
  <div v-else class="empty">加载中…</div>
</template>
