import { Plugin } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import type { Node as ProseNode } from '@milkdown/kit/prose/model'

function countUnsupported(doc: ProseNode): number {
  let count = 0
  doc.descendants((node) => {
    if (node.type.name === 'image' || node.type.name === 'html') count += 1
    return undefined
  })
  return count
}

/** Reject transactions that would add image or raw HTML nodes. */
export const blockImagesPlugin: Plugin = new Plugin({
  filterTransaction(transaction) {
    return countUnsupported(transaction.doc) <= countUnsupported(transaction.before)
  },
})

/**
 * Paste as plain text. The backend stores Markdown only and never exposes
 * embedded media, so rich HTML (and images) must not enter the document.
 */
export function pasteAsPlainText(view: EditorView, event: ClipboardEvent): boolean {
  const clipboard = event.clipboardData
  if (!clipboard) return false
  if (clipboard.files && clipboard.files.length > 0) {
    event.preventDefault()
    return true
  }
  const text = clipboard.getData('text/plain')
  if (!text) return false
  event.preventDefault()
  const { from, to } = view.state.selection
  view.dispatch(view.state.tr.insertText(text, from, to).scrollIntoView())
  return true
}

/** Only allow ordinary web and mail links. */
export function isSafeHref(href: string): boolean {
  const value = href.trim()
  if (!value) return false
  if (value.startsWith('#') || value.startsWith('/') || value.startsWith('.')) return true
  try {
    const url = new URL(value)
    return ['http:', 'https:', 'mailto:'].includes(url.protocol)
  } catch {
    return false
  }
}
