const ABSOLUTE_RE = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\/|^\/\//

function splitPath(input: string): string[] {
  return input
    .split(/[\\/]+/)
    .filter((segment) => segment.length > 0 && segment !== '.')
}

function encodeSegment(segment: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(segment))
  } catch {
    return encodeURIComponent(segment)
  }
}

export function normalizeBase(base: string | undefined): string {
  if (!base) return '/'
  let value = base.trim()
  if (!value || value === '/') return '/'
  if (ABSOLUTE_RE.test(value)) {
    try {
      value = new URL(value.startsWith('//') ? `https:${value}` : value).pathname
    } catch {
      // Keep the original value; joinUrl will still normalize its slashes.
    }
  }
  if (!value.startsWith('/')) value = `/${value}`
  if (!value.endsWith('/')) value = `${value}/`
  return value
}

/**
 * Joins URL parts with exactly one slash between them and encodes path
 * segments. An absolute URL in any part replaces the parts before it.
 */
export function joinUrl(...parts: Array<string | undefined | null>): string {
  const cleaned = parts.filter(
    (part): part is string => typeof part === 'string' && part.length > 0,
  )
  if (cleaned.length === 0) return '/'

  const first = cleaned[0]
  let prefix = ''
  let segments: string[] = []
  let suffix = ''

  if (ABSOLUTE_RE.test(first)) {
    const protocolRelative = first.startsWith('//')
    const url = new URL(protocolRelative ? `https:${first}` : first)
    prefix = protocolRelative ? `//${url.host}` : url.origin
    segments = splitPath(url.pathname)
    suffix = `${url.search}${url.hash}`
  } else {
    segments = splitPath(first)
  }

  for (let index = 1; index < cleaned.length; index += 1) {
    const part = cleaned[index]
    if (ABSOLUTE_RE.test(part)) {
      return joinUrl(part, ...cleaned.slice(index + 1))
    }
    segments.push(...splitPath(part))
  }

  const path = segments.map(encodeSegment).join('/')
  const trailing = cleaned[cleaned.length - 1].endsWith('/') && path ? '/' : ''
  return `${prefix}/${path}${trailing}${suffix}`
}

/** Absolute links and fragment/query-only links are returned untouched. */
export function resolveUrl(siteUrl: string, base: string, path: string): string {
  if (ABSOLUTE_RE.test(path) || path.startsWith('#') || path.startsWith('?')) {
    return path
  }
  return joinUrl(siteUrl, base, path)
}

/** `src/posts/hello.md` -> `posts/hello.html` style public path segment. */
export function toPublicSegments(directory: string, relativeFile: string): string[] {
  const normalizedDir = directory
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/^src\//, '')
  const withoutExt = relativeFile
    .replace(/\\/g, '/')
    .replace(/\.md$/i, '')
    .replace(/^\/+/, '')
  const fileSegments = splitPath(withoutExt)
  if (fileSegments.length > 0) {
    fileSegments[fileSegments.length - 1] += '.html'
  }
  return [...splitPath(normalizedDir), ...fileSegments]
}
