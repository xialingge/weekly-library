#!/usr/bin/env node
// 数据管道入口:读取 sources.json,逐源抓取解析,产出 data/ 结构化 JSON。
// 用法:
//   node scripts/build-data.mjs                     # 增量更新全部源
//   node scripts/build-data.mjs --source ruanyf-weekly
//   node scripts/build-data.mjs --full              # 忽略增量,全量重建
//   node scripts/build-data.mjs --limit 5 --out data-test   # 小样测试

import fs from 'node:fs/promises'
import path from 'node:path'
import { runGithubMd } from './sources/github-md.mjs'
import { runRss } from './sources/rss.mjs'
import { runSite } from './sources/site.mjs'

const args = process.argv.slice(2)
function argOf(name, defaultValue = null) {
  const i = args.indexOf(name)
  if (i === -1) return defaultValue
  const v = args[i + 1]
  return v && !v.startsWith('--') ? v : true
}

const dataDir = path.resolve(argOf('--out', 'data'))
const only = argOf('--source')
const full = args.includes('--full')
const limit = parseInt(argOf('--limit', ''), 10) || null

const log = {
  info: (...a) => console.log(...a),
  warn: (...a) => console.warn('⚠ ', ...a),
}

const RUNNERS = { 'github-md': runGithubMd, rss: runRss, site: runSite }

const config = JSON.parse(await fs.readFile(new URL('../sources.json', import.meta.url), 'utf8'))
const sources = config.sources.filter((s) => !only || s.id === only)
if (only && sources.length === 0) {
  console.error(`sources.json 中找不到源 "${only}"。可用: ${config.sources.map((s) => s.id).join(', ')}`)
  process.exit(1)
}

await fs.mkdir(dataDir, { recursive: true })
const summary = []
for (const source of sources) {
  const runner = RUNNERS[source.type]
  if (!runner) {
    log.warn(`跳过 ${source.id}: 未知类型 "${source.type}"(支持: ${Object.keys(RUNNERS).join(', ')})`)
    continue
  }
  try {
    const stats = await runner(source, { dataDir, full, limit, log })
    summary.push(stats)
  } catch (e) {
    log.warn(`源 ${source.id} 处理失败: ${e.message}`)
    summary.push({ id: source.id, error: e.message })
  }
}

console.log('\n===== 汇总 =====')
for (const s of summary) {
  if (s.error) console.log(`${s.id}: 失败 - ${s.error}`)
  else console.log(`${s.id}: ${s.issues} 期(新增 ${s.newIssues}),共 ${s.entries} 条目`)
}
if (summary.some((s) => s.error)) process.exitCode = 2
