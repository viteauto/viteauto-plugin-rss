/** Accepts Date, unix seconds/milliseconds, ISO dates and date-times. */
export function parseDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime())
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value < 1e11 ? value * 1000 : value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  if (typeof value !== 'string') return null

  const text = value.trim()
  if (!text) return null

  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (ymd) {
    const [year, month, day] = ymd.slice(1).map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null
    }
    return date
  }

  // `git log --format=%ci` emits `YYYY-MM-DD HH:mm:ss +ZZZZ`.
  const gitStyle = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(text)
  if (gitStyle) {
    const date = new Date(`${gitStyle[1]}T${gitStyle[2]}${gitStyle[3]}:${gitStyle[4]}`)
    return Number.isNaN(date.getTime()) ? null : date
  }

  // Date-times without an explicit zone are treated as UTC so that builds
  // on different machines produce identical output.
  let candidate = text
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(text)) {
    candidate = `${text.replace(' ', 'T')}Z`
  }
  const timestamp = Date.parse(candidate)
  if (Number.isNaN(timestamp)) return null
  return new Date(timestamp)
}

/** RSS 2.0 requires RFC 822; toUTCString emits the GMT form. */
export function toRssDate(date: Date): string {
  return date.toUTCString()
}

/** Atom uses ISO 8601 with an explicit UTC offset (never mixed with RFC 822). */
export function toAtomDate(date: Date): string {
  return `${date.toISOString().replace(/\.\d{3}Z$/, '')}+00:00`
}

export function maxDate(dates: Date[]): Date | null {
  if (dates.length === 0) return null
  return new Date(Math.max(...dates.map((date) => date.getTime())))
}
