import DOMPurify from 'dompurify'
import { marked } from 'marked'

marked.setOptions({
  gfm: true,
  breaks: false,
})

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'strike',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'a',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'input',
]

const ALLOWED_ATTR = ['href', 'title', 'type', 'checked', 'disabled']

let hookInstalled = false

function installLinkHook(): void {
  if (hookInstalled) return
  hookInstalled = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('rel', 'noopener noreferrer')
      node.setAttribute('target', '_blank')
    }
    if (node.tagName === 'INPUT') {
      node.setAttribute('disabled', 'disabled')
    }
  })
}

/**
 * Render stored Markdown to sanitized HTML.
 * Raw HTML in the source is escaped, not rendered. Images are stripped.
 */
export function renderMarkdown(source: string): string {
  installLinkHook()
  const html = marked.parse(source ?? '', { async: false }) as string
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['img', 'style', 'script', 'iframe', 'object', 'embed'],
  })
}

/** Plain-text preview of Markdown source, used for excerpts. */
export function markdownExcerpt(source: string, maxLength = 180): string {
  const withoutSyntax = source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (withoutSyntax.length <= maxLength) return withoutSyntax
  return `${withoutSyntax.slice(0, maxLength).trimEnd()}…`
}
