import { execFileSync } from 'node:child_process'
import { access, readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { FeedCache } from './cache'
import type { ResolvedOptions } from './options'
import type { FeedEnclosure, FeedItem, ResolvedFeedItem, RssItemContext, RssLogger } from './types'
import { parseDate } from './utils/date'
import { sha256, stableStringify } from './utils/hash'
import { mimeTypeFor } from './utils/image'
import { renderMarkdown } from './utils/markdown'
import { makeSummary } from './utils/summary'
import { joinUrl, resolveUrl, toPublicSegments } from './utils/url'

type MatterFunction = (input: string) => { data: Record<string, unknown>; content: string }
type GlobFunction = (
  patterns: string | string[],
  options?: { cwd?: string; ignore?: string | string[]; dot?: boolean; absolute?: boolean },
) => Promise<string[]>

async function loadMatter(): Promise<MatterFunction> {
  const loaded = (await import('gray-matter')) as unknown as {
    default?: MatterFunction
  } & MatterFunction
  return loaded.default ?? loaded
}

async function loadGlob(): Promise<GlobFunction> {
  const loaded = (await import('tinyglobby')) as unknown as { glob: GlobFunction }
  return loaded.glob
}

export interface CollectContext {
  root: string
  base: string
  configHash: string
  logger: RssLogger
  cache: FeedCache
}

interface RawEntry {
  item: FeedItem
  sourceId: string
  cacheKey: string
  contentHash: string
  /** Path relative to the Vite root, used for `git log -- <file>`. */
  gitPath?: string
  filePath?: string
  publicSegments?: string[]
  /** Public path without extension, used for `{slug}` in the permalink template. */
  slugPath?: string
}

function deriveTitle(sourceId: string): string {
  const last = sourceId.split(/[\\/]/).pop() ?? sourceId
  return last.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') || 'Untitled'
}

/** Accepts arrays or comma separated strings, e.g. `tags: notes, vite`. */
function toCategoryList(value: unknown): string[] {
  if (typeof value === 'string') {
    return value.split(/[,，、]/).map((entry) => entry.trim()).filter(Boolean)
  }
  if (!Array.isArray(value)) return []
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function applyPermalink(
  template: string,
  slugPath: string,
  date: Date,
  siteUrl: string,
  base: string,
): string {
  const segments = slugPath.split('/').filter(Boolean)
  const name = segments[segments.length - 1] ?? ''
  const dir = segments.slice(0, -1).join('/')
  const pad = (value: number): string => String(value).padStart(2, '0')
  const expanded = template
    .replace(/\{slug\}/g, slugPath)
    .replace(/\{name\}/g, name)
    .replace(/\{dir\}/g, dir)
    .replace(/\{year\}/g, String(date.getUTCFullYear()))
    .replace(/\{month\}/g, pad(date.getUTCMonth() + 1))
    .replace(/\{day\}/g, pad(date.getUTCDate()))
  return resolveUrl(siteUrl, base, expanded)
}

function normalizeEnclosure(
  value: unknown,
  siteUrl: string,
  base: string,
): FeedEnclosure | undefined {
  if (typeof value === 'string' && value.trim()) {
    const url = resolveUrl(siteUrl, base, value.trim())
    return { url, type: mimeTypeFor(url), length: 0 }
  }
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  if (typeof record.url !== 'string' || !record.url.trim()) return undefined
  const url = resolveUrl(siteUrl, base, record.url.trim())
  const type = typeof record.type === 'string' && record.type.trim()
    ? record.type.trim()
    : mimeTypeFor(url)
  const lengthValue = typeof record.length === 'number' ? record.length : Number(record.length)
  const length = Number.isFinite(lengthValue) && lengthValue >= 0 ? Math.round(lengthValue) : 0
  const title = typeof record.title === 'string' && record.title.trim()
    ? record.title.trim()
    : undefined
  return title ? { url, type, length, title } : { url, type, length }
}

function readGitDate(relativeFile: string, root: string, logger: RssLogger): string | null {
  try {
    const output = execFileSync('git', ['log', '-1', '--format=%ci', '--', relativeFile], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 5000,
    })
    return output.trim() || null
  } catch {
    logger.warn(`git date lookup failed for ${relativeFile}; falling back to no date`)
    return null
  }
}

async function scanEntries(options: ResolvedOptions, context: CollectContext): Promise<RawEntry[]> {
  const directory = resolve(context.root, options.collection.dir)
  try {
    await access(directory)
  } catch {
    context.logger.warn(`collection directory not found: ${options.collection.dir}`)
    return []
  }

  const glob = await loadGlob()
  const files = await glob(options.collection.pattern, {
    cwd: directory,
    ignore: options.collection.exclude,
    dot: false,
    absolute: false,
  })
  const matter = await loadMatter()
  const entries: RawEntry[] = []

  for (const file of [...files].sort()) {
    const relative = file.replace(/\\/g, '/')
    const filePath = join(directory, relative)
    let raw = ''
    let parsed: { data: Record<string, unknown>; content: string }
    try {
      raw = await readFile(filePath, 'utf8')
      parsed = matter(raw)
    } catch (error) {
      context.logger.warn(`cannot parse ${relative}: ${(error as Error).message}`)
      continue
    }

    const data = parsed.data ?? {}
    if (data[options.draftField] === true || data.published === false) continue

    const item: FeedItem = {
      ...(data as FeedItem),
      title: typeof data.title === 'string' ? data.title : deriveTitle(relative),
      content: parsed.content ?? '',
    }
    const contentHash = sha256(raw)
    const publicSegments = toPublicSegments(options.collection.dir, relative)
    entries.push({
      item,
      sourceId: relative,
      cacheKey: `file:${relative}:${contentHash}:${context.configHash}`,
      contentHash,
      gitPath: `${options.collection.dir.replace(/\\/g, '/').replace(/\/$/, '')}/${relative}`,
      filePath,
      publicSegments,
      slugPath: publicSegments.join('/').replace(/\.html$/i, ''),
    })
  }
  return entries
}

async function customEntries(
  source: NonNullable<ResolvedOptions['items']>,
  options: ResolvedOptions,
  context: CollectContext,
): Promise<RawEntry[]> {
  const itemContext: RssItemContext = { root: context.root, options, logger: context.logger }
  const list = typeof source === 'function' ? await source(itemContext) : source
  if (!Array.isArray(list)) {
    context.logger.warn('items option did not return an array; using no items')
    return []
  }
  return list.map((item, index) => {
    const fingerprint = sha256(stableStringify(item))
    return {
      item,
      sourceId: `custom:${index}:${fingerprint.slice(0, 12)}`,
      cacheKey: `custom:${fingerprint}:${context.configHash}`,
      contentHash: fingerprint,
    }
  })
}

async function resolveItem(
  entry: RawEntry,
  options: ResolvedOptions,
  context: CollectContext,
): Promise<ResolvedFeedItem | null> {
  const item = entry.item
  const title = typeof item.title === 'string' && item.title.trim() ? item.title : deriveTitle(entry.sourceId)
  let date = parseDate(item[options.dateField] ?? item.pubDate)

  if (!date && entry.filePath) {
    if (options.dateFallback === 'git') {
      date = parseDate(readGitDate(entry.gitPath ?? entry.sourceId, context.root, context.logger))
    } else if (options.dateFallback === 'mtime') {
      try {
        date = (await stat(entry.filePath)).mtime
      } catch {
        date = null
      }
    }
  }

  if (!date) {
    context.logger.warn(
      `skipping item "${title}": no usable date (dateField=${options.dateField}, dateFallback=${options.dateFallback})`,
    )
    return null
  }

  const updated = parseDate(item[options.updatedField] ?? item.updated) ?? undefined

  const slugSegments = item.slug
    ? String(item.slug).replace(/\.[^.]+$/, '').split('/').filter(Boolean)
    : []
  const segments = slugSegments.length > 0 ? slugSegments : entry.publicSegments ?? []
  const slugPath = slugSegments.length > 0 ? slugSegments.join('/') : entry.slugPath
  let link: string
  if (item.link) {
    link = resolveUrl(options.siteUrl, context.base, String(item.link))
  } else if (options.permalink && slugPath) {
    link = applyPermalink(options.permalink, slugPath, date, options.siteUrl, context.base)
  } else if (segments.length > 0) {
    link = joinUrl(options.siteUrl, context.base, ...segments)
  } else {
    link = joinUrl(options.siteUrl, context.base)
  }

  // The body is always prepared so summaries work with renderContent: false.
  let body = ''
  const fieldValue = options.contentField ? item[options.contentField] : undefined
  if (typeof fieldValue === 'string') {
    body = fieldValue
  } else if (typeof item.contentHtml === 'string') {
    body = item.contentHtml
  } else if (typeof item.content === 'string') {
    body = /<(?:p|div|h[1-6]|ul|ol|pre|blockquote|br)\b/i.test(item.content)
      ? item.content
      : renderMarkdown(item.content)
  }

  const description =
    typeof item.description === 'string' && item.description.length > 0
      ? item.description
      : makeSummary(body, options.descriptionLength)

  const imageValue = item.image ?? item[options.imageField]
  const image = typeof imageValue === 'string' && imageValue.length > 0
    ? resolveUrl(options.siteUrl, context.base, imageValue)
    : undefined
  const enclosure = normalizeEnclosure(
    item[options.enclosureField] ?? item.enclosure,
    options.siteUrl,
    context.base,
  )

  const categories = [
    ...toCategoryList(item.categories),
    ...toCategoryList(item.tags),
    ...toCategoryList(item.tag),
    ...toCategoryList(item.category),
  ]

  return {
    id: entry.sourceId,
    title,
    link,
    guid: typeof item.guid === 'string' && item.guid ? item.guid : link,
    date,
    updated,
    description,
    content: options.renderContent ? body : '',
    categories: [...new Set(categories)],
    author: typeof item.author === 'string' ? item.author : options.managingEditor,
    image,
    enclosure,
    sourceId: entry.sourceId,
    contentHash: entry.contentHash,
  }
}

export async function collectItems(
  options: ResolvedOptions,
  context: CollectContext,
): Promise<ResolvedFeedItem[]> {
  const entries = options.items
    ? await customEntries(options.items, options, context)
    : await scanEntries(options, context)

  const items: ResolvedFeedItem[] = []
  for (const entry of entries) {
    let resolved: ResolvedFeedItem | null = context.cache.entries.get(entry.cacheKey) ?? null
    if (!resolved) {
      resolved = await resolveItem(entry, options, context)
      if (!resolved) continue
      context.cache.entries.set(entry.cacheKey, resolved)
    }
    context.cache.used.add(entry.cacheKey)
    items.push(resolved)
  }

  if (typeof options.sort === 'function') {
    items.sort(options.sort)
  } else if (options.sort === 'date-asc') {
    items.sort((a, b) => a.date.getTime() - b.date.getTime())
  } else {
    items.sort((a, b) => b.date.getTime() - a.date.getTime())
  }

  return options.limit > 0 ? items.slice(0, options.limit) : items
}
