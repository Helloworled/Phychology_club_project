import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import MarkdownEditor from '../MarkdownEditor.vue'

vi.mock('@/components/editor/MilkdownInner.vue', () => ({
  default: {
    props: { modelValue: { type: String, default: '' }, ariaLabel: { type: String, default: '' } },
    emits: ['update:modelValue'],
    template: `
      <div data-test="rich-editor">
        <textarea
          data-test="rich-input"
          :value="modelValue"
          @input="$emit('update:modelValue', $event.target.value)"
        />
      </div>
    `,
  },
}))

describe('MarkdownEditor', () => {
  it('loads the rich editor and emits serialized changes', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: { modelValue: '', maxLength: 10 },
    })

    expect(wrapper.text()).toContain('Loading editor')

    await flushPromises()

    const input = wrapper.get('[data-test="rich-input"]')
    await input.setValue('hello')

    const emissions = wrapper.emitted('update:modelValue')
    expect(emissions).toBeTruthy()
    expect(emissions?.[emissions.length - 1]).toEqual(['hello'])
    expect(wrapper.text()).toContain('5/10')
  })

  it('reports when the body is shorter than the minimum', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: { modelValue: 'hi', minLength: 10, maxLength: 1000 },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('At least 10 characters required')
  })

  it('keeps the parent value in sync when the prop changes', async () => {
    const wrapper = mount(MarkdownEditor, {
      props: { modelValue: 'first', maxLength: 100 },
    })
    await flushPromises()

    await wrapper.setProps({ modelValue: 'second value' })

    const input = wrapper.get('[data-test="rich-input"]').element as HTMLTextAreaElement
    expect(input.value).toBe('second value')
    expect(wrapper.text()).toContain('12/100')
  })
})
