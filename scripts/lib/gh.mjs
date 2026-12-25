// GitHub 抓取封装:raw 文件 + git trees 枚举。
// GITHUB_TOKEN(或仓库内的 github.token)可选,仅用于提升 API 限额。

const API_ROOT = 'https://api.github.com'
const RAW_ROOT = 'https://raw.githubusercontent.com'

function ghToken() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || ''
}

function apiHeaders() {
  const headers = {
    'User-Agent': 'zhoukan-data-pipeline',
    Accept: 'application/vnd.github+json',
  }
  const token = ghToken()
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function checkRateLimit(res) {
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get('x-ratelimit-remaining')
    if (remaining === '0') {
      const reset = res.headers.get('x-ratelimit-reset')
      const mins = reset ? Math.ceil((reset * 1000 - Date.now()) / 60000) : '?'
      throw new Error(
        `GitHub API 限额已用尽(${ghToken() ? '有' : '无'} token),约 ${mins} 分钟后重置。` +
          `可在 Actions 中运行(自带 token),或本地设置 GITHUB_TOKEN 环境变量。`
      )
    }
  }
}

/** 抓取仓库内一个文件的原始文本 */
export async function fetchRaw(owner, repo, ref, path) {
  const url = `${RAW_ROOT}/${owner}/${repo}/${ref}/${path}`
  const res = await fetch(url, { headers: { 'User-Agent': 'zhoukan-data-pipeline' } })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`fetchRaw ${url} -> HTTP ${res.status}`)
  return await res.text()
}

/** 枚举仓库完整文件树,返回 [{ path, size }] */
export async function fetchTree(owner, repo, ref) {
  const url = `${API_ROOT}/repos/${owner}/${repo}/git/trees/${ref}?recursive=1`
  const res = await fetch(url, { headers: apiHeaders() })
  await checkRateLimit(res)
  if (!res.ok) throw new Error(`fetchTree ${owner}/${repo}@${ref} -> HTTP ${res.status}`)
  const data = await res.json()
  if (data.truncated) {
    throw new Error(`仓库文件树过大被截断(truncated=true),${owner}/${repo} 需要改用 git clone 方式抓取`)
  }
  return (data.tree || [])
    .filter((n) => n.type === 'blob')
    .map((n) => ({ path: n.path, size: n.size || 0 }))
}

/** 并发受限地抓取一批 raw 文本,urler(item) 返回 raw 地址 */
export async function fetchTexts(items, urler, { concurrency = 8, onProgress } = {}) {
  const results = new Array(items.length)
  let cursor = 0
  let done = 0
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++
      results[i] = await (async () => {
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const res = await fetch(urler(items[i]), {
              headers: { 'User-Agent': 'zhoukan-data-pipeline' },
            })
            if (res.status === 404) return null
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            return await res.text()
          } catch (e) {
            if (attempt === 3) throw e
            await new Promise((r) => setTimeout(r, attempt * 1500))
          }
        }
      })()
      done++
      if (onProgress && done % 20 === 0) onProgress(done, items.length)
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  return results
}

/** 从 owner/repo 形式的字符串拆解 */
export function parseRepo(repoStr) {
  const m = repoStr.match(/^([\w.-]+)\/([\w.-]+)$/)
  if (!m) throw new Error(`repo 配置格式应为 "owner/name",收到: ${repoStr}`)
  return { owner: m[1], repo: m[2] }
}
