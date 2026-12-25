#!/usr/bin/env node
// LLM 标注:按 tags.json 体系给 data/ 下条目补充主题标签(tags)、工具类型(toolType)、金句归属(quoteCat)。
// 走 OpenAI 兼容 chat/completions 接口(智谱/DeepSeek/OpenAI/本地 vLLM 均可)。
//
// 配置(二选一,环境变量优先):
//   llm.json(本地文件,已 gitignore,参考 llm.example.json)
//   环境变量 LLM_API_KEY / LLM_BASE_URL / LLM_MODEL(CI 用 secrets 配置)
//
// 用法:
//   node scripts/enrich-llm.mjs                  # 增量:只标注还没有 tags 字段的条目(可中断续跑)
//   node scripts/enrich-llm.mjs --source ruanyf-weekly
//   node scripts/enrich-llm.mjs --fresh          # 清掉现有标注,按当前 tags.json 全量重标
//   node scripts/enrich-llm.mjs --limit 200      # 试跑前 200 条
//
// 未配置密钥时打印提示并以 0 退出(CI 未配 secrets 不至于让流水线失败)。

import fs from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const argOf = (name, d = null) => {
  const i = args.indexOf(name)
  if (i === -1) return d
  const v = args[i + 1]
  return v && !v.startsWith('--') ? v : true
}

const dataDir = path.resolve(argOf('--out', 'data'))
const only = argOf('--source')
const fresh = args.includes('--fresh')
const limit = parseInt(argOf('--limit', ''), 10) || null

let fileCfg = {}
try {
  fileCfg = JSON.parse(await fs.readFile(new URL('../llm.json', import.meta.url), 'utf8'))
} catch {
  /* 用环境变量 */
}
const apiKey = fileCfg.apiKey || process.env.LLM_API_KEY || ''
const baseUrl = (fileCfg.baseUrl || process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '')
const model = fileCfg.model || process.env.LLM_MODEL || ''
const batchSize = fileCfg.batchSize || 40
const concurrency = fileCfg.concurrency || 3
const batchDelayMs = fileCfg.batchDelayMs ?? 1500 // 每个工作线程批间等待,平滑速率防限流

if (!apiKey || !model) {
  console.log('未配置 LLM(需要 llm.json 或环境变量 LLM_API_KEY/LLM_MODEL),跳过标注。')
  console.log('本地: 复制 llm.example.json 为 llm.json 并填入密钥;CI: 配置仓库 secrets。')
  process.exit(0)
}

const taxonomy = JSON.parse(await fs.readFile(new URL('../tags.json', import.meta.url), 'utf8'))
const topicIds = new Set(taxonomy.topics.map((t) => t.id))
const toolTypeIds = new Set((taxonomy.toolTypes || []).map((t) => t.id))
const qcIds = new Set((taxonomy.quoteCats || []).map((t) => t.id))

// 1. 枚举全部期文件,收集待标注条目
const sourceDirs = only
  ? [only]
  : (await fs.readdir(dataDir, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && d.name !== 'search')
      .map((d) => d.name)

const issues = [] // { file, issue }
for (const s of sourceDirs) {
  const dir = path.join(dataDir, s, 'issues')
  let files
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.json'))
  } catch {
    continue
  }
  for (const f of files) {
    issues.push({
      file: path.join(dir, f),
      issue: JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')),
    })
  }
}

const pending = []
for (const it of issues) {
  for (const sec of it.issue.sections || []) {
    for (const e of sec.entries || []) {
      if (fresh) {
        delete e.tags
        delete e.toolType
        delete e.quoteCat
      }
      if (!Array.isArray(e.tags)) pending.push({ e, meta: it })
    }
  }
}
const targets = limit ? pending.slice(0, limit) : pending
console.log(`待标注 ${pending.length} 条,本次处理 ${targets.length} 条${limit ? '(--limit 截断)' : ''}`)
if (!targets.length) process.exit(0)

// 2. 批量请求
const byId = new Map(targets.map((t) => [t.e.id, t]))
const taxonomyJson = JSON.stringify({
  topics: taxonomy.topics,
  toolTypes: taxonomy.toolTypes || [],
  quoteCats: taxonomy.quoteCats || [],
})

const SYSTEM_PROMPT = `你是科技周刊数据标注助手。对给定条目从固定标签体系中挑选标签。
规则:
1. 每条输出 0-4 个主题标签 id,只能用体系内的 id,禁止发明新 id;依据不足就不打,宁缺毋滥。
2. 明显是工具推荐(g:tool)的条目,额外给出 toolType(只能用工具类型表中的 id);非工具条目不输出。
3. 言论/引语类(g:quote)条目,额外给出 qc(只能用金句归属表中的 id);非言论条目不输出。
只输出 JSON,不要任何其他文字,格式:
{"tags":{"<条目id>":["标签id",...]},"toolType":{"<条目id>":"工具类型id"},"qc":{"<条目id>":"归属id"}}
后两个对象只包含符合第2/3条的条目。`

function userPrompt(batch) {
  const items = batch.map(({ e }) => ({
    id: e.id,
    g: byId.get(e.id)?.g,
    title: (e.title || '').slice(0, 80),
    s: (e.text || e.summary || '').slice(0, 180),
  }))
  return `标签体系:\n${taxonomyJson}\n\n条目列表:\n${JSON.stringify(items)}`
}

// g 字段(栏目组)在标注时补进上下文,帮助模型判断工具/言论
for (const it of issues) {
  for (const sec of it.issue.sections || []) {
    for (const e of sec.entries || []) if (byId.has(e.id)) byId.get(e.id).g = sec.group
  }
}

function extractJson(text) {
  // 推理模型(MiniMax M 系/DeepSeek R1 等)可能在正文前输出思考块,先剥离
  const cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1) throw new Error('响应中无 JSON 对象')
  return JSON.parse(cleaned.slice(start, end + 1))
}

async function annotate(batch, attempt = 1) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt(batch) },
      ],
    }),
  })
  if (res.status === 429 || res.status >= 500) {
    const bodyText = await res.text().catch(() => '')
    // 2062"速率限制"为滚动窗口限流,走正常退避重试,等待后通常可恢复
    if (/速率限制/i.test(bodyText)) {
      if (attempt >= 6) throw new Error(`HTTP ${res.status} 速率限制,重试耗尽 ${bodyText.slice(0, 100)}`)
      const retryAfter = parseInt(res.headers.get('retry-after') || '', 10)
      const wait = retryAfter > 0 ? retryAfter * 1000 : [0, 15000, 45000, 90000, 180000, 300000][attempt]
      console.warn(`  HTTP ${res.status} 速率限制,${Math.round(wait / 1000)}s 后第 ${attempt + 1}/6 次重试`)
      await new Promise((r) => setTimeout(r, wait))
      return annotate(batch, attempt + 1)
    }
    // 配额耗尽类(2056 用量上限/积分/套餐)等待无意义,快速失败并带上服务端说明
    if (/用量上限|配额|套餐|积分|quota|credit|balance/i.test(bodyText)) {
      const msg = bodyText.match(/"message":"([^"]+)"/)?.[1] || '配额耗尽'
      throw new Error(`配额不足,需充值/换 key: ${msg}`)
    }
    if (attempt >= 6) throw new Error(`HTTP ${res.status},重试耗尽 ${bodyText.slice(0, 120)}`)
    // 优先按服务端 Retry-After 等待,否则指数退避:10s/30s/60s/120s/300s
    const retryAfter = parseInt(res.headers.get('retry-after') || '', 10)
    const wait = retryAfter > 0 ? retryAfter * 1000 : [0, 10000, 30000, 60000, 120000, 300000][attempt]
    console.warn(`  HTTP ${res.status},${Math.round(wait / 1000)}s 后第 ${attempt + 1}/6 次重试(本批 ${batch.length} 条)`)
    await new Promise((r) => setTimeout(r, wait))
    return annotate(batch, attempt + 1)
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = await res.json()
  const content = data.choices?.[0]?.message?.content || ''
  return extractJson(typeof content === 'string' ? content : JSON.stringify(content))
}

const dirtyFiles = new Set()
let done = 0
let failed = 0

function applyResults(resp, batch) {
  const tags = resp.tags || {}
  const toolType = resp.toolType || {}
  const qc = resp.qc || {}
  for (const { e } of batch) {
    const ids = Array.isArray(tags[e.id]) ? tags[e.id].filter((t) => topicIds.has(t)).slice(0, 4) : []
    if (ids.length) e.tags = ids
    if (toolTypeIds.has(toolType[e.id])) e.toolType = toolType[e.id]
    if (qcIds.has(qc[e.id])) e.quoteCat = qc[e.id]
    dirtyFiles.add(e.id) // 记录待写盘的条目
  }
}

async function flushDirty() {
  for (const it of issues) {
    if (!it.issue.sections?.some((s) => s.entries?.some((e) => dirtyFiles.has(e.id)))) continue
    await fs.writeFile(it.file, JSON.stringify(it.issue))
  }
  dirtyFiles.clear()
}

const queue = []
for (let i = 0; i < targets.length; i += batchSize) queue.push(targets.slice(i, i + batchSize))
const totalBatches = queue.length
let batchDone = 0

async function worker() {
  while (queue.length) {
    const batch = queue.shift()
    try {
      const resp = await annotate(batch)
      applyResults(resp, batch)
    } catch (err) {
      failed++
      console.warn(`  批次失败(${batch.length} 条,可重跑续标): ${err.message}`)
    }
    // 批间节流,平滑请求速率(cfg.batchDelayMs 可调)
    await new Promise((r) => setTimeout(r, batchDelayMs))
    batchDone++
    done += batch.length
    if (batchDone % 10 === 0 || batchDone === totalBatches) {
      console.log(`进度: ${done}/${targets.length} 条(批次 ${batchDone}/${totalBatches})`)
      await flushDirty()
    }
  }
}

console.log(`模型 ${model} @ ${baseUrl},批大小 ${batchSize},并发 ${concurrency},批间隔 ${batchDelayMs}ms`)
await Promise.all(Array.from({ length: concurrency }, worker))
await flushDirty()
console.log(`标注完成: 处理 ${done} 条,失败批次 ${failed}(约 ${failed * batchSize} 条未标注)`)
if (failed > 0) {
  console.log('存在失败批次,重新运行本命令即可续标(已标注条目会自动跳过)。')
  process.exitCode = 2
}
