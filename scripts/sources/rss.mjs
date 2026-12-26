// RSS/Atom 型订阅源适配器(基础实现)。
// RSS 没有天然"期"概念,这里把每个 feed item 建模为一期,单一"内容"栏目。
// 适合订阅"每周发一篇汇总文章"的博主周刊;若要按月聚合需扩展本适配器。
// 每次全量重建(feed 体量小);description 仅保留纯文本前 N 字,不转存正文。

import fs from 'node:fs/promises'
import path from 'node:path'
import { preserveAnnotations } from '../lib/preserve-annotations.mjs'

const SUMMARY_MAX = 300

function stripHtml(html) {
  return (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'))
  return m ? m[1].trim() : null
}

function linkOf(block) {
  const atom = block.match(/<link[^>]*href="([^"]+)"[^>]*\/?>/i)
  if (atom) return atom[1]
  const rss = tag(block, 'link')
  return rss && !rss.startsWith('<') ? rss : null
}

function domainOf(url) {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

export async function runRss(source, { dataDir, full = true, log = console } = {}) {
  const res = await fetch(source.url, { headers: { 'User-Agent': 'zhoukan-data-pipeline' } })
  if (!res.ok) throw new Error(`抓取 RSS 失败: HTTP ${res.status}`)
  const xml = await res.text()

  const blocks = [
    ...xml.matchAll(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi),
  ].map((m) => m[0])
  log.info(`[${source.id}] RSS 共 ${blocks.length} 条`)
  if (!blocks.length) throw new Error('RSS 解析到 0 条 item,请检查 feed 地址/格式')

  const srcDir = path.join(dataDir, source.id)
  const issuesDir = path.join(srcDir, 'issues')
  if (full) await fs.rm(srcDir, { recursive: true, force: true })
  await fs.mkdir(issuesDir, { recursive: true })

  const indexIssues = []
  let seq = 0
  for (const block of blocks) {
    seq++
    const title = stripHtml(tag(block, 'title') || '(无题)')
    const link = linkOf(block)
    const pub = tag(block, 'pubDate') || tag(block, 'published') || tag(block, 'updated')
    const when = pub ? new Date(pub) : null
    const date = when && !isNaN(when) ? when.toISOString().slice(0, 10) : null
    const year = date ? parseInt(date.slice(0, 4), 10) : null
    const summary = stripHtml(tag(block, 'description') || tag(block, 'summary') || tag(block, 'content')).slice(0, SUMMARY_MAX)

    const entry = {
      id: `${source.id}-${seq}`,
      title,
      url: link,
      domain: domainOf(link),
      summary: summary || null,
      image: null,
      contributor: tag(block, 'author') ? stripHtml(tag(block, 'author')) : null,
      contributorUrl: null,
    }
    const issue = {
      source: source.id,
      number: seq,
      title,
      theme: null,
      date,
      year,
      file: null,
      original: link,
      cover: null,
      sections: [{ name: '内容', group: 'article', entries: [entry] }],
      entryCount: 1,
      parsed: true,
    }
    const issuePath = path.join(issuesDir, `${seq}.json`)
    await preserveAnnotations(issuePath, issue) // 全量重建时保全 LLM 标注
    await fs.writeFile(issuePath, JSON.stringify(issue))
    indexIssues.push({
      number: seq,
      file: null,
      title,
      theme: null,
      date,
      year,
      entries: 1,
      original: link,
    })
  }

  const index = {
    source: source.id,
    name: source.name,
    homepage: source.homepage || null,
    updated: new Date().toISOString().slice(0, 10),
    count: indexIssues.length,
    entries: indexIssues.length,
    issues: indexIssues,
  }
  await fs.writeFile(path.join(srcDir, 'index.json'), JSON.stringify(index))
  log.info(`[${source.id}] 完成: ${indexIssues.length} 条`)
  return { id: source.id, issues: indexIssues.length, newIssues: indexIssues.length, entries: indexIssues.length }
}
