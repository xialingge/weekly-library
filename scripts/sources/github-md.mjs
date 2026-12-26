// github-md 型订阅源适配器:
// 周刊以 markdown 文件形式存放在 GitHub 仓库某目录下(如 ruanyf/weekly 的 docs/issue-N.md)。
// 增量策略:比对已有 index.json 中的 file 列表,只抓取新增文件。

import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fetchTree, fetchTexts, parseRepo } from '../lib/gh.mjs'
import { preserveAnnotations } from '../lib/preserve-annotations.mjs'
import { parseIssue as parseRuanyf, parseReadmeIndex } from './ruanyf-weekly.mjs'
import { parseIssue as parseGeneric } from './generic-md.mjs'

const execFileP = promisify(execFile)

const PARSERS = {
  ruanyf: parseRuanyf,
  generic: parseGeneric,
}

/** 文件名中的数字,用于自然排序(issue-2 排在 issue-10 前) */
function fileOrder(file) {
  const m = file.match(/(\d+)/g)
  return m ? parseInt(m[m.length - 1], 10) : 0
}

/**
 * 通过 git 历史获取每个文件的首次提交日期(即发布日期)。
 * 用 blob 过滤的无 checkout 克隆,仓库再大也只拉元数据。缓存于 .cache/。
 * 失败(无 git/网络受限)返回空 Map,由调用方回退到 README 年份索引。
 */
async function gitDatesMap(source, owner, repo, ref, log) {
  const cacheDir = path.resolve('.cache', `${source.id}.git`)
  const url = `https://github.com/${owner}/${repo}.git`
  try {
    try {
      await fs.access(path.join(cacheDir, 'HEAD'))
      await execFileP('git', ['-C', cacheDir, 'fetch', 'origin'], { timeout: 120000 })
    } catch {
      await fs.mkdir(path.dirname(cacheDir), { recursive: true })
      await fs.rm(cacheDir, { recursive: true, force: true })
      await execFileP('git', ['clone', '--filter=blob:none', '--no-checkout', url, cacheDir], {
        timeout: 300000,
      })
    }
    const branch = `origin/${ref}`
    // 不加 --diff-filter:文件可能经重命名进入仓库而漏掉 A 事件。
    // git log 按时间倒序输出,对同一文件反复覆盖,最终留下的即最老的(创建)日期。
    const { stdout } = await execFileP(
      'git',
      ['-C', cacheDir, 'log', branch, '--name-only', '--format=%ad', '--date=short'],
      { maxBuffer: 64 * 1024 * 1024, timeout: 120000 }
    )
    const map = new Map()
    let currentDate = null
    for (const line of stdout.split(/\r?\n/)) {
      const line2 = line.trim()
      if (/^\d{4}-\d{2}-\d{2}$/.test(line2)) {
        currentDate = line2
        continue
      }
      if (line2 && currentDate) map.set(line2, currentDate)
    }
    log.info(`[${source.id}] git 日期: ${map.size} 个文件`)
    return map
  } catch (e) {
    log.warn(`[${source.id}] git 日期获取失败,回退 README 索引: ${e.message.split('\n')[0]}`)
    return new Map()
  }
}

export async function runGithubMd(source, { dataDir, full = false, limit = null, log = console } = {}) {
  const { owner, repo } = parseRepo(source.repo)
  const ref = source.ref || 'master'
  const dir = (source.dir || '').replace(/^\/*/, '').replace(/\/*$/, '')
  const include = new RegExp(source.include || '.+')
  const parser = PARSERS[source.parser || 'generic']
  if (!parser) throw new Error(`未知解析器 "${source.parser}",可选: ${Object.keys(PARSERS).join(', ')}`)

  const srcDir = path.join(dataDir, source.id)
  const issuesDir = path.join(srcDir, 'issues')
  await fs.mkdir(issuesDir, { recursive: true })

  // 全量重建时清空旧数据
  if (full) {
    await fs.rm(srcDir, { recursive: true, force: true })
    await fs.mkdir(issuesDir, { recursive: true })
  }

  // 1. 枚举上游文件树
  log.info(`[${source.id}] 枚举 ${source.repo}@${ref} 文件树...`)
  const tree = await fetchTree(owner, repo, ref)
  const files = tree
    .map((n) => n.path)
    .filter((p) => (!dir || p.startsWith(dir + '/')) && include.test(path.basename(p)))
    .sort((a, b) => fileOrder(a) - fileOrder(b))
  log.info(`[${source.id}] 匹配到 ${files.length} 个文件`)

  // 2. 增量:跳过已收录文件
  const indexPath = path.join(srcDir, 'index.json')
  let existing = { source: source.id, name: source.name, count: 0, issues: [] }
  const knownFiles = new Set()
  try {
    existing = JSON.parse(await fs.readFile(indexPath, 'utf8'))
    for (const it of existing.issues || []) knownFiles.add(it.file)
  } catch {
    /* 首次运行 */
  }
  let todo = files.filter((f) => !knownFiles.has(f))
  if (limit != null) todo = todo.slice(0, limit)
  log.info(`[${source.id}] 已收录 ${knownFiles.size} 期,本次待抓取 ${todo.length} 期`)

  // 3. 日期来源:git 首次提交日期(精确到日)优先,README 期号索引(年份)兜底
  const dateMap = new Map() // file -> {date, year}
  if (todo.length) {
    if (source.gitDates !== false) {
      const gitMap = await gitDatesMap(source, owner, repo, ref, log)
      for (const [file, date] of gitMap) dateMap.set(file, { date, year: date.slice(0, 4) })
    }
    if (source.parser === 'ruanyf' && source.readmeIndex !== false) {
      const [readme] = await fetchTexts([{ path: source.readmeIndex || 'README.md' }], (x) =>
        rawUrl(owner, repo, ref, x.path)
      )
      if (readme) {
        const yearMap = parseReadmeIndex(readme)
        for (const f of todo) {
          if (dateMap.has(f)) continue
          const num = parseInt(f.match(/(\d+)[^.]*\.md?$/)?.[1] ?? '0', 10) || null
          const info = yearMap.get(num)
          if (info) dateMap.set(f, { date: info.date, year: info.year })
        }
      }
      log.info(`[${source.id}] 待抓取 ${todo.length} 期中 ${[...todo].filter((f) => dateMap.has(f)).length} 期有日期`)
    }
  }

  // 4. 抓取并解析
  const results = await fetchTexts(todo, (f) => rawUrl(owner, repo, ref, f), {
    concurrency: 8,
    onProgress: (d, n) => log.info(`[${source.id}] 抓取进度 ${d}/${n}`),
  })

  const newIssues = []
  let entryTotal = 0
  for (let i = 0; i < todo.length; i++) {
    const file = todo[i]
    const text = results[i]
    if (!text) {
      log.warn(`[${source.id}] 抓取失败,跳过: ${file}`)
      continue
    }
    const numFromFile = parseInt(file.match(/(\d+)[^.]*\.md?$/)?.[1] ?? '0', 10) || null
    const issue = parser({ sourceId: source.id, file, text, dateInfo: dateMap.get(file) })
    if (issue.number == null) issue.number = numFromFile
    issue.original =
      source.originalBase
        ? `${source.originalBase.replace(/\/*$/, '')}/${file}`
        : `https://github.com/${owner}/${repo}/blob/${ref}/${file}`

    const issuePath = path.join(issuesDir, `${issue.number}.json`)
    await preserveAnnotations(issuePath, issue) // 全量重建时保全 LLM 标注
    await fs.writeFile(issuePath, JSON.stringify(issue))
    entryTotal += issue.entryCount || 0
    newIssues.push({
      number: issue.number,
      file,
      title: issue.title,
      theme: issue.theme,
      date: issue.date,
      year: issue.year,
      entries: issue.entryCount || 0,
      original: issue.original,
    })
  }

  // 5. 合并重建 index.json
  const merged = new Map()
  for (const it of existing.issues || []) merged.set(it.number, it)
  for (const it of newIssues) merged.set(it.number, it)
  const issues = [...merged.values()].sort((a, b) => a.number - b.number)
  const index = {
    source: source.id,
    name: source.name,
    homepage: source.homepage || null,
    updated: new Date().toISOString().slice(0, 10),
    count: issues.length,
    entries: issues.reduce((n, it) => n + (it.entries || 0), 0),
    issues,
  }
  await fs.writeFile(indexPath, JSON.stringify(index))
  log.info(`[${source.id}] 完成: 共 ${issues.length} 期,本次新增 ${newIssues.length} 期 / ${entryTotal} 条`)
  return { id: source.id, issues: issues.length, newIssues: newIssues.length, entries: index.entries }
}

function rawUrl(owner, repo, ref, filePath) {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath}`
}
