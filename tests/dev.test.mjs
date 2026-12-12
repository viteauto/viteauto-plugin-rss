import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { createServer } from 'vite'
import { rss } from '../dist/index.js'
import { asArray, cleanup, createFixture, parser, textOf } from './helpers.mjs'

const fetchWithTimeout = (url) => fetch(url, { signal: AbortSignal.timeout(10000) })

test('injectLink advertises every feed in dev HTML as well as in the build', { timeout: 30000 }, async () => {
  const directory = await createFixture({
    'src/posts/post.md': '---\ntitle: Dev Post\ndate: 2024-01-01\n---\nDev body.',
  })
  let server
  try {
    server = await createServer({
      root: directory,
      configFile: false,
      logLevel: 'silent',
      base: '/blog/',
      plugins: [
        rss({
          siteUrl: 'https://example.com',
          title: 'Dev Feed',
          formats: ['rss', 'atom', 'json'],
          injectLink: true,
        }),
      ],
      server: { host: '127.0.0.1', port: 0 },
    })
    await server.listen()
    const address = server.httpServer?.address()
    assert.ok(address && typeof address === 'object', 'dev server should expose a port')
    const origin = `http://127.0.0.1:${address.port}`

    const first = await (await fetchWithTimeout(`${origin}/blog/`)).text()
    assert.match(first, /<link rel="alternate" type="application\/rss\+xml" title="Dev Feed" href="https:\/\/example\.com\/blog\/feed\.rss">/)
    assert.match(first, /<link rel="alternate" type="application\/atom\+xml" title="Dev Feed \(Atom\)" href="https:\/\/example\.com\/blog\/feed\.atom">/)
    assert.match(first, /<link rel="alternate" type="application\/feed\+json" title="Dev Feed \(JSON Feed\)" href="https:\/\/example\.com\/blog\/feed\.json">/)
    assert.equal(first.match(/rel="alternate"/g)?.length, 3)

    const second = await (await fetchWithTimeout(`${origin}/blog/`)).text()
    assert.equal(second.match(/rel="alternate"/g)?.length, 3)
  } finally {
    await server?.close()
    await cleanup(directory)
  }
})

test('vite dev server serves RSS, Atom and JSON under the configured base', { timeout: 30000 }, async () => {
  const directory = await createFixture({
    'src/posts/post.md': '---\ntitle: Dev Post\ndate: 2024-01-01\n---\nDev body.',
  })
  let server
  try {
    server = await createServer({
      root: directory,
      configFile: false,
      logLevel: 'silent',
      base: '/blog/',
      plugins: [
        rss({
          siteUrl: 'https://example.com',
          title: 'Dev Feed',
          formats: ['rss', 'atom', 'json'],
        }),
      ],
      server: { host: '127.0.0.1', port: 0 },
    })
    await server.listen()
    const address = server.httpServer?.address()
    assert.ok(address && typeof address === 'object', 'dev server should expose a port')
    const origin = `http://127.0.0.1:${address.port}`

    const rssResponse = await fetchWithTimeout(`${origin}/blog/feed.rss`)
    assert.equal(rssResponse.status, 200)
    assert.match(rssResponse.headers.get('content-type') ?? '', /application\/rss\+xml/)
    const channel = parser.parse(await rssResponse.text()).rss.channel
    assert.equal(textOf(asArray(channel.item)[0].title), 'Dev Post')

    const atomResponse = await fetchWithTimeout(`${origin}/blog/feed.atom`)
    assert.equal(atomResponse.status, 200)
    assert.match(atomResponse.headers.get('content-type') ?? '', /application\/atom\+xml/)
    assert.match(await atomResponse.text(), /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/)

    const jsonResponse = await fetchWithTimeout(`${origin}/blog/feed.json`)
    assert.equal(jsonResponse.status, 200)
    assert.match(jsonResponse.headers.get('content-type') ?? '', /application\/feed\+json/)
    const json = await jsonResponse.json()
    assert.equal(json.items[0].title, 'Dev Post')

    const postPath = join(directory, 'src/posts/post.md')
    await writeFile(
      postPath,
      '---\ntitle: Dev Post Updated\ndate: 2024-01-01\n---\nUpdated body.',
      'utf8',
    )
    // CI runners do not always surface inotify events; emit the change Vite
    // would report so the invalidation hook runs without depending on the OS.
    server.watcher.emit('change', postPath)
    let updatedTitle = ''
    for (let attempt = 0; attempt < 50 && updatedTitle !== 'Dev Post Updated'; attempt++) {
      const updated = await fetchWithTimeout(`${origin}/blog/feed.rss`)
      const updatedChannel = parser.parse(await updated.text()).rss.channel
      updatedTitle = textOf(asArray(updatedChannel.item)[0].title)
      if (updatedTitle !== 'Dev Post Updated') {
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
    }
    assert.equal(updatedTitle, 'Dev Post Updated')
  } finally {
    await server?.close()
    await cleanup(directory)
  }
})
