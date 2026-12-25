// 与 scripts/ 管道产出的 data/*.json 对应的类型定义

export interface Entry {
  id: string
  title: string | null
  url: string | null
  domain: string | null
  summary: string | null
  image: string | null
  contributor: string | null
  contributorUrl: string | null
  // 言论类条目专有
  text?: string | null
  sourceTitle?: string | null
  sourceUrl?: string | null
  // LLM 标注(enrich-llm.mjs 产物)
  tags?: string[]
  toolType?: string
  quoteCat?: string
}

export interface Section {
  name: string
  group: string
  entries: Entry[]
}

export interface Issue {
  source: string
  number: number
  title: string
  theme: string | null
  date: string | null
  year: number | null
  file: string | null
  original: string | null
  cover: string | null
  sections: Section[]
  entryCount: number
}

export interface IssueIndexItem {
  number: number
  file: string
  title: string
  theme: string | null
  date: string | null
  year: number | null
  entries: number
  original: string
}

export interface SourceIndex {
  source: string
  name: string
  homepage: string | null
  updated: string
  count: number
  entries: number
  issues: IssueIndexItem[]
}

export interface ChunkMeta {
  source: string
  sourceName: string
  year: number | string
  count: number
  path: string
}

export interface SearchManifest {
  generatedAt: string
  chunks: ChunkMeta[]
  total: number
  sources: { id: string; name: string; homepage: string | null }[]
}

/** 检索记录(短 key,由 build-search-index.mjs 生成) */
export interface SearchRecord {
  id: string
  sid: string
  i: number
  d: string | null
  y: number | null
  g: string
  c: string
  t: string | null
  u: string | null
  dom: string | null
  m: string | null
  img?: string
  src: string
  tg?: string[]
  tt?: string
  qc?: string
}

export interface Stats {
  generatedAt: string
  sources: {
    id: string
    name: string
    homepage: string | null
    issues: number
    entries: number
    tools: number
    quotes: number
  }[]
  totals: { issues: number; entries: number; tools: number; quotes: number; domains: number }
  topDomains: { domain: string; count: number }[]
  categories: { group: string; name: string; count: number }[]
  perYear: { year: number | string; issues: number; entries: number }[]
  // LLM 标注分布(id + label 由 tags.json 体系映射)
  tags?: { id: string; label: string; count: number }[]
  toolTypes?: { id: string; label: string; count: number }[]
  quoteCats?: { id: string; label: string; count: number }[]
}

/** 栏目组 → 显示名 */
export const GROUP_LABELS: Record<string, string> = {
  theme: '主题',
  article: '文章',
  tool: '工具',
  ai: 'AI 相关',
  resource: '资源',
  news: '科技动态',
  quote: '言论',
  excerpt: '文摘',
  image: '图片',
  activity: '活动',
  other: '其他',
}
