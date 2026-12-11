import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { FeedEnclosure, ResolvedFeedItem, RssLogger } from './types'
import { parseDate } from './utils/date'

const CACHE_VERSION = 1

type StoredItem = Omit<ResolvedFeedItem, 'date' | 'updated'> & {
  date: string
  updated?: string
}

function isEnclosure(value: unknown): value is FeedEnclosure {
  if (!value || typeof value !== 'object') return false
  const enclosure = value as Record<string, unknown>
  return (
    typeof enclosure.url === 'string' &&
    (enclosure.type === undefined || typeof enclosure.type === 'string') &&
    (enclosure.length === undefined || typeof enclosure.length === 'number') &&
    (enclosure.title === undefined || typeof enclosure.title === 'string')
  )
}

function isStoredItem(value: unknown): value is StoredItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return (
    typeof item.title === 'string' &&
    typeof item.link === 'string' &&
    typeof item.guid === 'string' &&
    typeof item.date === 'string' &&
    typeof item.description === 'string' &&
    typeof item.content === 'string' &&
    Array.isArray(item.categories) &&
    typeof item.sourceId === 'string' &&
    typeof item.contentHash === 'string' &&
    (item.updated === undefined || typeof item.updated === 'string') &&
    (item.author === undefined || typeof item.author === 'string') &&
    (item.image === undefined || typeof item.image === 'string') &&
    (item.enclosure === undefined || isEnclosure(item.enclosure))
  )
}

export interface FeedCache {
  entries: Map<string, ResolvedFeedItem>
  used: Set<string>
  /** Writes only the entries touched by the current build. Never throws. */
  save(): Promise<void>
}

/**
 * The cache lives outside `outDir` so Vite's emptyOutDir cannot wipe it.
 * Cache files are deterministic: no timestamps, no absolute machine paths.
 */
export async function loadCache(
  root: string,
  enabled: boolean,
  logger?: RssLogger,
): Promise<FeedCache> {
  const filePath = join(root, 'node_modules', '.cache', 'viteauto-plugin-rss', 'items.json')
  const entries = new Map<string, ResolvedFeedItem>()
  const used = new Set<string>()

  if (!enabled) {
    return { entries, used, save: async () => {} }
  }

  try {
    const text = await readFile(filePath, 'utf8')
    const parsed = JSON.parse(text) as {
      version: number
      entries: Record<string, StoredItem>
    }
    if (
      parsed.version === CACHE_VERSION &&
      parsed.entries &&
      typeof parsed.entries === 'object' &&
      !Array.isArray(parsed.entries)
    ) {
      for (const [key, stored] of Object.entries(parsed.entries)) {
        if (!isStoredItem(stored)) continue
        const date = parseDate(stored.date)
        if (date) {
          const updated = stored.updated ? parseDate(stored.updated) ?? undefined : undefined
          entries.set(key, { ...stored, date, updated })
        }
      }
    }
  } catch (error) {
    if ((error as { code?: string }).code !== 'ENOENT') {
      logger?.warn(`could not read feed cache: ${(error as Error).message}`)
    }
  }

  return {
    entries,
    used,
    async save(): Promise<void> {
      const kept: Record<string, StoredItem> = {}
      for (const key of used) {
        const item = entries.get(key)
        if (item) {
          kept[key] = {
            ...item,
            date: item.date.toISOString(),
            updated: item.updated?.toISOString(),
          }
        }
      }
      try {
        await mkdir(dirname(filePath), { recursive: true })
        await writeFile(
          filePath,
          JSON.stringify({ version: CACHE_VERSION, entries: kept }),
          'utf8',
        )
      } catch (error) {
        logger?.warn(`could not write feed cache: ${(error as Error).message}`)
      }
    },
  }
}
