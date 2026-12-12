import assert from 'node:assert/strict'
import { readFile, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import {
  asArray,
  buildFixture,
  cleanup,
  createFixture,
  git,
  parser,
  readFeed,
  textOf,
  withCapturedWarnings,
} from './helpers.mjs'

const RFC822 = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/

test('zero config generates a valid RSS feed with ordered items and RFC 822 dates', async () => {
  const directory = await createFixture({
    'src/posts/older.md': '---\ntitle: Older\ndate: 2024-01-01\n---\nOld body.',
    'src/posts/newer.md': '---\ntitle: Newer\ndate: 2024-03-01\n---\nNew body.',
  })
  try {
    const outDir = await buildFixture(directory)
    const channel = parser.parse(await readFeed(outDir)).rss.channel
    const items = asArray(channel.item)
    assert.equal(items.length, 2)
    assert.equal(textOf(items[0].title), 'Newer')
    assert.equal(textOf(items[1].title), 'Older')
    assert.match(textOf(items[0].pubDate), RFC822)
    assert.equal(textOf(channel.lastBuildDate), textOf(items[0].pubDate))
    assert.equal(textOf(channel.title), 'Untitled Feed')
  } finally {
    await cleanup(directory)
  }
})

test('two consecutive builds produce byte-identical output', async () => {
  const directory = await createFixture({
    'src/posts/a.md': '---\ntitle: A\ndate: 2024-01-01\n---\nBody A.',
  })
  try {
    const options = { siteUrl: 'https://example.com', title: 'Idempotent' }
    const outDir = await buildFixture(directory, options)
    const first = await readFeed(outDir)
    const cache = JSON.parse(
      await readFile(
        join(directory, 'node_modules', '.cache', 'viteauto-plugin-rss', 'items.json'),
        'utf8',
      ),
    )
    assert.ok(Object.keys(cache.entries).length > 0)
    await buildFixture(directory, options)
    const second = await readFeed(outDir)
    assert.equal(second, first)
  } finally {
    await cleanup(directory)
  }
})

test('Chinese text, escaped titles and embedded CDATA terminators round-trip', async () => {
  const originalTitle = '中文 & <标签> "引号" \'单引号\''
  const bodyHtml = '<p>原始 ]]> 内容 &amp; 中文</p>'
  const directory = await createFixture({
    'src/posts/chinese.md': `---\ntitle: ${JSON.stringify(originalTitle)}\ndate: 2024-02-01\n---\n中文正文 **粗体**，包含 a ]]> b。`,
    'src/posts/html.md': `---\ntitle: HTML\ndate: 2024-02-02\nbodyHtml: ${JSON.stringify(bodyHtml)}\n---\n`,
  })
  try {
    const outDir = await buildFixture(directory, {
      siteUrl: 'https://example.com',
      title: 'Special',
      contentField: 'bodyHtml',
    })
    const xml = await readFeed(outDir)
    assert.match(xml, /]]]]><!\[CDATA\[>/)
    const items = asArray(parser.parse(xml).rss.channel.item)
    const htmlItem = items.find((item) => textOf(item.title) === 'HTML')
    const chineseItem = items.find((item) => textOf(item.title).includes('中文'))
    assert.equal(textOf(htmlItem['content:encoded'] ?? htmlItem.encoded), bodyHtml)
    assert.equal(textOf(chineseItem.title), originalTitle)
    const chineseBody = textOf(chineseItem['content:encoded'] ?? chineseItem.encoded)
    assert.match(chineseBody, /中文正文/)
    assert.match(chineseBody, /a ]]> b/)
  } finally {
    await cleanup(directory)
  }
})

test('siteUrl and base combinations never double or drop path slashes', async () => {
  for (const siteUrl of ['https://example.com', 'https://example.com/']) {
    for (const base of ['/blog/', '/blog']) {
      const directory = await createFixture({
        'src/posts/hello.md': '---\ntitle: Hello\ndate: 2024-01-01\n---\nHi.',
      })
      try {
        const outDir = await buildFixture(
          directory,
          { siteUrl, title: 'URLs', cache: false },
          { base },
        )
        const xml = await readFeed(outDir)
        assert.match(xml, /<atom:link href="https:\/\/example\.com\/blog\/feed\.rss"/)
        const channel = parser.parse(xml).rss.channel
        const link = textOf(asArray(channel.item)[0].link)
        assert.equal(link, 'https://example.com/blog/posts/hello.html')
        assert.ok(!link.slice('https://'.length).includes('//'))
      } finally {
        await cleanup(directory)
      }
    }
  }
})

test('missing dates follow mtime/git fallbacks and are skipped for none', async () => {
  const post = '---\ntitle: No Date\n---\nBody.'
  {
    const directory = await createFixture({ 'src/posts/no-date.md': post })
    try {
      const fixed = new Date('2020-05-06T07:08:09Z')
      await utimes(join(directory, 'src/posts/no-date.md'), fixed, fixed)
      const outDir = await buildFixture(directory, { dateFallback: 'mtime' })
      const item = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)[0]
      assert.equal(textOf(item.pubDate), 'Wed, 06 May 2020 07:08:09 GMT')
    } finally {
      await cleanup(directory)
    }
  }
  {
    const directory = await createFixture({ 'src/posts/no-date.md': post })
    try {
      const warnings = await withCapturedWarnings(() => buildFixture(directory, { dateFallback: 'none' }))
      const channel = parser.parse(await readFeed(join(directory, 'dist'))).rss.channel
      assert.equal(asArray(channel.item).length, 0)
      assert.ok(warnings.some((line) => line.includes('[viteauto-plugin-rss] skipping item')))
    } finally {
      await cleanup(directory)
    }
  }
  {
    const directory = await createFixture({ 'src/posts/no-date.md': post })
    try {
      git(['init', '-q'], directory)
      git(['add', 'src/posts/no-date.md'], directory)
      const date = '2021-03-04T05:06:07+00:00'
      git(
        ['-c', 'user.name=Tester', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'init'],
        directory,
        { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      )
      const outDir = await buildFixture(directory, { dateFallback: 'git' })
      const item = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)[0]
      assert.equal(textOf(item.pubDate), 'Thu, 04 Mar 2021 05:06:07 GMT')
    } finally {
      await cleanup(directory)
    }
  }
})

test('cache: false reads the commit date for a post without frontmatter date', async () => {
  const directory = await createFixture({
    'src/posts/no-date.md': '---\ntitle: Committed\n---\nBody.',
  })
  try {
    git(['init', '-q'], directory)
    git(['add', 'src/posts/no-date.md'], directory)
    const commitDate = '2021-03-04T05:06:07+00:00'
    git(
      [
        '-c',
        'user.name=Tester',
        '-c',
        'user.email=test@example.com',
        'commit',
        '-q',
        `--date=${commitDate}`,
        '-m',
        'init',
      ],
      directory,
      { ...process.env, GIT_AUTHOR_DATE: commitDate, GIT_COMMITTER_DATE: commitDate },
    )
    const outDir = await buildFixture(directory, { cache: false })
    const item = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)[0]
    assert.equal(textOf(item.pubDate), 'Thu, 04 Mar 2021 05:06:07 GMT')
    assert.notEqual(textOf(item.pubDate), new Date().toUTCString())
  } finally {
    await cleanup(directory)
  }
})

test('cache hits re-resolve dates instead of freezing them', async () => {
  const directory = await createFixture({
    'src/posts/no-date.md': '---\ntitle: Refreshed\n---\nBody.',
  })
  try {
    const mtime = new Date('2020-05-06T07:08:09Z')
    await utimes(join(directory, 'src/posts/no-date.md'), mtime, mtime)
    const firstOut = await buildFixture(directory, { cache: true })
    const first = asArray(parser.parse(await readFeed(firstOut)).rss.channel.item)[0]
    assert.equal(textOf(first.pubDate), 'Wed, 06 May 2020 07:08:09 GMT')

    const cacheFile = join(
      directory,
      'node_modules',
      '.cache',
      'viteauto-plugin-rss',
      'items.json',
    )
    const cached = JSON.parse(await readFile(cacheFile, 'utf8'))
    const stored = Object.values(cached.entries)[0]
    assert.ok(stored, 'cache should contain the parsed item')
    assert.equal('date' in stored, false)
    assert.equal('updated' in stored, false)

    git(['init', '-q'], directory)
    git(['add', 'src/posts/no-date.md'], directory)
    const commitDate = '2021-03-04T05:06:07+00:00'
    git(
      [
        '-c',
        'user.name=Tester',
        '-c',
        'user.email=test@example.com',
        'commit',
        '-q',
        `--date=${commitDate}`,
        '-m',
        'init',
      ],
      directory,
      { ...process.env, GIT_AUTHOR_DATE: commitDate, GIT_COMMITTER_DATE: commitDate },
    )
    const secondOut = await buildFixture(directory, { cache: true })
    const second = asArray(parser.parse(await readFeed(secondOut)).rss.channel.item)[0]
    assert.equal(textOf(second.pubDate), 'Thu, 04 Mar 2021 05:06:07 GMT')
  } finally {
    await cleanup(directory)
  }
})

test('draft and unpublished posts are excluded', async () => {
  const directory = await createFixture({
    'src/posts/draft.md': '---\ntitle: Draft\ndate: 2024-01-01\ndraft: true\n---\nSecret.',
    'src/posts/hidden.md': '---\ntitle: Hidden\ndate: 2024-01-02\npublished: false\n---\nHidden.',
    'src/posts/live.md': '---\ntitle: Live\ndate: 2024-01-03\ndraft: false\npublished: true\n---\nPublic.',
  })
  try {
    const outDir = await buildFixture(directory)
    const items = asArray(parser.parse(await readFeed(outDir)).rss.channel.item)
    assert.equal(items.length, 1)
    assert.equal(textOf(items[0].title), 'Live')
  } finally {
    await cleanup(directory)
  }
})

test('empty or fully excluded collections still produce a valid empty feed', async () => {
  const empty = await createFixture()
  try {
    const outDir = await buildFixture(empty)
    const channel = parser.parse(await readFeed(outDir)).rss.channel
    assert.equal(asArray(channel.item).length, 0)
    assert.equal(textOf(channel.lastBuildDate), 'Thu, 01 Jan 1970 00:00:00 GMT')
  } finally {
    await cleanup(empty)
  }

  const excluded = await createFixture({
    'src/posts/only.md': '---\ntitle: Only\ndate: 2024-01-01\ndraft: true\n---\nNothing.',
  })
  try {
    const outDir = await buildFixture(excluded)
    const channel = parser.parse(await readFeed(outDir)).rss.channel
    assert.equal(asArray(channel.item).length, 0)
  } finally {
    await cleanup(excluded)
  }
})
