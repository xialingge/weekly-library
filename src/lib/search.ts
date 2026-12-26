// 客户端搜索引擎:首次使用时并行拉取全部分块(约数 MB),常驻内存做子串匹配。
// 中文检索采用子串包含(词边界分词对中文无意义),多关键字按空格拆分取 AND。

import { reactive } from 'vue'
import { loadManifest } from './data'
import type { Entry, SearchRecord } from './types'

export interface Filters {
  source?: string // source id
  group?: string
  year?: string // 'unknown' 表示无年份
  domain?: string
  tags?: string[] // 主题标签,多选 AND
  toolType?: string // 工具类型(仅工具条目)
  qc?: string // 金句归属(仅言论条目)
}

export interface SearchState {
  records: SearchRecord[]
  loading: boolean
  loaded: boolean
  progress: { done: number; total: number }
  error: string | null
}

export const searchState = reactive<SearchState>({
  records: [],
  loading: false,
  loaded: false,
  progress: { done: 0, total: 0 },
  error: null,
})

// 诊断暴露:便于在生产页面直接检查内存中的检索记录
if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__searchState = searchState
}

let loadPromise: Promise<void> | null = null

/** 加载全部分块(幂等)。onProgress(done, total) 汇报并行拉取进度。 */
export function ensureSearchLoaded(onProgress?: (done: number, total: number) => void): Promise<void> {
  if (loadPromise) return loadPromise
  searchState.loading = true
  searchState.error = null
  loadPromise = (async () => {
    try {
      const manifest = await loadManifest()
      searchState.progress = { done: 0, total: manifest.chunks.length }
      const all: SearchRecord[] = []
      const queue = [...manifest.chunks]
      const workers = Array.from({ length: 6 }, async () => {
        while (queue.length) {
          const chunk = queue.shift()!
          const res = await fetch(chunk.path)
          if (!res.ok) throw new Error(`${chunk.path}: HTTP ${res.status}`)
          const records = (await res.json()) as SearchRecord[]
          all.push(...records)
          searchState.progress.done++
          onProgress?.(searchState.progress.done, searchState.progress.total)
        }
      })
      await Promise.all(workers)
      // 默认按日期倒序,同日按期号倒序
      all.sort((a, b) => {
        const da = a.d || ''
        const db = b.d || ''
        if (da !== db) return da < db ? 1 : -1
        return (b.i || 0) - (a.i || 0)
      })
      searchState.records = all
      searchState.loaded = true
    } catch (e) {
      searchState.error = e instanceof Error ? e.message : String(e)
      loadPromise = null // 允许重试
      throw e
    } finally {
      searchState.loading = false
    }
  })()
  return loadPromise
}

function matchRecord(rec: SearchRecord, lowerTerms: string[]): boolean {
  const hay = `${rec.t || ''} ${rec.m || ''} ${rec.dom || ''} ${rec.c || ''}`.toLowerCase()
  return lowerTerms.every((t) => hay.includes(t))
}

export interface QueryResult {
  total: number
  items: { rec: SearchRecord; score: number }[]
}

/** 检索:多关键字 AND + 多维筛选。命中标题得分更高,同分按日期倒序。 */
export function query(q: string, filters: Filters, limit = Infinity): QueryResult {
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const out: { rec: SearchRecord; score: number }[] = []
  for (const rec of searchState.records) {
    if (filters.group && rec.g !== filters.group) continue
    if (filters.year && String(rec.y ?? 'unknown') !== filters.year) continue
    if (filters.domain && rec.dom !== filters.domain) continue
    if (filters.source && rec.sid !== filters.source) continue
    if (filters.tags?.length && !(rec.tg && filters.tags.every((t) => rec.tg!.includes(t)))) continue
    if (filters.toolType && rec.tt !== filters.toolType) continue
    if (filters.qc && rec.qc !== filters.qc) continue
    if (terms.length && !matchRecord(rec, terms)) continue
    const lowerQ = terms.join(' ')
    const titleHit = terms.some((t) => (rec.t || '').toLowerCase().includes(t))
    out.push({ rec, score: titleHit ? 2 : 1 })
    if (out.length >= 20000) break
  }
  out.sort((a, b) => b.score - a.score || compareDateDesc(a.rec, b.rec))
  return { total: out.length, items: out.slice(0, limit) }
}

function compareDateDesc(a: SearchRecord, b: SearchRecord) {
  const da = a.d || ''
  const db = b.d || ''
  if (da !== db) return da < db ? 1 : -1
  return (b.i || 0) - (a.i || 0)
}

/** 不带关键字、只要某 group 的全部条目(工具库/金句页用) */
export function byGroup(group: string, filters: Filters = {}): SearchRecord[] {
  const { items } = query('', { ...filters, group })
  return items.map((x) => x.rec)
}

/** 检索记录 → 条目对象(供 EntryCard 展示);金句的摘要放在 text 走引用样式 */
export function recordToEntry(rec: SearchRecord): Entry {
  const isQuote = rec.g === 'quote'
  return {
    id: rec.id,
    title: isQuote ? null : rec.t,
    url: rec.u,
    domain: rec.dom,
    summary: isQuote ? null : rec.m,
    image: rec.img || null,
    contributor: null,
    contributorUrl: null,
    text: isQuote ? rec.m : null,
    sourceTitle: null,
    sourceUrl: null,
    tags: rec.tg,
    toolType: rec.tt,
    quoteCat: rec.qc,
  }
}

let facetsCache: { domains: string[]; years: string[]; tags: { id: string; count: number }[] } | null = null
/** 可选筛面:域名/年份/标签(加载完成后计算一次) */
export function facets() {
  if (facetsCache) return facetsCache
  const domains = new Map<string, number>()
  const years = new Set<string>()
  const tags = new Map<string, number>()
  for (const rec of searchState.records) {
    if (rec.dom) domains.set(rec.dom, (domains.get(rec.dom) || 0) + 1)
    years.add(String(rec.y ?? 'unknown'))
    for (const t of rec.tg || []) tags.set(t, (tags.get(t) || 0) + 1)
  }
  facetsCache = {
    domains: [...domains.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d),
    years: [...years].sort((a, b) => (a === 'unknown' ? 1 : b === 'unknown' ? -1 : b.localeCompare(a))),
    tags: [...tags.entries()].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, count })),
  }
  return facetsCache
}
