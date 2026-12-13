import { describe, expect, it } from 'vitest'
import { safeRedirect } from '../returnUrl'

describe('safeRedirect', () => {
  it('accepts internal relative paths', () => {
    expect(safeRedirect('/tree-hollow')).toBe('/tree-hollow')
    expect(safeRedirect('/bottles/abc?tab=mine#comments')).toBe('/bottles/abc?tab=mine#comments')
  })

  it('rejects protocol-relative and absolute URLs', () => {
    expect(safeRedirect('//evil.example')).toBeNull()
    expect(safeRedirect('https://evil.example')).toBeNull()
    expect(safeRedirect('javascript:alert(1)')).toBeNull()
  })

  it('rejects backslashes and control characters', () => {
    expect(safeRedirect('/\\evil.example')).toBeNull()
    expect(safeRedirect('/path\\to')).toBeNull()
    expect(safeRedirect('/path\nInjected')).toBeNull()
  })

  it('rejects non-string input and empty values', () => {
    expect(safeRedirect(undefined)).toBeNull()
    expect(safeRedirect(['/x'])).toBeNull()
    expect(safeRedirect('')).toBeNull()
    expect(safeRedirect('   ')).toBeNull()
  })
})
