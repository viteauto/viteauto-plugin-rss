import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { XMLValidator } from 'fast-xml-parser'
import {
  asArray,
  buildFixture,
  cleanup,
  createFixture,
  parser,
  projectRoot,
  readFeed,
  textOf,
  withCapturedWarnings,
} from './helpers.mjs'

test('limit, sort and multiple formats each take effect', async () => {
  const directory = await createFixture({
    'src/posts/one.md': '---\ntitle: One\ndate: 2024-01-01\n---\nFirst.',
    'src/posts/two.md': '---\ntitle: Two\ndate: 2024-01-02\n---\nSecond.',
    'src/posts/three.md': '---\ntitle: Three\ndate: 2024-01-03\n---\nThird.',
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Multi',
      limit: 2,
      sort: 'date-asc',
      formats: ['rss', 'atom', 'json'],
    })
    const rssChannel = parser.parse(await readFeed(outDir)).rss.channel
    const rssItems = asArray(rssChannel.item).map((item) => textOf(item.title))
    assert.deepEqual(rssItems, ['One', 'Two'])

    const atom = parser.parse(await readFeed(outDir, 'feed.atom'))
    assert.equal(asArray(atom.feed.entry).length, 2)
    assert.match(textOf(atom.feed.updated), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/)

    const json = JSON.parse(await readFeed(outDir, 'feed.json'))
    assert.equal(json.items.length, 2)
    assert.equal(json.items[0].title, 'One')
    assert.match(json.items[0].date_published, /\+00:00$/)
  } finally {
    await cleanup(directory)
  }
})

test('custom field names, item metadata and sort are honoured', async () => {
  const directory = await createFixture({
    'src/posts/first.md': `---
title: First
publishedAt: 2024-02-02
isDraft: false
cover: /images/first.png
categories: [News, Tech]
author: Alice
slug: custom/first-post
guid: first-guid
---
First body.`,
    'src/posts/second.md': `---
title: Second
publishedAt: 2024-03-01
isDraft: false
---
Second body.`,
    'src/posts/draft.md': `---
title: Draft
publishedAt: 2024-04-01
isDraft: true
---
Draft body.`,
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Fields',
      dateField: 'publishedAt',
      draftField: 'isDraft',
      imageField: 'cover',
      sort: 'date-asc',
    })
    const items = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)
    assert.deepEqual(items.map((item) => textOf(item.title)), ['First', 'Second'])
    assert.equal(textOf(items[0].link), 'https://example.com/custom/first-post')
    assert.equal(textOf(items[0].guid), 'first-guid')
    assert.equal(textOf(items[0].author), 'Alice')
    assert.deepEqual(asArray(items[0].category).map(textOf), ['News', 'Tech'])
    assert.equal(items[0].enclosure['@_url'], 'https://example.com/images/first.png')
  } finally {
    await cleanup(directory)
  }
})

test('filename and outDir overrides are respected', async () => {
  const directory = await createFixture({
    'src/posts/post.md': '---\ntitle: Post\ndate: 2024-01-01\n---\nBody.',
  })
  try {
    await buildFixture(directory, {
      outDir: 'custom-feed',
      filename: 'articles.xml',
      formats: ['rss', 'json'],
      cache: false,
    })
    const rss = await readFile(join(directory, 'custom-feed', 'articles.xml'), 'utf8')
    const json = JSON.parse(await readFile(join(directory, 'custom-feed', 'articles.json'), 'utf8'))
    assert.match(rss, /<rss version="2.0"/)
    assert.equal(json.items.length, 1)
    await assert.rejects(
      readFile(join(directory, 'node_modules', '.cache', 'viteauto-plugin-rss', 'items.json')),
    )
  } finally {
    await cleanup(directory)
  }
})

test('custom items override file scanning', async () => {
  const directory = await createFixture({
    'src/posts/ignored.md': '---\ntitle: Ignored\ndate: 2024-01-01\n---\nShould not appear.',
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Custom',
      items: async () => [
        {
          title: 'From Framework',
          pubDate: '2024-06-01',
          link: 'https://other.example/post/1',
          description: 'Custom summary',
          content: '<p>Hello</p>',
        },
      ],
    })
    const items = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)
    assert.equal(items.length, 1)
    assert.equal(textOf(items[0].title), 'From Framework')
    assert.equal(textOf(items[0].link), 'https://other.example/post/1')
  } finally {
    await cleanup(directory)
  }
})

test('renderContent false keeps a truncated summary without a body', async () => {
  const directory = await createFixture({
    'src/posts/summary.md':
      '---\ntitle: Summary\ndate: 2024-01-01\n---\nalpha beta gamma delta epsilon',
  })
  try {
    const outDir = await buildFixture(directory, {
      renderContent: false,
      descriptionLength: 12,
    })
    const item = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)[0]
    assert.equal(textOf(item.description), 'alpha beta…')
    assert.equal(item['content:encoded'], undefined)
  } finally {
    await cleanup(directory)
  }
})

test('injectLink is off by default and adds a single alternate link when enabled', async () => {
  const directory = await createFixture({
    'src/posts/post.md': '---\ntitle: Post\ndate: 2024-01-01\n---\nBody.',
  })
  try {
    await buildFixture(directory, { siteUrl: 'https://example.com', title: 'Injected' })
    const htmlPath = join(directory, 'dist', 'index.html')
    assert.ok(!(await readFile(htmlPath, 'utf8')).includes('rel="alternate"'))

    await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Injected',
      injectLink: true,
    })
    const injected = await readFile(htmlPath, 'utf8')
    assert.match(injected, /<link rel="alternate" type="application\/rss\+xml" title="Injected" href="https:\/\/example\.com\/feed\.rss">/)
    assert.equal(injected.match(/rel="alternate"/g)?.length, 1)

    await writeFile(
      join(directory, 'index.html'),
      '<!doctype html><html><head><link rel="alternate" type="application/rss+xml" href="https://example.com/feed.rss"></head><body>fixture</body></html>',
    )
    await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Injected',
      injectLink: true,
    })
    const prelinked = await readFile(htmlPath, 'utf8')
    assert.equal(prelinked.match(/rel="alternate"/g)?.length, 1)
  } finally {
    await cleanup(directory)
  }
})

test('injectLink advertises every generated format with the right MIME type', async () => {
  const directory = await createFixture({
    'src/posts/post.md': '---\ntitle: Post\ndate: 2024-01-01\n---\nBody.',
    'public/legacy.html': '<!doctype html><html><head><title>Legacy</title></head><body>old</body></html>',
  })
  const options = {
    siteUrl: 'https://example.com',
    title: 'Multi',
    formats: ['rss', 'atom', 'json'],
    injectLink: true,
  }
  try {
    const outDir = await buildFixture(directory, options, { base: '/blog/' })
    const htmlPath = join(outDir, 'index.html')
    const injected = await readFile(htmlPath, 'utf8')
    assert.match(injected, /<link rel="alternate" type="application\/rss\+xml" title="Multi" href="https:\/\/example\.com\/blog\/feed\.rss">/)
    assert.match(injected, /<link rel="alternate" type="application\/atom\+xml" title="Multi \(Atom\)" href="https:\/\/example\.com\/blog\/feed\.atom">/)
    assert.match(injected, /<link rel="alternate" type="application\/feed\+json" title="Multi \(JSON Feed\)" href="https:\/\/example\.com\/blog\/feed\.json">/)
    assert.equal(injected.match(/rel="alternate"/g)?.length, 3)

    // HTML copied from public/ never passes through Vite's HTML transform,
    // so the closeBundle scan has to cover it.
    const legacy = await readFile(join(outDir, 'legacy.html'), 'utf8')
    assert.equal(legacy.match(/rel="alternate"/g)?.length, 3)

    await buildFixture(directory, options, { base: '/blog/' })
    assert.equal((await readFile(htmlPath, 'utf8')).match(/rel="alternate"/g)?.length, 3)
    assert.ok(!(await readFile(join(directory, 'index.html'), 'utf8')).includes('rel="alternate"'))

    await writeFile(
      join(directory, 'index.html'),
      '<!doctype html><html><head><link rel="alternate" type="application/rss+xml" title="Mine" href="https://example.com/blog/feed.rss"></head><body>fixture</body></html>',
    )
    await buildFixture(directory, options, { base: '/blog/' })
    const mixed = await readFile(htmlPath, 'utf8')
    assert.equal(mixed.match(/rel="alternate"/g)?.length, 3)
    assert.ok(mixed.includes('title="Mine"'))
    assert.ok(mixed.includes('type="application/atom+xml"'))
  } finally {
    await cleanup(directory)
  }
})

test('permalink templates and tag strings drive item links and categories', async () => {
  const directory = await createFixture({
    'src/posts/hello.md':
      '---\ntitle: Hello\ndate: 2024-03-05\ndescription: "<p>Hello <strong>world</strong></p>"\ntags: "Vite, 静态站点"\n---\nBody.',
    'src/posts/deep/nested.md': '---\ntitle: Nested\ndate: 2024-04-06\nslug: custom/nested\n---\nBody.',
    'src/posts/external.md': '---\ntitle: External\ndate: 2024-02-01\nlink: https://other.example/post\n---\nBody.',
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com/',
      formats: ['rss', 'json'],
      permalink: '/{slug}/',
    })
    const channel = parser.parse(await readFeed(outDir)).rss.channel
    const items = asArray(channel.item)
    const hello = items.find((item) => textOf(item.title) === 'Hello')
    const nested = items.find((item) => textOf(item.title) === 'Nested')
    const external = items.find((item) => textOf(item.title) === 'External')
    assert.equal(textOf(hello.link), 'https://example.com/posts/hello/')
    assert.equal(textOf(nested.link), 'https://example.com/custom/nested/')
    assert.equal(textOf(external.link), 'https://other.example/post')
    assert.deepEqual(asArray(hello.category).map(textOf), ['Vite', '静态站点'])
    // RSS keeps the HTML description as-is inside CDATA.
    assert.match(textOf(hello.description), /<strong>world<\/strong>/)

    const feed = JSON.parse(await readFeed(outDir, 'feed.json'))
    const helloEntry = feed.items.find((entry) => entry.title === 'Hello')
    // JSON Feed wants a plain-text summary; the HTML body stays in content_html.
    assert.equal(helloEntry.summary, 'Hello world')
    assert.match(helloEntry.content_html, /<p>Body\.<\/p>/)
    assert.deepEqual(helloEntry.tags, ['Vite', '静态站点'])

    await buildFixture(directory, {
      siteUrl: 'https://example.com',
      permalink: '/archive/{year}/{month}/{day}/{name}.html',
    })
    const archive = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)
    const archived = archive.find((item) => textOf(item.title) === 'Hello')
    assert.equal(textOf(archived.link), 'https://example.com/archive/2024/03/05/hello.html')
  } finally {
    await cleanup(directory)
  }
})

test('a failing git repository warns and falls through to mtime', async () => {
  const directory = await createFixture({
    'src/posts/no-date.md': '---\ntitle: No Date\n---\nBody.',
  })
  try {
    // The fixture lives inside this project's repository, so give it a git
    // boundary of its own: an empty repository makes `git log` fail exactly
    // like a project outside version control.
    execFileSync('git', ['init', '-q'], { cwd: directory, stdio: 'ignore' })
    const fixed = new Date('2020-05-06T07:08:09Z')
    await utimes(join(directory, 'src/posts/no-date.md'), fixed, fixed)
    const warnings = await withCapturedWarnings(() => buildFixture(directory, { dateFallback: 'git' }))
    const items = asArray(parser.parse(await readFeed(join(directory, 'dist'))).rss.channel.item)
    assert.equal(items.length, 1)
    assert.equal(textOf(items[0].pubDate), 'Wed, 06 May 2020 07:08:09 GMT')
    assert.ok(warnings.some((line) => line.includes('[viteauto-plugin-rss] git date lookup failed')))
  } finally {
    await cleanup(directory)
  }
})

test('RSS and Atom outputs are well-formed XML', async () => {
  const directory = await createFixture({
    'src/posts/post.md': `---\ntitle: 中文 & <标签>\ndate: 2024-01-01\ntags: [a, b]\n---\n正文包含 ]]> 与 **粗体**。`,
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'XML Valid',
      formats: ['rss', 'atom'],
    })
    const rss = await readFeed(outDir)
    const atom = await readFeed(outDir, 'feed.atom')
    assert.equal(XMLValidator.validate(rss), true)
    assert.equal(XMLValidator.validate(atom), true)
  } finally {
    await cleanup(directory)
  }
})

test('updatedField drives Atom updated and JSON date_modified', async () => {
  const directory = await createFixture({
    'src/posts/post.md': `---
title: Updated Post
date: 2024-01-01
modifiedAt: 2024-02-03
---
Body.`,
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Updated',
      formats: ['rss', 'atom', 'json'],
      updatedField: 'modifiedAt',
    })
    const rssItem = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)[0]
    assert.equal(textOf(rssItem.pubDate), 'Mon, 01 Jan 2024 00:00:00 GMT')

    const atom = parser.parse(await readFeed(outDir, 'feed.atom')).feed
    assert.equal(textOf(atom.entry.updated), '2024-02-03T00:00:00+00:00')
    assert.equal(textOf(atom.entry.published), '2024-01-01T00:00:00+00:00')
    assert.equal(textOf(atom.updated), '2024-02-03T00:00:00+00:00')

    const json = JSON.parse(await readFeed(outDir, 'feed.json'))
    assert.equal(json.items[0].date_published, '2024-01-01T00:00:00+00:00')
    assert.equal(json.items[0].date_modified, '2024-02-03T00:00:00+00:00')
  } finally {
    await cleanup(directory)
  }
})

test('enclosureField outputs podcast attachments in all formats', async () => {
  const directory = await createFixture({
    'src/posts/episode.md': `---
title: Episode 1
date: 2024-01-01
image: /cover.jpg
audio:
  url: /media/episode.mp3
  type: audio/mpeg
  length: 12345
  title: Episode 1 audio
---
Show notes.`,
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Podcast',
      formats: ['rss', 'atom', 'json'],
      enclosureField: 'audio',
    })
    const rssChannel = parser.parse(await readFeed(outDir)).rss.channel
    const rssItem = asArray(rssChannel.item)[0]
    assert.equal(rssItem.enclosure['@_url'], 'https://example.com/media/episode.mp3')
    assert.equal(rssItem.enclosure['@_type'], 'audio/mpeg')
    assert.equal(String(rssItem.enclosure['@_length']), '12345')
    assert.equal(rssChannel.image.url, 'https://example.com/cover.jpg')

    const atomEntry = parser.parse(await readFeed(outDir, 'feed.atom')).feed.entry
    const enclosureLink = asArray(atomEntry.link).find((link) => link['@_rel'] === 'enclosure')
    assert.equal(enclosureLink?.['@_href'], 'https://example.com/media/episode.mp3')
    assert.equal(enclosureLink?.['@_type'], 'audio/mpeg')
    assert.equal(String(enclosureLink?.['@_length']), '12345')

    const json = JSON.parse(await readFeed(outDir, 'feed.json'))
    assert.deepEqual(json.items[0].attachments, [
      {
        url: 'https://example.com/media/episode.mp3',
        mime_type: 'audio/mpeg',
        title: 'Episode 1 audio',
        size_in_bytes: 12345,
      },
    ])
    assert.equal(json.items[0].image, 'https://example.com/cover.jpg')
  } finally {
    await cleanup(directory)
  }
})

test('a corrupt cache warns and falls back to a fresh scan', async () => {
  const directory = await createFixture({
    'src/posts/post.md': '---\ntitle: Post\ndate: 2024-01-01\n---\nBody.',
  })
  try {
    const cacheDir = join(directory, 'node_modules', '.cache', 'viteauto-plugin-rss')
    await mkdir(cacheDir, { recursive: true })
    await writeFile(join(cacheDir, 'items.json'), '{ not valid json', 'utf8')
    const warnings = await withCapturedWarnings(() =>
      buildFixture(directory, { siteUrl: 'https://example.com', title: 'Cache' }),
    )
    const items = asArray(parser.parse(await readFeed(join(directory, 'dist'))).rss.channel.item)
    assert.equal(items.length, 1)
    assert.ok(warnings.some((line) => line.includes('could not read feed cache')))
  } finally {
    await cleanup(directory)
  }
})

test('quiet suppresses every plugin log line', async () => {
  const directory = await createFixture({
    'src/posts/no-date.md': '---\ntitle: No Date\n---\nBody.',
  })
  try {
    const messages = []
    const originalLog = console.log
    const originalWarn = console.warn
    console.log = (...args) => messages.push(args.map(String).join(' '))
    console.warn = (...args) => messages.push(args.map(String).join(' '))
    try {
      await buildFixture(directory, { quiet: true, dateFallback: 'none' })
    } finally {
      console.log = originalLog
      console.warn = originalWarn
    }
    assert.equal(messages.filter((line) => line.includes('[viteauto-plugin-rss]')).length, 0)
  } finally {
    await cleanup(directory)
  }
})

test('npm pack contains only the published files', async () => {
  const packDir = await mkdtemp(join(tmpdir(), 'viteauto-pack-'))
  try {
    // npm is a .cmd shim on Windows, which execFileSync cannot spawn directly.
    // npm_execpath points at npm-cli.js while running under an npm script.
    const npmCli = process.env.npm_execpath
    const useNode = Boolean(npmCli && npmCli.endsWith('.js'))
    const npmCommand = useNode ? process.execPath : npmCli || 'npm'
    const npmArgs = useNode ? [npmCli, 'pack'] : ['pack']
    const output = execFileSync(
      npmCommand,
      [...npmArgs, '--ignore-scripts', '--json', '--pack-destination', packDir],
      {
        cwd: projectRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    )
    // npm may emit notices before the JSON payload.
    const cleanOutput = output.replace(/\u001b\[[0-9;]*m/g, '')
    const jsonStart = cleanOutput.search(/\[\s*\{/)
    assert.ok(jsonStart >= 0, 'npm pack did not emit JSON')
    const result = JSON.parse(cleanOutput.slice(jsonStart))[0]
    const files = result.files.map((entry) => entry.path)
    assert.ok(files.includes('README.md'))
    assert.ok(files.some((path) => path.startsWith('dist/')))
    assert.ok(files.some((path) => path.startsWith('docs/')))
    assert.ok(
      !files.some(
        (path) =>
          path.startsWith('src/') ||
          path.startsWith('tests/') ||
          path.includes('node_modules'),
      ),
      `unexpected packed files: ${files.join(', ')}`,
    )

    const unpacked = join(packDir, 'unpacked')
    await mkdir(unpacked)
    execFileSync('tar', ['-xzf', result.filename, '-C', 'unpacked'], { cwd: packDir })
    const topLevel = (await readdir(join(unpacked, 'package'))).sort()
    assert.deepEqual(topLevel, [
      'CHANGELOG.md',
      'LICENSE',
      'README.md',
      'dist',
      'docs',
      'package.json',
    ])
  } finally {
    await rm(packDir, { recursive: true, force: true })
  }
})
