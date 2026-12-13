/**
 * Accept only an internal relative path for post-login redirects.
 * Rejects protocol-relative URLs, backslashes, control characters, and absolute URLs.
 */
export function safeRedirect(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (value.length === 0) return null
  if (!value.startsWith('/')) return null
  if (value.startsWith('//')) return null
  if (value.startsWith('/\\')) return null
  if (value.includes('\\')) return null
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (code < 32 || code === 127) return null
  }

  try {
    const url = new URL(value, 'http://app.invalid')
    if (url.origin !== 'http://app.invalid') return null
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return null
  }
}
