const XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}

/** Escapes all five XML predefined characters. */
export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ESCAPES[char] ?? char)
}

/**
 * Wraps text in a CDATA section. Embedded `]]>` is split into two adjacent
 * sections so that parsers read back the original text unchanged.
 */
export function cdata(value: string): string {
  return `<![CDATA[${value.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`
}

/** XML attributes and text nodes use the same escaping set here. */
export function escapeAttribute(value: string): string {
  return escapeXml(value)
}
