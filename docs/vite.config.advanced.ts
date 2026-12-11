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
      collection: {
        dir: 'src/posts',
        pattern: '**/*.md',
        exclude: ['**/drafts/**'],
      },
      limit: 20,
      sort: 'date-desc',
      dateField: 'date',
      dateFallback: 'git',
      draftField: 'draft',
      imageField: 'image',
      renderContent: true,
      contentField: '',
      descriptionLength: 200,
      permalink: '/posts/{name}/',
      injectLink: false,
      cache: true,
      quiet: false,
    }),
  ],
})
