import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MarkdownEditor from '../MarkdownEditor.vue'

describe('MarkdownEditor Milkdown integration', () => {
  it('initializes the ProseMirror surface with the initial Markdown', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: { modelValue: 'Hello **world**', maxLength: 1000 },
      attachTo: document.body,
    })

    await flushPromises()
    await vi.waitFor(
      () => {
        expect(wrapper.find('.ProseMirror').exists()).toBe(true)
      },
      { timeout: 20000, interval: 200 },
    )

    const editor = wrapper.find('.ProseMirror')
    expect(editor.text()).toContain('Hello')
    expect(editor.text()).toContain('world')
    wrapper.unmount()
  }, 30000)
})
