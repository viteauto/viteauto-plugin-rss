import type { FeedCollectionOptions, FeedFormat, RssOptions } from './types'

export interface ResolvedOptions {
  siteUrl: string
  title: string
  description: string
  language?: string
  managingEditor?: string
  collection: Required<FeedCollectionOptions>
  items?: RssOptions['items']
  formats: FeedFormat[]
  outDir?: string
  filename: string
  limit: number
  sort: NonNullable<RssOptions['sort']>
  dateField: string
  updatedField: string
  dateFallback: NonNullable<RssOptions['dateFallback']>
  draftField: string
  imageField: string
  enclosureField: string
  renderContent: boolean
  contentField: string
  descriptionLength: number
  permalink?: string
  injectLink: boolean
  cache: boolean
  quiet: boolean
}

export function resolveOptions(input: RssOptions = {}): ResolvedOptions {
  return {
    siteUrl: input.siteUrl ?? 'http://localhost/',
    title: input.title ?? 'Untitled Feed',
    description: input.description ?? '',
    language: input.language,
    managingEditor: input.managingEditor,
    collection: {
      dir: input.collection?.dir ?? 'src/posts',
      pattern: input.collection?.pattern ?? '**/*.md',
      exclude: input.collection?.exclude ?? [],
    },
    items: input.items,
    formats: [...new Set<FeedFormat>(input.formats ?? ['rss'])],
    outDir: input.outDir,
    filename: input.filename ?? 'feed.rss',
    limit: input.limit ?? 0,
    sort: input.sort ?? 'date-desc',
    dateField: input.dateField ?? 'date',
    updatedField: input.updatedField ?? 'updated',
    dateFallback: input.dateFallback ?? 'mtime',
    draftField: input.draftField ?? 'draft',
    imageField: input.imageField ?? 'image',
    enclosureField: input.enclosureField ?? 'enclosure',
    renderContent: input.renderContent ?? true,
    contentField: input.contentField ?? '',
    descriptionLength: input.descriptionLength ?? 160,
    permalink: input.permalink,
    injectLink: input.injectLink ?? false,
    cache: input.cache ?? true,
    quiet: input.quiet ?? false,
  }
}
