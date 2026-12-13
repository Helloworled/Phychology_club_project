import { describe, expect, it } from 'vitest'
import { markdownExcerpt, renderMarkdown } from '../markdown'

describe('renderMarkdown', () => {
  it('renders common Markdown and GFM constructs', () => {
    const html = renderMarkdown(
      '**bold** and ~~gone~~\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |',
    )
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<del>gone</del>')
    expect(html).toContain('<ul>')
    expect(html).toContain('<table>')
  })

  it('sanitizes scripts, event handlers, and raw HTML', () => {
    const html = renderMarkdown(
      '<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n**safe**',
    )
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
    expect(html).not.toContain('<img')
    expect(html).toContain('<strong>safe</strong>')
  })

  it('strips dangerous link protocols and hardens safe links', () => {
    const html = renderMarkdown('[bad](javascript:alert(1)) [good](https://example.com)')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('target="_blank"')
  })

  it('escapes raw HTML supplied by users', () => {
    const html = renderMarkdown('<div>not allowed</div>')
    expect(html).not.toContain('<div>')
  })
})

describe('markdownExcerpt', () => {
  it('removes markup and truncates', () => {
    const excerpt = markdownExcerpt('**Hello** [world](https://example.com) `code`', 20)
    expect(excerpt).toContain('Hello')
    expect(excerpt).not.toContain('**')
    expect(excerpt).not.toContain('https://')
  })

  it('returns short text unchanged', () => {
    expect(markdownExcerpt('plain words')).toBe('plain words')
  })
})
