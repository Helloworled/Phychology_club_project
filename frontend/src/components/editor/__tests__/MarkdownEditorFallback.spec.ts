import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MarkdownEditor from '../MarkdownEditor.vue'

vi.mock('@/components/editor/MilkdownInner.vue', () => {
  throw new Error('rich editor failed to load')
})

describe('MarkdownEditor fallback', () => {
  it('falls back to a plain Markdown textarea when the editor cannot load', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: { modelValue: 'initial', maxLength: 100, ariaLabel: 'Body' },
    })

    await flushPromises()

    const textarea = wrapper.get('textarea[data-markdown-fallback="Body"]')
    expect((textarea.element as HTMLTextAreaElement).value).toBe('initial')

    await textarea.setValue('**plain** markdown')

    const emissions = wrapper.emitted('update:modelValue')
    expect(emissions?.[emissions.length - 1]).toEqual(['**plain** markdown'])
    expect(wrapper.text()).toContain('Plain Markdown mode is active')
  })
})
