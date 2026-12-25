#!/usr/bin/env node
// 检索索引与统计构建器:扫描 data/ 下全部源的期 JSON,产出:
//   data/search/{sourceId}/{year}.json  按年分块的检索条目(短 key 压缩体积)
//   data/search/index.json              分块清单(前端先拉它再并行拉块)
//   data/stats.json                     预计算统计(首页横幅/统计页直接渲染,含标签体系与计数)
// 用法: node scripts/build-search-index.mjs [--out data]

import fs from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const outIdx = args.indexOf('--out')
const dataDir = path.resolve(outIdx !== -1 ? args[outIdx + 1] : 'data')

// 标签体系(LLM 标注产物为 id,前端经 stats 里的 label 映射展示)
let taxonomy = { topics: [], toolTypes: [], quoteCats: [] }
try {
  taxonomy = JSON.parse(await fs.readFile(new URL('../tags.json', import.meta.url), 'utf8'))
} catch {
  /* 无标签体系时字段为空 */
}

// 检索记录短 key:sid 源id / i 期号 / d 日期 / y 年 / g 栏目组 / c 栏目名 / t 标题 / u 链接 / dom 域名 / m 摘要 / img 图 / src 源名 / tg 标签 / tt 工具类型 / qc 金句归属
function toRecord(entry, sec, issue, sourceName) {
  const text = entry.text || entry.summary || ''
  return {
    id: entry.id,
    sid: issue.source,
    i: issue.number,
    d: issue.date,
    y: issue.year,
    g: sec.group,
    c: sec.name,
    t: entry.title,
    u: entry.url,
    dom: entry.domain,
    m: text.slice(0, 400),
    img: entry.image || undefined,
    src: sourceName,
    tg: entry.tags?.length ? entry.tags : undefined,
    tt: entry.toolType || undefined,
    qc: entry.quoteCat || undefined,
  }
}

const entriesRoot = path.join(dataDir, 'search')
await fs.rm(entriesRoot, { recursive: true, force: true })

const sourceDirs = (await fs.readdir(dataDir, { withFileTypes: true })).filter(
  (d) => d.isDirectory() && d.name !== 'search'
)

const manifest = { generatedAt: new Date().toISOString(), chunks: [], total: 0, sources: [] }
const stats = {
  generatedAt: manifest.generatedAt,
  sources: [],
  totals: { issues: 0, entries: 0, tools: 0, quotes: 0, domains: 0 },
  topDomains: [],
  categories: [],
  perYear: [],
}

const domainCount = new Map()
const catCount = new Map()
const tagCount = new Map()
const toolTypeCount = new Map()
const qcCount = new Map()
const yearMap = new Map() // year -> {year, issues:Set, entries}

for (const dirEnt of sourceDirs) {
  const srcId = dirEnt.name
  const issuesDir = path.join(dataDir, srcId, 'issues')
  let files
  try {
    files = (await fs.readdir(issuesDir)).filter((f) => f.endsWith('.json'))
  } catch {
    continue // 无 issues 目录(如尚未生成的源)
  }

  // 先读 index.json 拿源名等元数据(缺失时用目录名)
  let srcName = srcId
  let srcHomepage = null
  let issueCount = 0
  let entryCount = 0
  let toolCount = 0
  let quoteCount = 0
  try {
    const idx = JSON.parse(await fs.readFile(path.join(dataDir, srcId, 'index.json'), 'utf8'))
    srcName = idx.name || srcName
    srcHomepage = idx.homepage || null
  } catch {
    /* index.json 缺失时用目录名 */
  }

  const byYear = new Map() // year -> records[]
  for (const f of files) {
    const issue = JSON.parse(await fs.readFile(path.join(issuesDir, f), 'utf8'))
    issueCount++
    for (const sec of issue.sections || []) {
      for (const entry of sec.entries || []) {
        const rec = toRecord(entry, sec, issue, srcName)
        const y = rec.y ?? 'unknown'
        if (!byYear.has(y)) byYear.set(y, [])
        byYear.get(y).push(rec)
        entryCount++
        if (rec.g === 'tool') toolCount++
        if (rec.g === 'quote') quoteCount++
        if (rec.dom) domainCount.set(rec.dom, (domainCount.get(rec.dom) || 0) + 1)
        const ck = `${rec.g}|${rec.c}`
        catCount.set(ck, (catCount.get(ck) || 0) + 1)
        for (const t of rec.tg || []) tagCount.set(t, (tagCount.get(t) || 0) + 1)
        if (rec.tt) toolTypeCount.set(rec.tt, (toolTypeCount.get(rec.tt) || 0) + 1)
        if (rec.qc) qcCount.set(rec.qc, (qcCount.get(rec.qc) || 0) + 1)
        if (!yearMap.has(y)) yearMap.set(y, { year: y, issues: new Set(), entries: 0 })
        yearMap.get(y).issues.add(issue.number)
        yearMap.get(y).entries++
      }
    }
  }

  // 写分块
  const years = [...byYear.keys()].sort()
  for (const y of years) {
    const records = byYear.get(y)
    const rel = path.join(srcId, `${y}.json`)
    await fs.mkdir(path.dirname(path.join(entriesRoot, rel)), { recursive: true })
    await fs.writeFile(path.join(entriesRoot, rel), JSON.stringify(records))
    manifest.chunks.push({ source: srcId, sourceName: srcName, year: y, count: records.length, path: `search/${srcId}/${y}.json` })
    manifest.total += records.length
  }

  stats.sources.push({
    id: srcId,
    name: srcName,
    homepage: srcHomepage,
    issues: issueCount,
    entries: entryCount,
    tools: toolCount,
    quotes: quoteCount,
  })
  stats.totals.issues += issueCount
  stats.totals.entries += entryCount
  stats.totals.tools += toolCount
  stats.totals.quotes += quoteCount
}

manifest.sources = stats.sources.map((s) => ({ id: s.id, name: s.name, homepage: s.homepage }))
await fs.writeFile(path.join(entriesRoot, 'index.json'), JSON.stringify(manifest))

stats.totals.domains = domainCount.size
stats.topDomains = [...domainCount.entries()]
  .sort((a, b) => b[1] - a[1])
  .slice(0, 20)
  .map(([domain, count]) => ({ domain, count }))

// 标签/工具类型/金句归属分布(id + 前端展示 label + 计数)
function labeledCounts(countMap, defs) {
  const labelOf = new Map((defs || []).map((d) => [d.id, d.label]))
  return [...countMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({ id, label: labelOf.get(id) || id, count }))
}
stats.tags = labeledCounts(tagCount, taxonomy.topics)
stats.toolTypes = labeledCounts(toolTypeCount, taxonomy.toolTypes)
stats.quoteCats = labeledCounts(qcCount, taxonomy.quoteCats)
stats.categories = [...catCount.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([k, count]) => {
    const [group, name] = k.split('|')
    return { group, name, count }
  })
stats.perYear = [...yearMap.values()]
  .sort((a, b) => (a.year < b.year ? 1 : -1))
  .map((v) => ({ year: v.year, issues: v.issues.size, entries: v.entries }))

await fs.writeFile(path.join(dataDir, 'stats.json'), JSON.stringify(stats))
console.log(
  `索引完成: ${manifest.sources.length} 源 / ${stats.totals.issues} 期 / ${manifest.total} 条,分块 ${manifest.chunks.length} 个`
)
