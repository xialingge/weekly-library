<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Entry } from '../lib/types'
import { GROUP_LABELS } from '../lib/types'
import { topicLabel, toolTypeLabel, qcLabel } from '../lib/taxonomy'

export interface CardMeta {
  sourceId: string
  sourceName?: string
  issue: number
  date: string | null
  group: string
  category: string
}

const props = defineProps<{
  entry: Entry
  meta?: CardMeta
  showImage?: boolean
}>()

const imgFailed = ref(false)
const isQuote = computed(() => props.meta?.group === 'quote' || !!props.entry.text)
const groupLabel = computed(() => (props.meta ? GROUP_LABELS[props.meta.group] || props.meta.category : ''))
const issueRoute = computed(() =>
  props.meta ? { name: 'issue', params: { id: props.meta.sourceId, n: props.meta.issue } } : {}
)
</script>

<template>
  <article class="card">
    <div v-if="entry.image && showImage !== false && !imgFailed" class="card-img">
      <img :src="entry.image" loading="lazy" referrerpolicy="no-referrer" @error="imgFailed = true" />
    </div>

    <template v-if="isQuote && entry.text">
      <blockquote class="card-quote">{{ entry.text }}</blockquote>
      <div v-if="entry.sourceTitle" class="card-quote-source">
        ——
        <a v-if="entry.sourceUrl" :href="entry.sourceUrl" target="_blank" rel="noopener">{{ entry.sourceTitle }}</a>
        <template v-else>{{ entry.sourceTitle }}</template>
      </div>
    </template>

    <h3 v-if="!(isQuote && entry.text)" class="card-title">
      <a v-if="entry.url" :href="entry.url" target="_blank" rel="noopener">{{ entry.title || entry.url }}</a>
      <span v-else>{{ entry.title || '(未命名条目)' }}</span>
    </h3>

    <p v-if="entry.summary && !isQuote" class="card-summary">{{ entry.summary }}</p>

    <div v-if="entry.tags?.length || entry.toolType || entry.quoteCat" class="tag-row">
      <span v-if="entry.toolType" class="tag tag-type">{{ toolTypeLabel(entry.toolType) }}</span>
      <span v-if="entry.quoteCat" class="tag tag-type">{{ qcLabel(entry.quoteCat) }}</span>
      <span v-for="t in entry.tags?.slice(0, 4)" :key="t" class="tag">{{ topicLabel(t) }}</span>
    </div>

    <div class="card-meta">
      <span v-if="meta" class="chip">{{ groupLabel }}</span>
      <RouterLink v-if="meta" class="chip" :to="issueRoute">第 {{ meta.issue }} 期</RouterLink>
      <span v-if="meta?.date" class="chip">{{ meta.date.slice(0, 7) }}</span>
      <span v-if="entry.domain" class="chip">{{ entry.domain }}</span>
      <span v-if="entry.contributor" class="chip">投稿 @{{ entry.contributor }}</span>
    </div>
  </article>
</template>
