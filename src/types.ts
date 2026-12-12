import type { Plugin } from 'vite'

export type FeedFormat = 'rss' | 'atom' | 'json'
export type DateFallback = 'git' | 'mtime' | 'none'
export type FeedSort =
  | 'date-desc'
  | 'date-asc'
  | ((a: ResolvedFeedItem, b: ResolvedFeedItem) => number)

export interface FeedCollectionOptions {
  /** Source directory to scan, relative to the Vite root. Default: `src/posts`. */
  dir?: string
  /** glob pattern(s) relative to `dir`. Default: all Markdown files. */
  pattern?: string | string[]
  /** glob pattern(s) to exclude, relative to `dir`. */
  exclude?: string | string[]
}

/** An item supplied through the `items` option or parsed from Markdown frontmatter. */
export interface FeedEnclosure {
  url: string
  type?: string
  length?: number
  title?: string
}

export interface FeedItem {
  title: string
  link?: string
  guid?: string
  pubDate?: string | number | Date
  /** Alias of `pubDate`. */
  date?: string | number | Date
  /** Last-modified date, read from the field named by `updatedField`. */
  updated?: string | number | Date
  /** Podcast/media attachment, read from the field named by `enclosureField`. */
  enclosure?: FeedEnclosure | string
  description?: string
  /** Plain text or Markdown; converted to HTML unless `contentField` is used. */
  content?: string
  /** Pre-rendered HTML. Takes precedence over `content`. */
  contentHtml?: string
  /** Tags or categories; arrays or comma separated strings are both accepted. */
  categories?: string[] | string
  tags?: string[] | string
  author?: string
  /** Image URL, read from the field named by `imageField` for scanned files. */
  image?: string
  slug?: string
  draft?: boolean
  published?: boolean
  [key: string]: unknown
}

export interface ResolvedFeedItem {
  id: string
  title: string
  link: string
  guid: string
  date: Date
  /** Set when the frontmatter updated field parses successfully. */
  updated?: Date
  enclosure?: FeedEnclosure
  description: string
  /** HTML body, empty when `renderContent` is false. */
  content: string
  categories: string[]
  author?: string
  image?: string
  /** Stable identifier used by the incremental cache (source path for scanned files). */
  sourceId: string
  /** Hash of the raw source that produced this item. */
  contentHash: string
}

export interface RssLogger {
  warn(message: string): void
  info(message: string): void
}

export interface RssItemContext {
  /** Vite root, absolute. */
  root: string
  options: RssOptions
  logger: RssLogger
}

export interface RssOptions {
  /** Site origin, optionally with a path. Default: `http://localhost/`. */
  siteUrl?: string
  /** Feed title. Default: `Untitled Feed`. */
  title?: string
  /** Feed description. Default: empty string. */
  description?: string
  /** Language tag, e.g. `zh-CN`. */
  language?: string
  /** Editor / feed author, e.g. `name@example.com`. */
  managingEditor?: string
  /** Markdown source collection. Ignored when `items` is provided. */
  collection?: FeedCollectionOptions
  /** Fully custom item source (array or async factory). Overrides file scanning. */
  items?: FeedItem[] | ((context: RssItemContext) => FeedItem[] | Promise<FeedItem[]>)
  /** Formats to emit. Default: `['rss']`. */
  formats?: FeedFormat[]
  /** Output directory relative to Vite root; defaults to Vite's `build.outDir`. */
  outDir?: string
  /** RSS output filename; Atom/JSON names are derived from it. Default: `feed.rss`. */
  filename?: string
  /** Maximum number of items. Default: `0` (unlimited). */
  limit?: number
  /** Item ordering. Default: `date-desc`. */
  sort?: FeedSort
  /** Frontmatter field containing the publication date. Default: `date`. */
  dateField?: string
  /** Frontmatter field containing the last-modified date. Default: `updated`. */
  updatedField?: string
  /**
   * Fallback chain when the date field is missing/invalid: `git` tries the
   * commit date then mtime, `mtime` tries mtime then the commit date, and
   * `none` skips the item. Default: `git`.
   */
  dateFallback?: DateFallback
  /** Frontmatter field that marks a draft. Default: `draft`. */
  draftField?: string
  /** Frontmatter field containing an image URL. Default: `image`. */
  imageField?: string
  /** Frontmatter field containing a podcast/media attachment. Default: `enclosure`. */
  enclosureField?: string
  /** Render item bodies. Default: `true`. */
  renderContent?: boolean
  /** Frontmatter field with pre-rendered HTML body; empty means use the Markdown body. */
  contentField?: string
  /** Summary length, truncated on a word boundary. Default: `160`. */
  descriptionLength?: number
  /**
   * URL template for scanned posts, e.g. `/{slug}/` or `/archive/{year}/{month}/{name}.html`.
   * Placeholders: `{slug}`, `{name}`, `{dir}`, `{year}`, `{month}`, `{day}`.
   * Frontmatter `link` still wins; frontmatter `slug` feeds `{slug}`.
   */
  permalink?: string
  /**
   * Inject one `<link rel="alternate">` per generated format into built HTML
   * files, keeping links that already point at the same feed. Default: `false`.
   */
  injectLink?: boolean
  /** Enable the incremental cache. Default: `true`. */
  cache?: boolean
  /** Suppress all plugin log output. Default: `false`. */
  quiet?: boolean
}

export type RssPlugin = Plugin
