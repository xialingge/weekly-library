// 标签体系仓库:从 stats.json 读入 id→label 映射(stats 由 tags.json 体系生成),
// 供卡片 chips 与筛选器展示中文标签名。
import { reactive } from 'vue'
import { loadStats } from './data'

export const taxonomy = reactive({
  ready: false,
  topics: new Map<string, string>(),
  toolTypes: new Map<string, string>(),
  quoteCats: new Map<string, string>(),
})

export async function initTaxonomy() {
  if (taxonomy.ready) return
  try {
    const stats = await loadStats()
    for (const t of stats.tags || []) taxonomy.topics.set(t.id, t.label)
    for (const t of stats.toolTypes || []) taxonomy.toolTypes.set(t.id, t.label)
    for (const t of stats.quoteCats || []) taxonomy.quoteCats.set(t.id, t.label)
  } catch {
    /* 标签缺失时回退显示 id */
  }
  taxonomy.ready = true
}

export const topicLabel = (id: string) => taxonomy.topics.get(id) || id
export const toolTypeLabel = (id: string) => taxonomy.toolTypes.get(id) || id
export const qcLabel = (id: string) => taxonomy.quoteCats.get(id) || id
