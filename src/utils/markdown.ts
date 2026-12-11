/**
 * Small dependency-free Markdown subset used for feed bodies: headings,
 * fenced code, quotes, lists, rules, paragraphs and common inline markup.
 * `>` is intentionally left unescaped in text so a literal `]]>` can travel
 * through to the CDATA writer, which splits it safely.
 */
function escapeMarkdownText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
}

function renderInline(text: string): string {
  const codeSpans: string[] = []
  let result = escapeMarkdownText(text.trim())

  result = result.replace(/`([^`]+)`/g, (_match, code: string) => {
    codeSpans.push(`<code>${code}</code>`)
    return `\u0000${codeSpans.length - 1}\u0000`
  })
  result = result.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img alt="$1" src="$2">')
  result = result.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
  result = result.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  result = result.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
  result = result.replace(/(^|[^_])_([^_\n]+)_/g, '$1<em>$2</em>')
  result = result.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => {
    return codeSpans[Number(index)] ?? ''
  })
  return result
}

export function renderMarkdown(source: string): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: string[] = []
  let index = 0

  const isBlockStart = (line: string): boolean =>
    /^\s*$/.test(line) ||
    /^\s*```/.test(line) ||
    /^#{1,6}\s/.test(line) ||
    /^\s*>\s?/.test(line) ||
    /^\s*(?:[-*+]|\d+\.)\s/.test(line) ||
    /^\s*([-*_])\1{2,}\s*$/.test(line)

  while (index < lines.length) {
    const line = lines[index]

    if (/^\s*$/.test(line)) {
      index += 1
      continue
    }

    const fence = /^\s*```(\w*)/.exec(line)
    if (fence) {
      const language = fence[1]
      index += 1
      const code: string[] = []
      while (index < lines.length && !/^\s*```/.test(lines[index])) {
        code.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      const attribute = language ? ` class="language-${language}"` : ''
      blocks.push(`<pre><code${attribute}>${escapeMarkdownText(code.join('\n'))}</code></pre>`)
      continue
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      blocks.push(`<h${level}>${renderInline(heading[2])}</h${level}>`)
      index += 1
      continue
    }

    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      blocks.push('<hr>')
      index += 1
      continue
    }

    if (/^\s*>\s?/.test(line)) {
      const quoted: string[] = []
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quoted.push(lines[index].replace(/^\s*>\s?/, ''))
        index += 1
      }
      blocks.push(`<blockquote><p>${renderInline(quoted.join(' '))}</p></blockquote>`)
      continue
    }

    const ordered = /^\s*\d+\.\s+/.test(line)
    const itemPattern = ordered ? /^\s*\d+\.\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/
    if (ordered || /^\s*[-*+]\s+/.test(line)) {
      const items: string[] = []
      while (index < lines.length && itemPattern.test(lines[index])) {
        items.push(itemPattern.exec(lines[index])?.[1] ?? '')
        index += 1
      }
      const tag = ordered ? 'ol' : 'ul'
      blocks.push(
        `<${tag}>${items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</${tag}>`,
      )
      continue
    }

    const paragraph: string[] = []
    while (index < lines.length && !isBlockStart(lines[index])) {
      paragraph.push(lines[index].trim())
      index += 1
    }
    blocks.push(`<p>${renderInline(paragraph.join(' '))}</p>`)
  }

  return blocks.join('\n')
}
