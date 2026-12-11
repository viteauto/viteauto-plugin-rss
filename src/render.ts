import type { ResolvedOptions } from './options'
import type { FeedFormat, ResolvedFeedItem } from './types'
import { maxDate, toAtomDate, toRssDate } from './utils/date'
import { mimeTypeFor } from './utils/image'
import { stripHtml } from './utils/summary'
import { joinUrl } from './utils/url'
import { cdata, escapeXml } from './utils/xml'


export interface RenderContext {
  options: ResolvedOptions
  base: string
  feedUrls: Record<FeedFormat, string>
}

/** A fixed epoch keeps empty feeds deterministic; never invent "today". */
function channelDate(items: ResolvedFeedItem[]): Date {
  return maxDate(items.map((item) => item.date)) ?? new Date(0)
}

/** Atom's feed-level updated reflects the newest entry update. */
function channelUpdated(items: ResolvedFeedItem[]): Date {
  return maxDate(items.map((item) => item.updated ?? item.date)) ?? new Date(0)
}

export function feedFilename(filename: string, format: FeedFormat): string {
  if (format === 'rss') return filename
  const base = filename.replace(/\.[^./\\]+$/, '')
  const candidate = `${base}.${format}`
  // Avoid clobbering RSS when someone names the file feed.atom / feed.json.
  return candidate === filename ? `${base}-${format}.${format}` : candidate
}

export function renderRss(items: ResolvedFeedItem[], context: RenderContext): string {
  const options = context.options
  const home = joinUrl(options.siteUrl)
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    '  <channel>',
    `    <title>${escapeXml(options.title)}</title>`,
    `    <link>${escapeXml(home)}</link>`,
    `    <description>${escapeXml(options.description)}</description>`,
    `    <lastBuildDate>${toRssDate(channelDate(items))}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(context.feedUrls.rss)}" rel="self" type="application/rss+xml"/>`,
  ]

  if (options.language) lines.push(`    <language>${escapeXml(options.language)}</language>`)
  if (options.managingEditor) {
    lines.push(`    <managingEditor>${escapeXml(options.managingEditor)}</managingEditor>`)
  }

  const channelImage = items.find((item) => item.image)?.image
  if (channelImage) {
    lines.push(
      '    <image>',
      `      <url>${escapeXml(channelImage)}</url>`,
      `      <title>${escapeXml(options.title)}</title>`,
      `      <link>${escapeXml(home)}</link>`,
      '    </image>',
    )
  }

  for (const item of items) {
    lines.push(
      '    <item>',
      `      <title>${escapeXml(item.title)}</title>`,
      `      <link>${escapeXml(item.link)}</link>`,
      `      <guid isPermaLink="${item.guid === item.link ? 'true' : 'false'}">${escapeXml(item.guid)}</guid>`,
      `      <pubDate>${toRssDate(item.date)}</pubDate>`,
      `      <description>${cdata(item.description)}</description>`,
    )
    if (item.content) {
      lines.push(`      <content:encoded>${cdata(item.content)}</content:encoded>`)
    }
    for (const category of item.categories) {
      lines.push(`      <category>${escapeXml(category)}</category>`)
    }
    if (item.author) lines.push(`      <author>${escapeXml(item.author)}</author>`)
    const enclosure = item.enclosure ?? (item.image
      ? { url: item.image, type: mimeTypeFor(item.image), length: 0 }
      : undefined)
    if (enclosure) {
      lines.push(
        `      <enclosure url="${escapeXml(enclosure.url)}" type="${escapeXml(enclosure.type ?? mimeTypeFor(enclosure.url))}" length="${enclosure.length ?? 0}"/>`,
      )
    }
    lines.push('    </item>')
  }

  lines.push('  </channel>', '</rss>', '')
  return lines.join('\n')
}

export function renderAtom(items: ResolvedFeedItem[], context: RenderContext): string {
  const options = context.options
  const langAttribute = options.language ? ` xml:lang="${escapeXml(options.language)}"` : ''
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom"${langAttribute}>`,
    `  <id>${escapeXml(context.feedUrls.atom)}</id>`,
    `  <title>${escapeXml(options.title)}</title>`,
    `  <subtitle>${escapeXml(options.description)}</subtitle>`,
    `  <link href="${escapeXml(joinUrl(options.siteUrl))}"/>`,
    `  <link href="${escapeXml(context.feedUrls.atom)}" rel="self" type="application/atom+xml"/>`,
    `  <updated>${toAtomDate(channelUpdated(items))}</updated>`,
  ]
  if (options.managingEditor) {
    lines.push('  <author>', `    <name>${escapeXml(options.managingEditor)}</name>`, '  </author>')
  }

  for (const item of items) {
    lines.push(
      '  <entry>',
      `    <id>${escapeXml(item.guid)}</id>`,
      `    <title>${escapeXml(item.title)}</title>`,
      `    <link href="${escapeXml(item.link)}"/>`,
      `    <updated>${toAtomDate(item.updated ?? item.date)}</updated>`,
      `    <published>${toAtomDate(item.date)}</published>`,
      `    <summary type="html">${cdata(item.description)}</summary>`,
    )
    if (item.content) {
      lines.push(`    <content type="html">${cdata(item.content)}</content>`)
    }
    for (const category of item.categories) {
      lines.push(`    <category term="${escapeXml(category)}"/>`)
    }
    if (item.author) {
      lines.push('    <author>', `      <name>${escapeXml(item.author)}</name>`, '    </author>')
    }
    const enclosure = item.enclosure ?? (item.image
      ? { url: item.image, type: mimeTypeFor(item.image), length: 0 }
      : undefined)
    if (enclosure) {
      const length = enclosure.length && enclosure.length > 0 ? ` length="${enclosure.length}"` : ''
      lines.push(
        `    <link rel="enclosure" href="${escapeXml(enclosure.url)}" type="${escapeXml(enclosure.type ?? mimeTypeFor(enclosure.url))}"${length}/>`,
      )
    }
    lines.push('  </entry>')
  }

  lines.push('</feed>', '')
  return lines.join('\n')
}

export function renderJson(items: ResolvedFeedItem[], context: RenderContext): string {
  const options = context.options
  const feed: Record<string, unknown> = {
    version: 'https://jsonfeed.org/version/1.1',
    title: options.title,
    home_page_url: joinUrl(options.siteUrl),
    feed_url: context.feedUrls.json,
    description: options.description,
    items: items.map((item) => {
      const entry: Record<string, unknown> = {
        id: item.guid,
        url: item.link,
        title: item.title,
        summary: stripHtml(item.description),
        date_published: toAtomDate(item.date),
      }
      if (item.updated) entry.date_modified = toAtomDate(item.updated)
      if (item.content) entry.content_html = item.content
      if (item.categories.length > 0) entry.tags = item.categories
      if (item.image) entry.image = item.image
      if (item.enclosure) {
        const attachment: Record<string, unknown> = {
          url: item.enclosure.url,
          mime_type: item.enclosure.type ?? mimeTypeFor(item.enclosure.url),
        }
        if (item.enclosure.title) attachment.title = item.enclosure.title
        if (item.enclosure.length && item.enclosure.length > 0) {
          attachment.size_in_bytes = item.enclosure.length
        }
        entry.attachments = [attachment]
      }
      if (item.author) entry.author = { name: item.author }
      return entry
    }),
  }
  if (options.language) feed.language = options.language
  if (options.managingEditor) feed.authors = [{ name: options.managingEditor }]
  return `${JSON.stringify(feed, null, 2)}\n`
}

export function renderFeed(
  format: FeedFormat,
  items: ResolvedFeedItem[],
  context: RenderContext,
): string {
  if (format === 'atom') return renderAtom(items, context)
  if (format === 'json') return renderJson(items, context)
  return renderRss(items, context)
}
