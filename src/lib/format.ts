// 文本高亮切分:把文本按命中词切分为 [片段, 是否命中] 序列,供 <mark> 渲染。

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function splitHighlight(text: string | null, terms?: string[]): { s: string; hit: boolean }[] {
  if (!text) return []
  const valid = [...new Set((terms || []).map((t) => t.trim()).filter((t) => t.length > 0))]
  if (!valid.length) return [{ s: text, hit: false }]
  try {
    const re = new RegExp(`(${valid.map(escapeRegex).join('|')})`, 'gi')
    return text
      .split(re)
      .filter((p) => p !== '')
      .map((part) => ({ s: part, hit: valid.some((t) => part.toLowerCase() === t.toLowerCase()) }))
  } catch {
    return [{ s: text, hit: false }]
  }
}
