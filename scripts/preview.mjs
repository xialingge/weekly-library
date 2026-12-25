#!/usr/bin/env node
// 零依赖本地预览服务器:以 GitHub Pages 的子路径形态伺服 dist/。
// 用法: node scripts/preview.mjs [端口] (默认 4173)
// 访问: http://localhost:4173/zhoukan/
// 任何设备 clone 仓库后 `npm run build && npm run preview` 即可离线使用。

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const PORT = parseInt(process.argv[2] || '4173', 10)
const ROOT = path.resolve('dist')
const BASE = '/zhoukan' // 模拟 GitHub Pages 的 /<repo>/ 子路径

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error('dist/ 不存在,请先运行 npm run build')
  process.exit(1)
}

http
  .createServer((req, res) => {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0])
    if (urlPath === '/' || urlPath === BASE) {
      res.writeHead(302, { Location: `${BASE}/` })
      return res.end()
    }
    if (!urlPath.startsWith(BASE + '/')) {
      res.writeHead(302, { Location: `${BASE}/` })
      return res.end()
    }
    let rel = urlPath.slice(BASE.length + 1)
    let file = path.normalize(path.join(ROOT, rel))
    if (!file.startsWith(ROOT)) {
      res.writeHead(403)
      return res.end()
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
    if (!fs.existsSync(file)) {
      // SPA 兜底:未知路径回 index.html(hash 路由实际用不到,防御性保留)
      file = path.join(ROOT, 'index.html')
    }
    const ext = path.extname(file).toLowerCase()
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    fs.createReadStream(file).pipe(res)
  })
  .listen(PORT, () => {
    console.log(`预览服务已启动: http://localhost:${PORT}${BASE}/`)
  })
