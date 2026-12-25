// 数据层:按相对路径 fetch data/ 下的 JSON,进程内缓存。
// 所有路径均为相对路径(基于 base:'./'),兼容 GitHub Pages 子路径部署。

import type { Issue, SearchManifest, SourceIndex, Stats } from './types'

const cache = new Map<string, Promise<unknown>>()

function getJSON<T>(path: string): Promise<T> {
  let p = cache.get(path)
  if (!p) {
    p = fetch(path).then((res) => {
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
      return res.json() as Promise<T>
    })
    cache.set(path, p)
  }
  return p as Promise<T>
}

export function loadStats(): Promise<Stats> {
  return getJSON<Stats>('stats.json')
}

export function loadManifest(): Promise<SearchManifest> {
  return getJSON<SearchManifest>('search/index.json')
}

export function loadSourceIndex(id: string): Promise<SourceIndex> {
  return getJSON<SourceIndex>(`${id}/index.json`)
}

export function loadIssue(id: string, n: number | string): Promise<Issue> {
  return getJSON<Issue>(`${id}/issues/${n}.json`)
}
