# 周刊汇

对订阅的周刊(如[阮一峰科技爱好者周刊](https://github.com/ruanyf/weekly))做**信息提取与整合**,提供全文检索、多维筛选和分类浏览。纯静态实现,数据与站点全部托管在一个 GitHub 仓库,由 GitHub Actions 自动更新,**无服务器、免费、任何设备浏览器即开即用**。

## 功能

- **全文检索**:17,000+ 条目客户端搜索,支持空格分隔多关键字,`/` 快捷键直达
- **多维筛选**:来源 × 栏目(工具/文章/言论…)× 年份 × 外链域名 × 主题标签
- **LLM 标注**:按 `tags.json` 体系为每条条目标注主题标签、工具类型、金句归属(可选,需配 API key)
- **分类浏览**:按期浏览、工具库、金句集、统计图表
- **自动更新**:GitHub Actions 每周五定时抓取上游新期,增量解析并提交,自动重新发布
- **易于扩展**:`sources.json` 声明式添加新源(GitHub 仓库型周刊 / RSS)

## 部署到你的 GitHub(3 步)

1. **创建仓库并推送**:在 GitHub 新建一个仓库(如 `zhoukan`),把本目录推送上去:

   ```bash
   git init -b main
   git add -A
   git commit -m "init: 周刊汇"
   git remote add origin https://github.com/<你的用户名>/zhoukan.git
   git push -u origin main
   ```

2. **开启 GitHub Pages**:仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**(只需设置一次)。

3. **跑一次数据流水线**(本仓库已带全量数据可跳过):Actions 页选「更新数据并发布」→ Run workflow。

完成后访问 `https://<你的用户名>.github.io/zhoukan/` 即可。此后每周五自动更新,也可随时在 Actions 页手动触发。

> `sources.json` 中不要订阅你不希望持续抓取的源;数据文件在 `data/` 下,含 git 历史,可随时回溯。

## 本地使用(离线兜底)

```bash
npm install
npm run dev          # 开发模式 http://localhost:5173
npm run build        # 构建到 dist/
npm run preview      # 以 GitHub Pages 同款子路径预览 http://localhost:4173/zhoukan/
```

克隆仓库后 `data/` 已包含全部结构化数据,前端离线可用;如需更新数据再跑 `npm run build:data && npm run build:index`(需网络)。

## 如何添加新的订阅源

编辑 `sources.json`,在 `sources` 数组加一个条目。两种类型:

**A. GitHub 仓库型周刊**(周刊以 markdown 存于某仓库):

```jsonc
{
  "id": "some-weekly",                       // 唯一 id,也是 data/ 目录名
  "name": "某人的周刊",                        // 展示名
  "type": "github-md",
  "repo": "owner/repo",                      // 上游仓库
  "ref": "master",
  "dir": "docs",                             // 文件所在目录
  "include": "^issue-\\d+\\.md$",            // 文件名过滤(正则)
  "parser": "generic",                       // 解析器:generic(通用)或 ruanyf(阮一峰专属)
  "originalBase": "https://github.com/owner/repo/blob/master"  // 原文链接前缀(拼接文件路径)
}
```

`generic` 解析器支持常见形态:`## 栏目标题` + `- [标题](链接)` 列表项(也兼容 `1、`/`1.` 编号),列表项后的段落作说明文字。上游格式特殊时,可在 `scripts/sources/` 仿照 `ruanyf-weekly.mjs` 写专属解析器并在 `github-md.mjs` 的 `PARSERS` 注册。

**B. site 型**(Hexo/Hugo 等静态博客上的周刊,实测于 Hexo + Stellar 主题):

```jsonc
{
  "id": "some-blog-weekly",
  "name": "某人的周刊",
  "type": "site",
  "origin": "https://example.com",       // 站点根地址
  "searchJson": "/search.json",          // Hexo 本地搜索清单(全量文章,含正文与锚点)
  "include": "^/weekly/\\d+/?$",         // 周刊文章的路径过滤(正则)
  "homepage": "https://example.com/archives/"
}
```

适配器用 search.json 做全量清单(比 RSS 完整,RSS 通常只有最近 20 篇),用文内标题锚点把正文切成条目,日期从每篇文章页的 `article:published_time` meta 提取。非 Hexo 博客若无 search.json,需仿照 `scripts/sources/site.mjs` 扩展数据源。

**C. RSS/Atom 型**(通用兜底):

```jsonc
{
  "id": "some-blog",
  "name": "某人的博客",
  "type": "rss",
  "url": "https://example.com/feed.xml"
}
```

改完配置后运行 `npm run build:data && npm run build:index && npm run build`,提交推送即可(线上由 Actions 自动做同样的事)。

## LLM 标注(可选,推荐)

上游 markdown 没有主题标签,本工具用 LLM 按 `tags.json` 定义的体系为每条条目标注:主题标签(0-4 个)、工具类型(仅工具)、金句归属(仅言论,人物/作品/网络言论)。

**标签体系**在 `tags.json` 里,增删改分类无需动代码;改完体系后跑 `node scripts/enrich-llm.mjs --fresh` 全量重标。

**本地标注**:

```bash
cp llm.example.json llm.json   # 填入 baseUrl / apiKey / model(任何 OpenAI 兼容接口:智谱、DeepSeek、OpenAI…)
npm run tag                    # 即 node scripts/enrich-llm.mjs,断点续跑,可随时中断重跑
```

**CI 自动标注**:仓库 Settings → Secrets and variables → Actions 添加三个 secrets:`LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`。之后每周的定时更新会自动标注新期条目;未配置时流水线照常运行,只是没有标签。

**成本**:批量合并标注(每批约 40 条),全量 1.7 万条约 400+ 次请求、百万 token 级输入;用各家免费/低价 flash 档模型,一次性成本通常在几元以内,之后每周只标新增的几十条。

**标注质量自检**:跑完 `npm run build:index` 后看统计页「主题标签分布」,或抽查几个高频标签的条目;不满意就调整 `tags.json` 的描述措辞再 `--fresh` 重标。

## 项目结构

```
sources.json            订阅源配置(扩展入口)
tags.json               标签体系(主题标签/工具类型/金句归属)
llm.example.json        LLM 标注配置模板(复制为 llm.json,已 gitignore)
scripts/
  build-data.mjs        管道入口:逐源抓取解析(增量,只抓新期)
  enrich-llm.mjs        LLM 标注:按 tags.json 体系打标签(断点续跑)
  build-search-index.mjs  生成按年分块的检索索引 + stats.json
  preview.mjs           本地预览服务器(模拟 Pages 子路径)
  sources/
    github-md.mjs       GitHub 仓库型适配器(含 git 首提日期提取)
    ruanyf-weekly.mjs   阮一峰周刊专属解析器
    generic-md.mjs      通用 markdown 周刊解析器
    site.mjs            静态博客型适配器(search.json 清单 + 锚点切分)
    rss.mjs             RSS/Atom 适配器
src/                    Vue 3 前端(搜索/浏览/工具库/金句/统计)
data/                   生成的结构化数据(提交回仓库,clone 即得全量)
.github/workflows/      update-data.yml(每周更新+标注+发布) / deploy-site.yml(改代码时发布)
```

## 设计说明

- **不转存正文**:条目只保留标题、一句话简介、外链与元数据,均链回原文,尊重原作者
- **增量更新**:比对已收录文件列表,只抓新期;日期取自上游 git 首次提交时间(精确到日)
- **检索纯前端**:索引按年分块(共约 9MB),首次搜索时并行加载并常驻内存,之后毫秒级响应
- **无后端**:构建期完成全部计算,GitHub Pages 纯静态托管;亦可 Cloudflare Pages 等任意静态托管
- **版权**:数据仅作个人检索索引;如需公开部署,请确认所订阅源允许此类聚合(阮一峰周刊对第三方导航站持宽容态度,其他源请自行确认)

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run build:data` | 抓取解析上游(增量) |
| `npm run build:data -- --full` | 全量重建 |
| `npm run build:data -- --limit 5 --out data-test` | 小样测试 |
| `npm run tag` | LLM 标注(增量,断点续跑) |
| `npm run tag -- --fresh` | 按当前 tags.json 体系全量重标 |
| `npm run build:index` | 重建检索索引与统计 |
| `npm run dev` | 前端开发服务 |
| `npm run build` | 构建静态站点到 dist/ |
| `npm run preview` | 本地预览(模拟 Pages 子路径) |
