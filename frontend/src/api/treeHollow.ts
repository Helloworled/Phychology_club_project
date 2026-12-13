import { request, withQuery } from './client'
import type {
  CommentPayload,
  CommentUpdatePayload,
  CursorPage,
  CursorParams,
  ListQuery,
  MyPostQuery,
  PostPayload,
  PostUpdatePayload,
  TreeHollowComment,
  TreeHollowPost,
} from './types'

function listQuery(path: string, params: ListQuery): string {
  return withQuery(path, {
    q: params.q,
    tag: params.tag,
    cursor: params.cursor,
    limit: params.limit,
  })
}

export function listPublicPosts(params: ListQuery): Promise<CursorPage<TreeHollowPost>> {
  return request<CursorPage<TreeHollowPost>>(listQuery('/tree-hollow/posts', params))
}

export function getPublicPost(postId: string): Promise<TreeHollowPost> {
  return request<TreeHollowPost>(`/tree-hollow/posts/${encodeURIComponent(postId)}`)
}

export function listPublicComments(
  postId: string,
  params: CursorParams = {},
): Promise<CursorPage<TreeHollowComment>> {
  return request<CursorPage<TreeHollowComment>>(
    withQuery(`/tree-hollow/posts/${encodeURIComponent(postId)}/comments`, {
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function createPost(payload: PostPayload): Promise<TreeHollowPost> {
  return request<TreeHollowPost>('/tree-hollow/posts', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updatePost(postId: string, payload: PostUpdatePayload): Promise<void> {
  return request<void>(`/tree-hollow/posts/${encodeURIComponent(postId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deletePost(postId: string): Promise<void> {
  return request<void>(`/tree-hollow/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' })
}

export function createComment(postId: string, payload: CommentPayload): Promise<TreeHollowComment> {
  return request<TreeHollowComment>(`/tree-hollow/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateComment(commentId: string, payload: CommentUpdatePayload): Promise<void> {
  return request<void>(`/tree-hollow/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteComment(commentId: string): Promise<void> {
  return request<void>(`/tree-hollow/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
  })
}

export function getFeed(params: ListQuery): Promise<CursorPage<TreeHollowPost>> {
  return request<CursorPage<TreeHollowPost>>(listQuery('/users/me/tree-hollow/feed', params))
}

export function listMyPosts(params: MyPostQuery): Promise<CursorPage<TreeHollowPost>> {
  return request<CursorPage<TreeHollowPost>>(
    withQuery('/users/me/tree-hollow/posts', {
      visibility: params.visibility,
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function getMyPost(postId: string): Promise<TreeHollowPost> {
  return request<TreeHollowPost>(`/users/me/tree-hollow/posts/${encodeURIComponent(postId)}`)
}

export function listMyPostComments(
  postId: string,
  params: CursorParams = {},
): Promise<CursorPage<TreeHollowComment>> {
  return request<CursorPage<TreeHollowComment>>(
    withQuery(`/users/me/tree-hollow/posts/${encodeURIComponent(postId)}/comments`, {
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}
