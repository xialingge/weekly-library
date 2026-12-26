// LLM 标注保全:重建 issue 文件前调用,把旧文件里同 id 条目的标注迁移到新条目。
// 否则 build-data --full 从上游重新解析时,已写入 data/ 的 tags/toolType/quoteCat 会被冲掉。
import fs from 'node:fs/promises'

export async function preserveAnnotations(filePath, newIssue) {
  let old
  try {
    old = JSON.parse(await fs.readFile(filePath, 'utf8'))
  } catch {
    return // 首次生成,无旧文件
  }
  const byId = new Map()
  for (const sec of old.sections || []) for (const e of sec.entries || []) byId.set(e.id, e)
  for (const sec of newIssue.sections || []) {
    for (const e of sec.entries || []) {
      const prev = byId.get(e.id)
      if (!prev) continue
      if (!Array.isArray(e.tags) && Array.isArray(prev.tags)) {
        e.tags = prev.tags
        e.toolType = prev.toolType
        e.quoteCat = prev.quoteCat
      }
    }
  }
}
