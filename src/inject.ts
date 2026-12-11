import { readdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import type { RssLogger } from './types'
import { escapeXml } from './utils/xml'

export interface AlternateLink {
  /** Absolute feed URL as written into the document. */
  href: string
  /** Feed MIME type, e.g. `application/rss+xml`. */
  type: string
  /** Human readable feed title. */
  title: string
}

async function collectHtml(directory: string): Promise<string[]> {
  const files: string[] = []
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return files
  }
  for (const entry of [...entries].sort((a, b) => a.name.localeCompare(b.name))) {
    const fullPath = join(directory, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collectHtml(fullPath)))
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.html') {
      files.push(fullPath)
    }
  }
  return files
}

const LINK_TAG = /<link\b[^>]*>/gi

/** Hrefs already advertised through `<link rel="alternate">` in this document. */
export function existingAlternateHrefs(html: string): Set<string> {
  const hrefs = new Set<string>()
  for (const tag of html.match(LINK_TAG) ?? []) {
    if (!/\brel\s*=\s*["']?alternate\b/i.test(tag)) continue
    const quoted = /\bhref\s*=\s*"([^"]*)"/i.exec(tag) ?? /\bhref\s*=\s*'([^']*)'/i.exec(tag)
    if (!quoted) continue
    hrefs.add(quoted[1].replace(/&amp;/g, '&'))
  }
  return hrefs
}

function renderTag(link: AlternateLink): string {
  return `<link rel="alternate" type="${escapeXml(link.type)}" title="${escapeXml(link.title)}" href="${escapeXml(link.href)}">`
}

/**
 * Optional, opt-in: advertises every generated feed in each built HTML file.
 * Links already present are left untouched, so repeated builds stay stable and
 * other tools writing `<head>` keep their own tags.
 */
export async function injectAlternateLinks(
  outDir: string,
  links: AlternateLink[],
  logger: RssLogger,
): Promise<void> {
  if (links.length === 0) return
  for (const file of await collectHtml(outDir)) {
    try {
      const html = await readFile(file, 'utf8')
      const present = existingAlternateHrefs(html)
      const missing = links.filter((link) => !present.has(link.href))
      if (missing.length === 0) continue
      const block = missing.map((link) => `    ${renderTag(link)}`).join('\n')
      let updated: string
      if (/<\/head>/i.test(html)) {
        updated = html.replace(/<\/head>/i, `${block}\n  </head>`)
      } else if (/<html[^>]*>/i.test(html)) {
        updated = html.replace(/<html[^>]*>/i, (match) => `${match}\n  <head>\n${block}\n  </head>`)
      } else {
        updated = `${block.trim()}\n${html}`
      }
      await writeFile(file, updated, 'utf8')
    } catch (error) {
      logger.warn(`could not inject feed link into ${file}: ${(error as Error).message}`)
    }
  }
}
