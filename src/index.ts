import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { ResolvedConfig } from 'vite'
import type { FeedCache } from './cache'
import { loadCache } from './cache'
import { collectItems, type CollectContext } from './collect'
import { existingAlternateHrefs, injectAlternateLinks, type AlternateLink } from './inject'
import { resolveOptions, type ResolvedOptions } from './options'
import { feedFilename, renderFeed, type RenderContext } from './render'
import type { FeedFormat, ResolvedFeedItem, RssOptions, RssPlugin } from './types'
import { sha256, stableStringify } from './utils/hash'
import { createLogger } from './utils/log'
import { joinUrl, normalizeBase } from './utils/url'

function feedUrlsFor(options: ResolvedOptions, base: string): Record<FeedFormat, string> {
  const urls = {} as Record<FeedFormat, string>
  for (const format of ['rss', 'atom', 'json'] as const) {
    urls[format] = joinUrl(options.siteUrl, base, feedFilename(options.filename, format))
  }
  return urls
}

function contentTypeFor(format: FeedFormat): string {
  if (format === 'atom') return 'application/atom+xml; charset=utf-8'
  if (format === 'json') return 'application/feed+json; charset=utf-8'
  return 'application/rss+xml; charset=utf-8'
}

/** `<link rel="alternate">` metadata per format, using the basename MIME type. */
function alternateLinkFor(format: FeedFormat, title: string, href: string): AlternateLink {
  if (format === 'atom') return { href, type: 'application/atom+xml', title: `${title} (Atom)` }
  if (format === 'json') return { href, type: 'application/feed+json', title: `${title} (JSON Feed)` }
  return { href, type: 'application/rss+xml', title }
}

function alternateLinksFor(options: ResolvedOptions, base: string): AlternateLink[] {
  const feedUrls = feedUrlsFor(options, base)
  return options.formats.map((format) =>
    alternateLinkFor(format, options.title, feedUrls[format]),
  )
}

export type {
  DateFallback,
  FeedCollectionOptions,
  FeedFormat,
  FeedItem,
  FeedSort,
  ResolvedFeedItem,
  RssItemContext,
  RssLogger,
  RssOptions,
  RssPlugin,
} from './types'

/**
 * Build-time feed generator. All state lives inside this factory: importing
 * the module has no side effects.
 */
export function rss(input: RssOptions = {}): RssPlugin {
  const options = resolveOptions(input)
  const logger = createLogger(options.quiet)
  let viteConfig: ResolvedConfig | undefined
  let isBuild = true
  let configHash = ''
  let cache: FeedCache | undefined
  let collected: Promise<ResolvedFeedItem[]> | undefined

  return {
    name: 'viteauto-plugin-rss',

    configResolved(config) {
      viteConfig = config
      isBuild = config.command === 'build'
      configHash = sha256(
        stableStringify({ options, base: normalizeBase(config.base) }),
      )
    },

    configureServer(server) {
      const root = server.config.root
      const base = normalizeBase(server.config.base)
      const feedUrls = feedUrlsFor(options, base)
      const routes = new Map<string, FeedFormat>()
      for (const format of options.formats) {
        routes.set(joinUrl(base, feedFilename(options.filename, format)), format)
      }

      let pending: Promise<ResolvedFeedItem[]> | undefined
      let devCache: FeedCache | undefined

      const collect = (): Promise<ResolvedFeedItem[]> => {
        if (!pending) {
          pending = (async () => {
            if (!devCache) devCache = await loadCache(root, options.cache, logger)
            const context: CollectContext = { root, base, configHash, logger, cache: devCache }
            const items = await collectItems(options, context)
            await devCache.save()
            return items
          })().catch((error: unknown) => {
            logger.warn(`dev feed collection failed: ${(error as Error).message}`)
            pending = undefined
            return [] as ResolvedFeedItem[]
          })
        }
        return pending
      }

      const collectionDir = resolve(root, options.collection.dir)
        .replace(/\\/g, '/')
        .replace(/\/+$/, '')
      const invalidate = (file?: string): void => {
        if (!options.items && file) {
          const normalized = file.replace(/\\/g, '/')
          if (!normalized.startsWith(`${collectionDir}/`)) return
        }
        pending = undefined
      }
      server.watcher.on('change', invalidate)
      server.watcher.on('add', invalidate)
      server.watcher.on('unlink', invalidate)

      server.middlewares.use((request, response, next) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          next()
          return
        }
        const pathname = (request.url ?? '').split('?')[0]
        let decoded = pathname
        try {
          decoded = decodeURIComponent(pathname)
        } catch {
          // Keep the raw path when it contains malformed escapes.
        }
        const format = routes.get(pathname) ?? routes.get(decoded)
        if (!format) {
          next()
          return
        }

        void collect()
          .then((items) => {
            try {
              const content = renderFeed(format, items, {
                options,
                base,
                feedUrls,
              })
              response.statusCode = 200
              response.setHeader('Content-Type', contentTypeFor(format))
              response.setHeader('Cache-Control', 'no-cache')
              if (request.method === 'HEAD') {
                response.end()
              } else {
                response.end(content)
              }
            } catch (error) {
              logger.warn(`dev feed render failed: ${(error as Error).message}`)
              response.statusCode = 500
              response.end('Feed generation failed')
            }
          })
          .catch((error: unknown) => {
            logger.warn(`dev feed request failed: ${(error as Error).message}`)
            response.statusCode = 500
            response.end('Feed generation failed')
          })
      })

      if (routes.size > 0) {
        logger.info(`dev feed available at ${[...routes.keys()].join(', ')}`)
      }
    },

    /**
     * Runs in dev and build for every HTML entry, so `injectLink` advertises the
     * feeds while developing too. Links already present in the document are
     * skipped, which keeps `closeBundle` from adding duplicates.
     */
    transformIndexHtml(html) {
      if (!options.injectLink) return
      const base = normalizeBase(viteConfig?.base)
      const present = existingAlternateHrefs(html)
      return alternateLinksFor(options, base)
        .filter((link) => !present.has(link.href))
        .map((link) => ({
          tag: 'link',
          attrs: {
            rel: 'alternate',
            type: link.type,
            title: link.title,
            href: link.href,
          },
          injectTo: 'head' as const,
        }))
    },

    async buildStart() {
      if (!isBuild) return
      const root = viteConfig?.root ?? process.cwd()
      const base = normalizeBase(viteConfig?.base)
      cache = await loadCache(root, options.cache, logger)
      const context: CollectContext = { root, base, configHash, logger, cache }
      collected = collectItems(options, context).catch((error: unknown) => {
        logger.warn(`item collection failed: ${(error as Error).message}`)
        return [] as ResolvedFeedItem[]
      })
      await collected
    },

    async closeBundle() {
      if (!isBuild || !collected) return
      const items = await collected
      const root = viteConfig?.root ?? process.cwd()
      const base = normalizeBase(viteConfig?.base)
      const outDir = options.outDir
        ? resolve(root, options.outDir)
        : resolve(root, viteConfig?.build.outDir ?? 'dist')

      const feedUrls = feedUrlsFor(options, base)
      const renderContext: RenderContext = { options, base, feedUrls }

      for (const format of options.formats) {
        try {
          const content = renderFeed(format, items, renderContext)
          const target = join(outDir, feedFilename(options.filename, format))
          await mkdir(dirname(target), { recursive: true })
          await writeFile(target, content, 'utf8')
        } catch (error) {
          logger.warn(`cannot write ${format} feed: ${(error as Error).message}`)
        }
      }

      if (options.injectLink) {
        await injectAlternateLinks(outDir, alternateLinksFor(options, base), logger)
      }

      if (cache) await cache.save()
      logger.info(`wrote ${options.formats.join(', ')} to ${outDir}`)
    },
  }
}

export default rss
