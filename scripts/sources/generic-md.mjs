// 通用 markdown 周刊解析器:适用于"## 栏目 + 标准列表条目"形态的其他周刊。
// 规则比 ruanyf 专属解析器宽松:
//  - ## 标题 → 栏目(经通用别名归类)
//  - 条目支持三种编号:`- `/`* ` 标准列表、`N、`、`N. `
//  - 列表项后紧跟的缩进/普通段落视为说明文字

const SECTION_ALIASES = [
  { re: /^(封面图?|题图)$/, group: 'cover', name: '封面图' },
  { re: /^(科技动态|一句话新闻|新闻|动态|资讯)$/, group: 'news', name: '科技动态' },
  { re: /^(文章|教程|博客|深度)$/, group: 'article', name: '文章' },
  { re: /^(工具|软件|应用)$/, group: 'tool', name: '工具' },
  { re: /^(AI|人工智能|AI 相关|AIGC|LLM).*/i, group: 'ai', name: 'AI 相关' },
  { re: /^(资源|资料|书单)$/, group: 'resource', name: '资源' },
  { re: /^(图片|摄影|壁纸)$/, group: 'image', name: '图片' },
  { re: /^(文摘|评论|随笔|观点)$/, group: 'excerpt', name: '文摘' },
  { re: /^(言论|金句|本周金句|语录)$/, group: 'quote', name: '言论' },
  { re: /^(往年回顾|往期回顾)$/, group: 'skip', name: '往年回顾' },
  { re: /^(欢迎订阅|赞助|广告|关于)$/, group: 'skip', name: '赞助' },
]

const RE_LIST = /^\s*(?:[-*+]|\d+\s*[、.．])\s+(.*)$/
const RE_IMAGE = /^!\[[^\]]*\]\(\s*<?([^)\s>]+?)>?\s*(?:"[^"]*")?\s*\)/
const RE_LINK = /\[([^\]]+)\]\(\s*<?([^)\s>]+?)>?\s*(?:"[^"]*")?\)/g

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

function toPlain(md) {
  return md
    .replace(RE_IMAGE, '')
    .replace(RE_LINK, '$1')
    .replace(/[*_`]{1,2}/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function classify(rawName) {
  const bracket = rawName.match(/^\[(.+?)\]\s*(.*)$/)
  const base = bracket ? bracket[2].trim() : rawName.trim()
  for (const alias of SECTION_ALIASES) {
    if (alias.re.test(base)) return { ...alias }
  }
  return { group: 'other', name: base || rawName }
}

/** 解析一期 markdown(通用规则)。dateInfo 来自适配器(文件名/日期推断)。 */
export function parseIssue({ sourceId, file, text, dateInfo }) {
  const lines = text.split(/\r?\n/)
  const h1 = lines.find((l) => /^#\s+/.test(l)) || ''
  const issue = {
    source: sourceId,
    number: null,
    title: h1.replace(/^#\s+/, '').trim() || file,
    theme: null,
    date: dateInfo?.date || null,
    year: dateInfo?.year || null,
    file,
    original: null,
    cover: null,
    sections: [],
  }

  const rawSections = []
  let current = null
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+?)\s*$/)
    if (h2) {
      if (current) rawSections.push(current)
      current = { rawName: h2[1].trim(), lines: [] }
      continue
    }
    if (current) current.lines.push(line)
  }
  if (current) rawSections.push(current)

  // H1 或文件名里猜期号
  const numMatch = issue.title.match(/(?:期|issue|vol|#)\s*[#:：]?\s*(\d+)/i)
  if (numMatch) issue.number = parseInt(numMatch[1], 10)

  let seq = 1
  for (const sec of rawSections) {
    const cls = classify(sec.rawName)
    if (cls.group === 'skip') continue
    if (cls.group === 'cover') {
      const img = sec.lines.map((l) => l.match(RE_IMAGE)).find(Boolean)
      if (img) issue.cover = stripUtm(img[1])
      continue
    }
    const entries = []
    let cur = null
    const flush = () => {
      if (!cur) return
      let url = null
      RE_LINK.lastIndex = 0
      const lm = RE_LINK.exec(cur.numText)
      if (lm) url = stripUtm(lm[2])
      const title = toPlain(cur.numText)
      let summary = toPlain(cur.bodyLines.filter((l) => !RE_IMAGE.test(l)).join('\n'))
      if (!summary && title && title !== toPlain(h1)) summary = null
      entries.push({
        id: `${sourceId}-${issue.number ?? file}-${seq++}`,
        title: title || summary?.slice(0, 60) || null,
        url: url || null,
        domain: domainOf(url),
        summary: summary || null,
        image: (cur.bodyLines.map((l) => l.match(RE_IMAGE)).find(Boolean) || [])[1] || null,
        contributor: null,
        contributorUrl: null,
      })
      cur = null
    }
    for (const line of sec.lines) {
      const lm = line.match(RE_LIST)
      if (lm) {
        flush()
        cur = { numText: lm[1], bodyLines: [] }
        continue
      }
      if (cur) {
        if (line.trim()) cur.bodyLines.push(line.trim())
      } else if (line.trim() && RE_LINK.test(line)) {
        // 无列表标记但含链接的独立段落,视为一条目(避免栏目引言误入)
        cur = { numText: line.trim(), bodyLines: [] }
      }
    }
    flush()
    if (entries.length) issue.sections.push({ name: cls.name || sec.rawName, group: cls.group, entries })
  }
  issue.entryCount = issue.sections.reduce((n, s) => n + s.entries.length, 0)
  issue.parsed = true
  return issue
}
