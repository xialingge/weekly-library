<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Entry } from '../lib/types'
import { GROUP_LABELS } from '../lib/types'
import { topicLabel, toolTypeLabel, qcLabel } from '../lib/taxonomy'
import { splitHighlight } from '../lib/format'

export interface CardMeta {
  sourceId: string
  sourceName?: string
  issue: number
  date: string | null
  group: string
  category: string
}

// 注意:showImage 必须显式默认 true —— Vue 对未传的 Boolean prop 自动取 false,
// 否则所有未显式传参的页面(搜索/工具库/资源库/详情页)图片将永远不渲染
const props = withDefaults(
  defineProps<{
    entry: Entry
    meta?: CardMeta
    showImage?: boolean
    highlight?: string[]
  }>(),
  { showImage: true }
)

const imgFailed = ref(false)
const imgRetryCount = ref(0)
// 图床偶发瞬时失败(弱网/并发抖动),自动重试最多 2 次(递增延迟),仍失败才隐藏
function onImgError(e: Event) {
  const el = e.target as HTMLImageElement
  const w = window as unknown as Record<string, number>
  w.__imgErrs = (w.__imgErrs || 0) + 1
  const src = props.entry.image
  if (!src || imgRetryCount.value >= 2) {
    imgFailed.value = true
    return
  }
  imgRetryCount.value++
  const delay = imgRetryCount.value === 1 ? 1200 : 3500
  setTimeout(() => {
    el.src = src.includes('?') ? `${src}&r=${imgRetryCount.value}` : `${src}?r=${imgRetryCount.value}`
  }, delay)
}
const isQuote = computed(() => props.meta?.group === 'quote' || !!props.entry.text)
const groupLabel = computed(() => (props.meta ? GROUP_LABELS[props.meta.group] || props.meta.category : ''))
const groupClass = computed(() => (props.meta ? `cat-${props.meta.group}` : ''))
const issueRoute = computed(() =>
  props.meta ? { name: 'issue', params: { id: props.meta.sourceId, n: props.meta.issue } } : {}
)
const titleParts = computed(() => splitHighlight(props.entry.title, props.highlight))
const summaryParts = computed(() => splitHighlight(props.entry.summary, props.highlight))
</script>

<template>
  <article class="card">
    <div v-if="entry.image && showImage !== false && !imgFailed" class="card-img">
      <img :src="entry.image" loading="lazy" referrerpolicy="no-referrer" @error="onImgError" />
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
      <template v-if="entry.url">
        <a :href="entry.url" target="_blank" rel="noopener">
          <template v-if="titleParts.length > 1 || highlight?.length"
            ><span v-for="(p, i) in titleParts" :key="i" :class="{ hl: p.hit }">{{ p.s }}</span></template
          >
          <template v-else>{{ entry.title || entry.url }}</template>
        </a>
      </template>
      <template v-else>
        <span v-for="(p, i) in titleParts" :key="i" :class="{ hl: p.hit }">{{ p.s }}</span>
        <span v-if="!titleParts.length">(未命名条目)</span>
      </template>
    </h3>

    <p v-if="entry.summary && !isQuote" class="card-summary">
      <span v-for="(p, i) in summaryParts" :key="i" :class="{ hl: p.hit }">{{ p.s }}</span>
    </p>

    <div v-if="entry.tags?.length || entry.toolType || entry.quoteCat" class="tag-row">
      <span v-if="entry.toolType" class="tag tag-type">{{ toolTypeLabel(entry.toolType) }}</span>
      <span v-if="entry.quoteCat" class="tag tag-type">{{ qcLabel(entry.quoteCat) }}</span>
      <span v-for="t in entry.tags?.slice(0, 4)" :key="t" class="tag">{{ topicLabel(t) }}</span>
    </div>

    <div class="card-meta">
      <span v-if="meta" class="chip" :class="groupClass">{{ groupLabel }}</span>
      <RouterLink v-if="meta" class="chip" :to="issueRoute">第 {{ meta.issue }} 期</RouterLink>
      <span v-if="meta?.date" class="chip">{{ meta.date.slice(0, 7) }}</span>
      <span v-if="entry.domain" class="chip">{{ entry.domain }}</span>
      <span v-if="entry.contributor" class="chip">投稿 @{{ entry.contributor }}</span>
    </div>
  </article>
</template>
