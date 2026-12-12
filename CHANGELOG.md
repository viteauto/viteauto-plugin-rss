# CHANGELOG

## 1.6.5

- 把 `*.zip` 加入 `.gitignore`，移除误提交的 `viteauto-plugin-rss-1.6.3.zip`：此前源码归档会嵌套旧发布包，清理后 `git archive` 只含源码与配置。
- 与 1.6.4 相比插件运行时代码和测试均一致，CI 仍在 `push(main)` / `pull_request` 上以 Node 20.x / 22.x 验证。

## 1.6.4

- 修复 CI 中 dev server 测试可能永久等待文件监听事件的问题：改为有限轮询，并给所有 dev 请求与测试加超时；Node 20.x / 22.x 两个矩阵均已跑通。
- 与 1.6.3 相比仅测试代码变更，插件运行时代码与产物一致。

## 1.6.3

- 新增 `.github/workflows/ci.yml`：`push(main)` 与 `pull_request` 触发，Node 20.x / 22.x 矩阵，执行 `npm ci` → `npm run build` → `npm test`。
- `actions/checkout` 使用 `fetch-depth: 0` 拉取完整历史，避免浅克隆让默认 `git` 日期回退静默退化；不配置依赖缓存，保持全新检出。
- 增加打包冒烟：解包 `npm pack` 产物并 `require()` `exports['.'].require`，确认 dist 与入口可用。仅 CI 配置变更，代码与 1.6.2 一致。

## 1.6.2

- 日期取值改为链式降级：`dateField` → `git log -1 --format=%ci` → 文件 `mtime`，全部失败则跳过该条目并警告，仍然不伪造当天日期。
- `dateFallback` 默认值由 `mtime` 改为 `git`。显式写 `dateFallback: 'mtime'` 时顺序为 `mtime` → `git`；`none` 完全禁用回退。
- 日期不再写入缓存（缓存版本升到 2，旧缓存自动忽略并重扫），每次构建重新解析，改提交日期无需改内容即可生效。
- 测试增至 26 项：新增 `cache: false` 下读取提交日期、以及缓存命中时日期不冻结两条用例。

## 1.6.1

- 作者/贡献者署名统一为「科技酱」并链接 <https://github.com/techjiang/>，补充 `CONTRIBUTORS.md`。
- 仅文档与包元数据变更，代码与 1.6.0 完全一致。

## 1.6.0

- 新增 `permalink` 链接模板：占位符 `{slug}` / `{name}` / `{dir}` / `{year}` / `{month}` / `{day}`，支持绝对 URL 与尾部斜杠；frontmatter `link` 仍最优先，`slug` 替换模板中的 `{slug}` 且不再自动补 `.html`。
- `categories` / `tags` 支持逗号（`,，、`）分隔的字符串，并识别 `tag` / `category` 单数字段；非字符串值静默忽略。
- JSON Feed `summary` 按规范输出纯文本（剥离 HTML 与实体），HTML 正文仍完整保留在 `content_html`；RSS / Atom `description` 不变。
- 测试增至 24 项，覆盖模板占位符、`link`/`slug` 优先级与标签字符串解析。

## 1.5.0

- `injectLink` 在 `vite dev` 中同样生效：新增 `transformIndexHtml`，按当前 `base` 为每个已生成格式注入 alternate 链接，开发期不写盘。
- 构建期先由 HTML 转换注入，再由 `closeBundle` 扫描兜底，覆盖 `public/` 直接拷贝、不经 Vite 处理的 HTML；两处共用按 URL 去重逻辑，不会重复写入。
- 新增 dev HTML 注入测试与 `public/` 页面兜底注入断言。

## 1.4.0

- `injectLink` 现在为 `formats` 中的每个格式各注入一条 `<link rel="alternate">`，MIME 分别是 `application/rss+xml`、`application/atom+xml`、`application/feed+json`；Atom / JSON 的 `title` 追加 ` (Atom)` / ` (JSON Feed)` 以示区分。
- 去重改为按 URL 逐条判断：已存在指向同一 Feed 的 alternate 链接会保留，只补缺失的格式，重复构建不再累积标签。
- 补充多格式 + `base` 场景的 Link 注入测试。

## 1.3.0

- 新增 `enclosureField`（默认 `enclosure`），支持播客/媒体附件：frontmatter 可写 URL 字符串或 `{ url, type, length, title }`。
- RSS 输出 `<enclosure>`，Atom 输出 `rel="enclosure"` 链接并带 `length`，JSON Feed 输出 `attachments`（`url` / `mime_type` / `title` / `size_in_bytes`）。
- 未声明 `type` 时按扩展名推断 MIME；没有附件时沿用 `imageField` 的图片作为附件。
- 缓存校验扩展到附件字段，文档新增播客 frontmatter 示例。

## 1.2.0

- 新增 `updatedField`（默认 `updated`）：Atom entry `updated` 与 JSON Feed `date_modified` 使用修改日期，`published` / `date_published` 仍使用发布日期。
- Atom feed 级 `updated` 取所有条目 `updated ?? date` 的最大值；RSS `pubDate` 与 `lastBuildDate` 逻辑保持不变。
- 缓存兼容 `updated` 字段，并补 Atom/JSON 测试。

## 1.1.0

- 新增 `vite dev` 预览：按 `base` 提供 `feed.rss` / `feed.atom` / `feed.json`，Content-Type 正确，不写文件。
- Markdown 变更通过 Vite watcher 使开发期条目缓存失效，下一次请求重新生成。
- 避免 `filename` 为 `feed.atom` / `feed.json` 时 Atom/JSON 文件与 RSS 文件重名。
- 新增真实 dev server 测试，测试总数达到 19 项。

## 1.0.1

- 修复 Markdown 条目的 `slug` 被默认文件路径覆盖的问题，现在 `slug` 优先于自动路径。
- 增量缓存增加条目结构校验：缓存损坏或字段不完整时只警告并重新扫描，不影响构建。
- 扩充测试到 18 项：RSS/Atom XML 合法性、`dateField`/`draftField`/`imageField` 自定义、`filename`/`outDir` 覆盖、`quiet` 静默、缓存损坏回退、`injectLink` 去重。

## 1.0.0

- 初始版本：构建期从 Markdown frontmatter 生成 RSS 2.0 / Atom / JSON Feed。
- `buildStart` 扫描 Markdown 或由 `items` 自定义取数；`closeBundle` 只新增 feed 文件。
- 日期按 `dateField` → `git` / `mtime` / `none` 回退，失败跳过并警告，不伪造当天日期；RSS 用 RFC 822，Atom 用 ISO 8601 带偏移，`lastBuildDate` 取最大条目日期。
- 手工 XML 转义与 CDATA 输出，安全处理内嵌 `]]>`；URL 按段拼接并编码。
- 基于源文件路径、内容 hash 与配置 hash 的增量缓存。
- 可选 `injectLink` 注入 HTML alternate 链接，默认关闭。
- TypeScript + tsup 同时输出 ESM / CJS 与类型声明；依赖动态导入，所有失败路径只警告不抛错。
