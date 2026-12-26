// ruanyf/weekly 专属解析器。
// 该周刊的 markdown 是"伪标准"格式,规则来自对第 1/340/425 期的实测:
//  - 条目编号是全角顿号 `1、`,不是标准 markdown 列表,不能依赖 md AST
//  - 条目 = 编号行 → (可选独立图片行) → 说明段落,段落与下一编号间无标记
//  - 栏目名随年代漂移:科技动态≈一句话新闻、言论≈本周金句、评论≈文摘
//  - 主题文章是"自由命名的 ## 标题",出现在首个固定栏目之前,一期可能多篇
//  - 早期(2018 年前 20 期)标题为 `每周分享第 N 期`,栏目集合不同
//  - 文内无日期,日期取自仓库 README.md 的 年→月→期号 索引
//  - `（完）` 是可靠的文件结束哨兵

// 栏目名 → 归一化 group。前端筛选、工具库、金句页都基于 group。
const SECTION_ALIASES = [
  { re: /^(封面图?|题图)$/, group: 'cover', name: '封面图' },
  { re: /^(科技动态|一句话新闻|新闻|随想|新奇|资讯)$/, group: 'news', name: '科技动态' },
  { re: /^文章$/, group: 'article', name: '文章' },
  { re: /^教程$/, group: 'article', name: '教程' },
  { re: /^(工具|软件)$/, group: 'tool', name: '工具' },
  { re: /^AI\s*相关.*$/i, group: 'ai', name: 'AI 相关' },
  { re: /^资源$/, group: 'resource', name: '资源' },
  { re: /^(图片|本周图片|每周图片|图片和视频|图片与视频|图片[:：].*)$/, group: 'image', name: '图片' },
  { re: /^(文摘|评论)$/, group: 'excerpt', name: '文摘' },
  { re: /^(言论|本周金句|金句|言论与数字|言论和数字|言论和数据)$/, group: 'quote', name: '言论' },
  { re: /^(往年回顾|历史上的本周|回顾)$/, group: 'skip', name: '往年回顾' },
  { re: /^(欢迎订阅|订阅|赞助|广告)$/, group: 'skip', name: '赞助' },
  { re: /^(完)$/, group: 'skip', name: '完' },
]

// 出现在这些固定栏目之前的未知 ## 标题视为"本期主题文章"
const FIXED_RE = SECTION_ALIASES.map((a) => a.re)

const RE_ENTRY = /^\s*(\d+)\s*[、.．]\s*(.*)$/
const RE_IMAGE = /^!\[[^\]]*\]\(\s*<?([^)\s>]+?)>?\s*(?:"[^"]*")?\s*\)/
const RE_LINK = /\[([^\]]+)\]\(\s*<?([^)\s>]+?)>?\s*(?:"[^"]*")?\)/g
const RE_CONTRIB = /[（(]\s*\[@([^\]]+)\]\(([^)\s]+)\)[^\)）]*投稿[^\)）]*[)）]/
const RE_VIA_LINE = /^\s*(\(|（)?\[via\]/i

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

/** 把一段 markdown 文本转为纯文本:链接取文字,去图片/强调标记 */
function toPlain(md) {
  return md
    .replace(RE_IMAGE, '')
    .replace(RE_LINK, '$1')
    .replace(/[*_`]{1,2}/g, '')
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function classifySection(rawName, seenFixed) {
  const trimmed = rawName.trim()
  // [活动] xxx 这类方括号前缀通告
  const bracket = trimmed.match(/^\[(.+?)\]\s*(.*)$/)
  const base = bracket ? bracket[2].trim() : trimmed
  for (const alias of SECTION_ALIASES) {
    if (alias.re.test(base)) return { ...alias }
  }
  if (bracket && /活动|比赛|征集|投票/.test(bracket[1])) {
    return { group: 'activity', name: base || bracket[1] }
  }
  if (!seenFixed) return { group: 'theme', name: base } // 首个固定栏目之前 → 主题文章
  // 早期期刊有用链接当栏目标题的脏数据,给个可读名
  if (/^[(（]?\s*(https?:\/\/)/.test(base)) return { group: 'other', name: '延伸阅读' }
  return { group: 'other', name: base }
}

/** 解析单条目(编号行 + 后续内容行)为统一 entry */
function buildEntry(ctx) {
  const { numText, bodyLines } = ctx
  const summaryLines = []
  let image = null

  for (const line of bodyLines) {
    const img = line.match(RE_IMAGE)
    if (img) {
      if (!image) image = stripUtm(img[1])
      continue
    }
    if (RE_VIA_LINE.test(line)) continue
    if (line.trim()) summaryLines.push(line.trim())
  }

  let summary = toPlain(summaryLines.join('\n'))
  let contributor = null
  let contributorUrl = null
  const contrib = summary.match(RE_CONTRIB)
  if (contrib) {
    contributor = contrib[1]
    contributorUrl = contrib[2]
    summary = summary.replace(RE_CONTRIB, '').replace(/\s*[（(]\s*[)）]\s*$/, '').trim()
  }

  // 标题:编号行文字(链接取文字);URL:编号行第一个链接,缺失时看说明段
  let url = null
  RE_LINK.lastIndex = 0
  const linkMatch = RE_LINK.exec(numText)
  if (linkMatch) url = stripUtm(linkMatch[2])
  const title = toPlain(numText)
  if (!url) {
    const m2 = summary.match(RE_LINK)
    if (m2) url = stripUtm(m2[2])
  }

  const entry = {
    id: `${ctx.meta.sourceId}-${ctx.meta.number}-${ctx.meta.seq++}`,
    title: title || null,
    url: url || null,
    domain: domainOf(url),
    summary: summary || null,
    image,
    contributor,
    contributorUrl,
  }
  if (!entry.title && summary) entry.title = summary.slice(0, 60)
  return entry
}

/** 言论条目:编号行单独成行,引文段 + `-- [出处](url)` 署名行 */
function buildQuoteEntry(ctx) {
  const entry = buildEntry(ctx)
  let text = entry.summary || ''
  let sourceTitle = null
  let sourceUrl = null
  const srcRe = /--\s*\[([^\]]+)\]\(([^)\s]+)\)/
  const m = text.match(srcRe)
  if (m) {
    sourceTitle = m[1]
    sourceUrl = stripUtm(m[2])
    text = text.replace(srcRe, '').trim()
  } else {
    const dashRe = /--\s*([^-\n][^\n]*)$/
    const m2 = text.match(dashRe)
    if (m2) {
      sourceTitle = toPlain(m2[1])
      text = text.replace(dashRe, '').trim()
    }
  }
  entry.text = text || null
  entry.sourceTitle = sourceTitle
  entry.sourceUrl = sourceUrl
  entry.summary = (text || '').slice(0, 120) || null
  entry.title = (text || '').replace(/\s+/g, ' ').slice(0, 50)
  return entry
}

/** 主题文章/活动通告等散文体栏目:整段合为一条目,栏目名作标题 */
function buildProseEntry(bodyLines, sectionName, meta) {
  const body = bodyLines.join('\n')
  let url = null
  RE_LINK.lastIndex = 0
  const lm = RE_LINK.exec(body)
  if (lm) url = stripUtm(lm[2])
  const img = bodyLines.map((l) => l.match(RE_IMAGE)).find(Boolean)
  const text = toPlain(bodyLines.filter((l) => !RE_IMAGE.test(l) && !RE_VIA_LINE.test(l)).join('\n'))
  return {
    id: `${meta.sourceId}-${meta.number}-${meta.seq++}`,
    title: sectionName || (text || '').slice(0, 60) || null,
    url,
    domain: domainOf(url),
    summary: text.slice(0, 800) || null,
    image: img ? stripUtm(img[1]) : null,
    contributor: null,
    contributorUrl: null,
  }
}

/** 图片栏目且无编号时:按图片行切块,后续文字行作题注 */
function buildImageEntries(bodyLines, meta) {
  const entries = []
  let cur = null
  const flush = () => {
    if (!cur) return
    const caption = toPlain(cur.captionLines.join('\n'))
    let url = null
    RE_LINK.lastIndex = 0
    const lm = RE_LINK.exec(cur.captionLines.join('\n'))
    if (lm) url = stripUtm(lm[2])
    entries.push({
      id: `${meta.sourceId}-${meta.number}-${meta.seq++}`,
      title: caption.slice(0, 60) || null,
      url,
      domain: domainOf(url),
      summary: caption || null,
      image: cur.image,
      contributor: null,
      contributorUrl: null,
    })
    cur = null
  }
  for (const line of bodyLines) {
    const img = line.match(RE_IMAGE)
    if (img) {
      flush()
      cur = { image: stripUtm(img[1]), captionLines: [] }
    } else if (cur && line.trim()) {
      cur.captionLines.push(line.trim())
    }
  }
  flush()
  return entries
}

/** 把某栏目 body 行集合切成条目 */
function splitEntries(bodyLines, group, meta, sectionName) {
  const hasNumbered = bodyLines.some((l) => RE_ENTRY.test(l))
  const hasImage = bodyLines.some((l) => RE_IMAGE.test(l))

  if (!hasNumbered) {
    // 散文体:主题文章/活动通告整段一条目;其余含图的按图切块,纯文字也整段一条目
    if (group === 'theme' || group === 'activity') return [buildProseEntry(bodyLines, sectionName, meta)]
    if (hasImage) {
      const entries = buildImageEntries(bodyLines, meta)
      if (entries.length) return entries
    }
    return [buildProseEntry(bodyLines, sectionName, meta)]
  }

  const entries = []
  let cur = null // { numText, bodyLines }
  let pendingImage = null // 首个编号前的孤立图片行,并入下一个条目

  const flush = () => {
    if (!cur) return
    const ctx = { ...cur, meta }
    entries.push(group === 'quote' ? buildQuoteEntry(ctx) : buildEntry(ctx))
    cur = null
  }

  for (const line of bodyLines) {
    const m = line.match(RE_ENTRY)
    if (m) {
      flush()
      cur = { numText: m[2], bodyLines: [] }
      if (pendingImage) {
        cur.bodyLines.push(`![](${pendingImage})`)
        pendingImage = null
      }
      continue
    }
    if (cur) {
      cur.bodyLines.push(line)
    } else if (line.trim()) {
      const img = line.match(RE_IMAGE)
      if (img) pendingImage = stripUtm(img[1])
    }
  }
  flush()
  return entries
}

/** 解析一期 markdown 为结构化 issue 对象 */
export function parseIssue({ sourceId, file, text, dateInfo }) {
  const lines = text.split(/\r?\n/)
  const h1 = lines.find((l) => /^#\s+/.test(l)) || ''
  const h1Text = h1.replace(/^#\s+/, '').trim()
  const numMatch = h1Text.match(/第\s*(\d+)\s*期/)
  const number = numMatch ? parseInt(numMatch[1], 10) : null
  // 主题 = H1 中 期号之后冒号后的文字
  const themeMatch = h1Text.match(/[)）]\s*[:：]\s*(.+)$/) || h1Text.match(/期\s*[:：]\s*(.+)$/)
  const theme = numMatch && themeMatch ? themeMatch[1].trim() : null

  const issue = {
    source: sourceId,
    number,
    title: h1Text || `第 ${number} 期`,
    theme,
    date: dateInfo?.date || null,
    year: dateInfo?.year || null,
    file,
    original: null, // 由适配器补
    cover: null,
    sections: [],
  }

  // 切分 ## 栏目,`（完）` 为结束哨兵
  const sections = []
  let current = null
  let ended = false
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+?)\s*$/)
    if (h2) {
      if (current) sections.push(current)
      current = { rawName: h2[1].trim(), lines: [] }
      continue
    }
    if (/^\s*（完）\s*$/.test(line)) {
      ended = true
      break
    }
    if (current) current.lines.push(line)
  }
  if (current) sections.push(current)

  let seenFixed = false
  const meta = { sourceId, number, seq: 1 }
  for (const sec of sections) {
    const cls = classifySection(sec.rawName, seenFixed)
    if (cls.group === 'skip') continue
    if (cls.group === 'cover') {
      const img = sec.lines.map((l) => l.match(RE_IMAGE)).find(Boolean)
      if (img) issue.cover = stripUtm(img[1])
      continue
    }
    // 主题文章/活动通告出现在固定栏目之前,不算"已见固定栏目"
    if (cls.group !== 'theme' && cls.group !== 'activity') seenFixed = true
    const entries = splitEntries(sec.lines, cls.group, meta, cls.name || sec.rawName.replace(/^\[.+?\]\s*/, ''))
    if (entries.length === 0) continue
    issue.sections.push({ name: cls.name || sec.rawName, group: cls.group, entries })
  }
  issue.entryCount = issue.sections.reduce((n, s) => n + s.entries.length, 0)
  issue.parsed = ended // （完）哨兵命中,视为完整解析
  return issue
}

/** 解析仓库 README 的 年→月→期号 索引,返回 Map<number, {date, year}> */
export function parseReadmeIndex(readmeText) {
  const map = new Map()
  let year = null
  let month = null
  for (const raw of readmeText.split(/\r?\n/)) {
    const line = raw.trim()
    const y = line.match(/^#{1,6}\s*(\d{4})\s*年?\s*$/)
    if (y) {
      year = parseInt(y[1], 10)
      month = null
      continue
    }
    const m = line.match(/^#{1,6}\s*(\d{1,2})\s*月/)
    if (m) {
      month = parseInt(m[1], 10)
      continue
    }
    const issue = line.match(/第\s*(\d+)\s*期/)
    if (issue && year) {
      const num = parseInt(issue[1], 10)
      const date = month ? `${year}-${String(month).padStart(2, '0')}` : `${year}`
      map.set(num, { date, year })
    }
  }
  return map
}

export { FIXED_RE }
