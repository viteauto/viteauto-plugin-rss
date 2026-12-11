const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

function decodeEntity(whole: string, code: string): string {
  if (code.startsWith('#')) {
    const numeric = code.startsWith('#x') || code.startsWith('#X')
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10)
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 0x10ffff) return whole
    try {
      return String.fromCodePoint(numeric)
    } catch {
      return whole
    }
  }
  return NAMED_ENTITIES[code.toLowerCase()] ?? whole
}

export function stripHtml(input: string): string {
  return input
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, decodeEntity)
    .replace(/\s+/g, ' ')
    .trim()
}

const CJK = '\\u3400-\\u9fff\\uf900-\\ufaff\\u3040-\\u30ff'
const TOKEN_RE = new RegExp(`[${CJK}]|[^\\s${CJK}]+|\\s+`, 'g')

/** Truncates on token (word / CJK character) boundaries and appends an ellipsis. */
export function truncateByWords(text: string, maxLength: number): string {
  if (!Number.isFinite(maxLength) || maxLength <= 0) return ''
  const chars = [...text]
  if (chars.length <= maxLength) return text

  const tokens = text.match(TOKEN_RE) ?? chars
  let result = ''
  for (const token of tokens) {
    if ([...(result + token)].length > maxLength) break
    result += token
  }
  if (!result) result = chars.slice(0, maxLength).join('')
  return `${result.replace(/\s+$/, '')}…`
}

export function makeSummary(html: string, maxLength: number): string {
  return truncateByWords(stripHtml(html), maxLength)
}
