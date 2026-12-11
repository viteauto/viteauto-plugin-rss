# viteauto-plugin-rss

构建期从 Markdown 生成 RSS 2.0 / Atom / JSON Feed 的独立 Vite 插件，开发期也可直接预览 feed。完全自包含，不依赖任何 `@viteauto/*` 包；默认只新增 `dist/feed.rss`，不改动其他产物。

[![npm](https://img.shields.io/npm/v/viteauto-plugin-rss.svg)](https://www.npmjs.com/package/viteauto-plugin-rss)
[![license](https://img.shields.io/npm/l/viteauto-plugin-rss.svg)](https://github.com/viteauto/viteauto-plugin-rss/blob/main/LICENSE)
[![node](https://img.shields.io/node/v/viteauto-plugin-rss.svg)](https://www.npmjs.com/package/viteauto-plugin-rss)
[![vite](https://img.shields.io/badge/vite-%3E%3D5-646cff.svg)](https://vite.dev/)

## 零配置用法

```bash
npm i -D viteauto-plugin-rss
```

把 Markdown 放到 `src/posts/`（frontmatter 支持 `title`、`date` 等），然后在 `vite.config.ts` 中：

```ts
import { defineConfig } from 'vite'
import { rss } from 'viteauto-plugin-rss'

export default defineConfig({
  plugins: [rss()],
})
```

`npm run build` 后即得到 `dist/feed.rss`。零配置默认使用 `http://localhost/` 与标题 `Untitled Feed`；真实项目建议至少传入 `siteUrl` 与 `title`：

```ts
rss({ siteUrl: 'https://example.com/', title: '我的博客' })
```

完整配置表、日期回退、缓存与 link 注入说明见 [docs/configuration.md](https://github.com/viteauto/viteauto-plugin-rss/blob/main/docs/configuration.md)。

## 常用配置

```ts
rss({
  siteUrl: 'https://example.com',
  title: '我的博客',
  description: '技术笔记与随笔',
  formats: ['rss', 'atom', 'json'], // 默认只生成 RSS
  permalink: '/posts/{name}/',      // 条目链接模板
  injectLink: true,                 // 向 HTML <head> 注入 alternate 链接（dev + build）
})
```

播客场景在 frontmatter 写 `enclosure`，即可输出 RSS `<enclosure>`、Atom `rel="enclosure"` 与 JSON Feed `attachments`，详见配置文档。

## 其他包名

以下两个包是同一实现的别名，安装任一即可，导入方式完全相同：

```bash
npm i -D viteauto-plugin-rss   # 主包（推荐）
npm i -D plugin-rss
npm i -D @viteauto/plugin-rss
```

## 相关链接

- npm：<https://www.npmjs.com/package/viteauto-plugin-rss>
- 仓库：<https://github.com/viteauto/viteauto-plugin-rss>
- 问题反馈：<https://github.com/viteauto/viteauto-plugin-rss/issues>
- 更新日志：<https://github.com/viteauto/viteauto-plugin-rss/blob/main/CHANGELOG.md>
- 作者主页：<https://github.com/techjiang/>

## 贡献者

- 科技酱（TechSauce）— <https://github.com/techjiang/>

欢迎提交 Issue 与 Pull Request。

## 许可

[MIT](https://github.com/viteauto/viteauto-plugin-rss/blob/main/LICENSE) © 科技酱
