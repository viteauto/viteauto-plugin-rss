import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { XMLParser } from 'fast-xml-parser'
import { rss } from '../dist/index.js'

export const projectRoot = fileURLToPath(new URL('..', import.meta.url))

export const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  cdataPropName: 'CDATA',
  parseTagValue: false,
  trimValues: false,
})

export function textOf(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'object') {
    if ('CDATA' in value) return [].concat(value.CDATA).join('')
    if ('#text' in value) return String(value['#text'])
    return ''
  }
  return String(value)
}

export function asArray(value) {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

export async function createFixture(files = {}) {
  const fixturesRoot = join(projectRoot, '.tmp-fixtures')
  await mkdir(fixturesRoot, { recursive: true })
  const directory = await mkdtemp(join(fixturesRoot, 'viteauto-rss-'))
  await mkdir(join(directory, 'src', 'posts'), { recursive: true })
  await writeFile(
    join(directory, 'index.html'),
    '<!doctype html><html><head><title>Fixture</title></head><body>fixture</body></html>',
    'utf8',
  )
  await writeFile(
    join(directory, 'package.json'),
    JSON.stringify({ name: 'viteauto-rss-fixture', private: true, type: 'module' }),
    'utf8',
  )
  for (const [name, content] of Object.entries(files)) {
    const target = join(directory, name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content, 'utf8')
  }
  return directory
}

export async function buildFixture(directory, pluginOptions = {}, viteOptions = {}) {
  const { build } = await import('vite')
  await build({
    root: directory,
    configFile: false,
    logLevel: 'silent',
    base: viteOptions.base ?? '/',
    plugins: [rss(pluginOptions)],
    build: {
      outDir: viteOptions.outDir ?? 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: join(directory, 'index.html'),
      },
    },
  })
  return join(directory, viteOptions.outDir ?? 'dist')
}

export async function readFeed(outDir, filename = 'feed.rss') {
  return readFile(join(outDir, filename), 'utf8')
}

export async function withCapturedWarnings(callback) {
  const original = console.warn
  const messages = []
  console.warn = (...args) => messages.push(args.map(String).join(' '))
  try {
    await callback()
  } finally {
    console.warn = original
  }
  return messages
}

export function git(args, cwd, env = process.env) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

export async function cleanup(directory) {
  try {
    await rm(directory, { recursive: true, force: true })
  } catch {
    // The IDE's safe-delete shim may refuse to trash a temp git repo; fixtures
    // are gitignored, so a leftover directory is harmless.
  }
}
