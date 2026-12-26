// site 型订阅源适配器:面向 Hexo/Hugo 等静态博客的周刊。
// 数据来源(按优先级):
//   1. {searchJson}(如 Hexo 本地搜索 /search.json):全站文章清单,含 title/path/content/anchors
//   2. 文章页 meta(article:published_time / <time>):发布日期(清单里通常没有日期)
// 内容结构:用 anchors(标题锚点+偏移)把全文切成条目,锚点缺失时整篇合为一条目。
//
// 配置示例:
//   { "id": "wmyskxz-weekly", "name": "代码之外周刊", "type": "site",
//     "origin": "https://wmyskxz.cn", "searchJson": "/search.json",
//     "include": "^/weekly/\\d+/?$" }
// 增量策略:比对已收录 path,只抓新文章页(取日期)。

import fs from 'node:fs/promises'
import path from 'node:path'
import { fetchTexts } from '../lib/gh.mjs'
import { preserveAnnotations } from '../lib/preserve-annotations.mjs'

function stripUtm(url) {
  if (!url) return url
  return url.replace(/([?&])utm_[^&]*&?/g, '$1').replace(/[?&]$/, '')
}

function domainOf(url) {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** 从文章页 HTML 提取发布日期(北京时间口径) */
function extractDate(html) {
  const m =
    html.match(/article:published_time"\s+content="([^"]+)"/) ||
    html.match(/<time[^>]*datetime="([^"]+)"/)
  if (!m) return null
  const d = new Date(m[1])
  if (isNaN(d)) return null
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

/** 标题里的主题:全角/半角冒号后的部分 */
function themeOf(title) {
  const m = title.match(/[::]\s*(.+)$/)
  return m ? m[1].trim() : null
}

function buildIssue(source, post, date) {
  const number = parseInt(post.path.match(/(\d+)[/\\]?$/)?.[1] ?? '0', 10) || null
  const original = stripUtm(`${source.origin.replace(/\/+$/, '')}${post.path}`)
  const domain = domainOf(original)
  const content = (post.content || '').replace(/\s+/g, ' ').trim()
  const anchors = (post.anchors || [])
    .filter((a) => typeof a.offset === 'number')
    .sort((a, b) => a.offset - b.offset)

  const entries = []
  const push = (title, text) => {
    const t = (text || '').trim()
    if (!t) return
    entries.push({
      id: `${source.id}-${number ?? post.path}-${entries.length + 1}`,
      title: title || null,
      url: original,
      domain,
      summary: t.slice(0, 200) || null,
      text: t,
      image: null,
      contributor: null,
      contributorUrl: null,
    })
  }

  if (!content) {
    /* 空内容跳过 */
  } else if (!anchors.length) {
    push(post.title, content)
  } else {
    push(null, content.slice(0, anchors[0].offset)) // 引言/题图
    for (let i = 0; i < anchors.length; i++) {
      const end = anchors[i + 1]?.offset ?? content.length
      const heading = (anchors[i].text || '').replace(/\s+/g, ' ').trim()
      let chunk = content.slice(anchors[i].offset, end).trim()
      // 锚点正文以标题文字开头(纯文本里标题被保留),去掉重复的前缀
      if (heading && chunk.startsWith(heading)) chunk = chunk.slice(heading.length).trim()
      push(heading || null, chunk)
    }
  }

  return {
    source: source.id,
    number,
    title: post.title,
    theme: themeOf(post.title),
    date,
    year: date ? date.slice(0, 4) : null,
    file: post.path,
    original,
    cover: null,
    sections: entries.length ? [{ name: '内容', group: 'article', entries }] : [],
    entryCount: entries.length,
    parsed: true,
  }
}

export async function runSite(source, { dataDir, full = false, limit = null, log = console } = {}) {
  const origin = source.origin.replace(/\/+$/, '')
  const srcDir = path.join(dataDir, source.id)
  const issuesDir = path.join(srcDir, 'issues')
  if (full) {
    await fs.rm(srcDir, { recursive: true, force: true })
  }
  await fs.mkdir(issuesDir, { recursive: true })

  // 1. 全量清单
  log.info(`[${source.id}] 拉取清单 ${origin}${source.searchJson}`)
  const res = await fetch(origin + source.searchJson, { headers: { 'User-Agent': 'zhoukan-data-pipeline' } })
  if (!res.ok) throw new Error(`searchJson 拉取失败: HTTP ${res.status}`)
  const posts = await res.json()
  if (!Array.isArray(posts)) throw new Error('searchJson 顶层不是数组,请检查配置/主题')
  const include = new RegExp(source.include || '.+')
  const targets = posts.filter((p) => include.test(p.path || ''))
  log.info(`[${source.id}] 清单 ${posts.length} 篇,匹配 ${targets.length} 篇`)

  // 2. 增量:跳过已收录 path
  const indexPath = path.join(srcDir, 'index.json')
  const existing = { source: source.id, name: source.name, count: 0, issues: [] }
  const knownPaths = new Set()
  try {
    const idx = JSON.parse(await fs.readFile(indexPath, 'utf8'))
    existing.issues = idx.issues || []
    for (const it of existing.issues) if (it.file) knownPaths.add(it.file)
  } catch {
    /* 首次运行 */
  }
  let todo = targets.filter((p) => !knownPaths.has(p.path))
  if (limit != null) todo = todo.slice(0, limit)
  log.info(`[${source.id}] 已收录 ${knownPaths.size} 篇,本次待抓取 ${todo.length} 篇`)

  // 3. 抓文章页取日期
  const pages = await fetchTexts(todo, (p) => `${origin}${p.path}`, {
    concurrency: 6,
    onProgress: (d, n) => log.info(`[${source.id}] 抓取进度 ${d}/${n}`),
  })

  const newIssues = []
  for (let i = 0; i < todo.length; i++) {
    const post = todo[i]
    const date = pages[i] ? extractDate(pages[i]) : null
    if (!pages[i]) log.warn(`[${source.id}] 页面抓取失败,跳过: ${post.path}`)
    const issue = buildIssue(source, post, date)
    if (!issue.entryCount) continue
    const issuePath = path.join(issuesDir, `${issue.number ?? i}.json`)
    await preserveAnnotations(issuePath, issue) // 全量重建时保全 LLM 标注
    await fs.writeFile(issuePath, JSON.stringify(issue))
    newIssues.push({
      number: issue.number,
      file: post.path,
      title: issue.title,
      theme: issue.theme,
      date: issue.date,
      year: issue.year,
      entries: issue.entryCount,
      original: issue.original,
    })
  }

  // 4. 合并重建 index.json
  const merged = new Map()
  for (const it of existing.issues) merged.set(it.file || it.number, it)
  for (const it of newIssues) merged.set(it.file, it)
  const issues = [...merged.values()].sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
  const index = {
    source: source.id,
    name: source.name,
    homepage: source.homepage || origin,
    updated: new Date().toISOString().slice(0, 10),
    count: issues.length,
    entries: issues.reduce((n, it) => n + (it.entries || 0), 0),
    issues,
  }
  await fs.writeFile(indexPath, JSON.stringify(index))
  log.info(
    `[${source.id}] 完成: 共 ${issues.length} 期,本次新增 ${newIssues.length} 期 / ${index.entries} 条`
  )
  return { id: source.id, issues: issues.length, newIssues: newIssues.length, entries: index.entries }
}
