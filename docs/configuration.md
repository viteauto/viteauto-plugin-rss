# 完整配置

```ts
import { defineConfig } from 'vite'
import { rss } from 'viteauto-plugin-rss'

export default defineConfig({
  base: '/blog/',
  plugins: [
    rss({
      siteUrl: 'https://example.com',
      title: '我的博客',
      description: '技术笔记与随笔',
      language: 'zh-CN',
      managingEditor: 'me@example.com (Me)',
      formats: ['rss', 'atom', 'json'],
      filename: 'feed.rss',
      limit: 20,
      sort: 'date-desc',
      dateField: 'date',
      dateFallback: 'git',
      draftField: 'draft',
      imageField: 'image',
      renderContent: true,
      contentField: '',
      descriptionLength: 200,
      injectLink: false,
      cache: true,
      quiet: false,
    }),
  ],
})
```

可直接使用的示例文件：[零配置](vite.config.ts)、[进阶配置](vite.config.advanced.ts)。

## 开发预览（vite dev）

插件在开发服务器中也会提供已配置的 feed，不写任何文件。以 `base: '/blog/'`、默认文件名 `feed.rss` 为例：

```text
http://localhost:5173/blog/feed.rss    application/rss+xml
http://localhost:5173/blog/feed.atom   application/atom+xml
http://localhost:5173/blog/feed.json   application/feed+json
```

仅生成 `formats` 中列出的格式；Markdown 文件变化会自动使内存中的条目缓存失效，下一次请求重新扫描。构建期写文件行为保持不变。

## 选项表

| 选项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `siteUrl` | `string` | `http://localhost/` | 站点地址，可带路径；与 Vite `base` 拼接时自动处理斜杠 |
| `title` | `string` | `Untitled Feed` | Feed 标题 |
| `description` | `string` | `''` | Feed 描述 |
| `language` | `string` | 无 | 语言标签，如 `zh-CN` |
| `managingEditor` | `string` | 无 | RSS `managingEditor` / Atom 作者 / JSON Feed 作者 |
| `collection` | `{ dir, pattern, exclude }` | `{ dir: 'src/posts', pattern: '**/*.md', exclude: [] }` | Markdown 扫描范围；`pattern`/`exclude` 支持字符串或数组 |
| `items` | `FeedItem[] \| (ctx) => FeedItem[] \| Promise<FeedItem[]>` | 无 | 完全自定义取数，提供时跳过文件扫描；适合框架适配 |
| `formats` | `('rss' \| 'atom' \| 'json')[]` | `['rss']` | 要生成的格式 |
| `outDir` | `string` | Vite `build.outDir`（通常 `dist`） | 输出目录，相对 Vite root |
| `filename` | `string` | `feed.rss` | RSS 文件名；Atom/JSON 自动改为 `feed.atom` / `feed.json` |
| `limit` | `number` | `0` | 最大条目数，`0` 表示不限 |
| `sort` | `'date-desc' \| 'date-asc' \| (a,b)=>number` | `date-desc` | 排序方式；自定义比较器接收已解析条目 |
| `dateField` | `string` | `date` | frontmatter 中的发布日期字段 |
| `updatedField` | `string` | `updated` | frontmatter 中的修改日期字段；用于 Atom `updated` 与 JSON `date_modified` |
| `dateFallback` | `'git' \| 'mtime' \| 'none'` | `git` | 日期缺失/非法时的降级链；`git` 先提交日期再 mtime，`mtime` 先 mtime 再提交日期，`none` 跳过 |
| `draftField` | `string` | `draft` | 标记为草稿的字段名 |
| `imageField` | `string` | `image` | 图片 URL 字段名 |
| `enclosureField` | `string` | `enclosure` | 播客/媒体附件字段名；支持 URL 字符串或 `{ url, type, length, title }` |
| `renderContent` | `boolean` | `true` | 为 `false` 时只输出摘要，不输出正文 |
| `contentField` | `string` | `''` | frontmatter 中预渲染 HTML 字段名；为空时使用 Markdown 正文 |
| `descriptionLength` | `number` | `160` | 摘要长度，按词边界截断并剥离 HTML 标签 |
| `permalink` | `string` | 无（用文件路径推导） | 条目链接模板，占位符 `{slug}` / `{name}` / `{dir}` / `{year}` / `{month}` / `{day}` |
| `injectLink` | `boolean` | `false` | 向构建出的 HTML `<head>` 注入每个已生成格式的 `<link rel="alternate">` |
| `cache` | `boolean` | `true` | 增量缓存开关；缓存写在 `node_modules/.cache/viteauto-plugin-rss/` |
| `quiet` | `boolean` | `false` | 屏蔽插件日志 |

## 条目字段

文件扫描时，frontmatter 的任意字段都会保留并参与解析；常用字段：

| 字段 | 说明 |
| --- | --- |
| `title` | 标题；缺省时从文件名推导 |
| `date` / `pubDate` | 发布日期，支持 `Date`、`YYYY-MM-DD`、ISO 日期时间、Unix 秒/毫秒 |
| `updated` | 修改日期；Atom entry 使用它作为 `updated`，JSON Feed 输出 `date_modified` |
| `description` | 显式摘要；缺省时从正文生成 |
| `slug` / `link` / `guid` | 自定义链接；`link` 为绝对 URL 时原样保留 |
| `draft` / `published` | `draft: true` 或 `published: false` 的条目被跳过 |
| `categories` / `tags` / `tag` / `category` | 分类标签，支持数组或逗号（`,，、`）分隔的字符串，合并去重 |
| `author` | 条目作者，缺省使用 `managingEditor` |
| `image` | 图片 URL，输出为 JSON Feed `image`；没有 enclosure 时也作为媒体 enclosure |
| `enclosure` | 播客/媒体附件，输出 RSS `<enclosure>`、Atom `rel="enclosure"`、JSON Feed `attachments` |
| `contentField` 指定的字段 | 预渲染 HTML 正文 |

`items` 自定义取数时字段含义相同，但 `content` 既可以是 Markdown 也可以是 HTML（含常见块级标签时按 HTML 处理）。

播客附件示例：

```yaml
---
title: 第 1 期
date: 2024-01-01
enclosure:
  url: /audio/episode-1.mp3
  type: audio/mpeg
  length: 12345678
---
```

## 日期与幂等

- `pubDate` 采用链式降级：`dateField` → `git log -1 --format=%ci` → `mtime` → 跳过并警告。**绝不输出伪造的当天日期**。
- 默认 `dateFallback: 'git'`；git 查询为空或失败会继续尝试 `mtime`，只有两者都不行才跳过条目。显式 `dateFallback: 'mtime'` 只是把 mtime 提到链首，git 仍作为兜底。
- `git` 回退执行 `git log -1 --format=%ci -- <file>`；非 git 仓库、浅克隆或命令失败只警告，不会让构建失败；`none` 不做任何回退。
- RSS 使用 RFC 822（`toUTCString()`），Atom / JSON Feed 使用 ISO 8601 `+00:00`，不混用。
- `lastBuildDate` / Atom `updated` 取所有条目中最大的日期；空 Feed 固定为 epoch，两次构建产物一致。

## XML 与 URL

- 文本转义覆盖 `& < > " '` 五个字符；正文置于 CDATA，内嵌的 `]]>` 会被拆成两个相邻 CDATA 段，解析后内容不变。
- 不引入 XML 库；XML / URL / 日期 / 摘要工具均为 `src/utils/` 下的纯函数。
- `siteUrl`、`base` 与文章路径按段拼接并编码，避免 `//` 与丢失路径段。
- 链接默认规则：`src/posts/hello.md` + `base=/blog/` → `https://example.com/blog/posts/hello.html`。
- `permalink` 可改写该规则，例如 `/{slug}/` → `https://example.com/blog/posts/hello/`；`/archive/{year}/{month}/{day}/{name}.html` 用发布日期填充年/月/日。frontmatter `link` 始终最优先，frontmatter `slug` 会替换模板里的 `{slug}`（不再自动追加 `.html`）。
- JSON Feed 的 `summary` 是纯文本（按规范剥离标签），HTML 正文仍完整出现在 `content_html`；RSS/Atom 的 `description` 保持原样。

## 缓存

缓存键为「源文件相对路径 + 内容 hash + 生效配置 hash（含 Vite `base`）」。未变化条目复用已解析的正文、摘要与链接等字段，但**日期不写入缓存**：每次构建都会重新执行 `dateField` → `git` → `mtime` 解析，因此补提交、改 mtime 或变基后 `pubDate` 会随之更新，不会被旧缓存冻结。缓存文件不写入 `outDir`，因此不会被 Vite 的 `emptyOutDir` 清除，也不会进入产物；缓存损坏或不可写时只警告，不影响构建。

## Link 注入

`injectLink: true` 会向 `outDir` 中所有 `.html` 文件的 `<head>` 追加 `<link rel="alternate">`，每个已生成的格式一条，MIME 与格式一一对应：

```html
<link rel="alternate" type="application/rss+xml" title="..." href=".../feed.rss">
<link rel="alternate" type="application/atom+xml" title="... (Atom)" href=".../feed.atom">
<link rel="alternate" type="application/feed+json" title="... (JSON Feed)" href=".../feed.json">
```

- `formats` 只包含 `rss` 时只注入 RSS 一条；Atom / JSON 的 `title` 追加 ` (Atom)` / ` (JSON Feed)` 以便区分。
- 已存在指向同一 URL 的 `rel="alternate"` 链接会被保留且不再重复写入；同一份 HTML 重复构建不会累积标签。
- `vite dev` 下同样生效：HTML 通过 Vite 的 `transformIndexHtml` 注入，实时对应配置的 `base`，不会写盘；构建期再由 `outDir` 兜底扫描补齐未被 Vite 处理的 `.html`（如 `public/` 直接拷贝的页面）。
- 默认关闭，避免与 SEO 插件同时写 `<head>`；开启后会修改 `outDir` 里的 HTML（这是该选项的预期行为），未开启时插件只新增 feed 文件。
