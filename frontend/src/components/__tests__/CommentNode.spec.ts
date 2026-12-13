import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { TreeHollowComment } from '@/api/types'
import CommentNode from '../CommentNode.vue'

vi.mock('@/components/editor/MarkdownEditor.vue', () => ({
  default: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-test="mock-editor" />',
  },
}))

function makeComment(overrides: Partial<TreeHollowComment> = {}): TreeHollowComment {
  return {
    id: 'comment-1',
    postId: 'post-1',
    parentCommentId: null,
    reactionLabel: null,
    body: 'hello',
    authorNickname: 'someone',
    isDeleted: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    replies: [],
    ...overrides,
  }
}

describe('CommentNode', () => {
  it('renders a deleted placeholder while keeping child replies', () => {
    const comment = makeComment({
      isDeleted: true,
      body: null,
      authorNickname: null,
      replies: [
        makeComment({
          id: 'reply-1',
          parentCommentId: 'comment-1',
          body: 'a **friendly** reply',
          authorNickname: 'friend',
        }),
      ],
    })

    const wrapper = mount(CommentNode, {
      props: { comment, canInteract: false, currentUsername: 'tester' },
    })

    expect(wrapper.text()).toContain('Comment deleted.')
    expect(wrapper.text()).toContain('friendly')
    expect(wrapper.text()).not.toContain('Reply')
  })

  it('offers edit and delete controls on your own comment', () => {
    const wrapper = mount(CommentNode, {
      props: {
        comment: makeComment({ authorNickname: 'tester' }),
        canInteract: true,
        currentUsername: 'tester',
      },
    })

    expect(wrapper.text()).toContain('Edit')
    expect(wrapper.text()).toContain('Delete')
    expect(wrapper.text()).not.toContain('Report')
  })

  it('offers a report action for other authors', () => {
    const wrapper = mount(CommentNode, {
      props: {
        comment: makeComment({ authorNickname: 'someone-else' }),
        canInteract: true,
        currentUsername: 'tester',
      },
    })

    expect(wrapper.text()).toContain('Report')
    expect(wrapper.text()).not.toContain('Edit')
  })
})
