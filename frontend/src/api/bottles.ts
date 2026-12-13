import { request, withQuery } from './client'
import type {
  Bottle,
  BottleComment,
  BottlePayload,
  BottlePickFilter,
  BottlePickResult,
  BottleUpdatePayload,
  CursorPage,
  CursorParams,
} from './types'

export function createBottle(payload: BottlePayload): Promise<Bottle> {
  return request<Bottle>('/bottles', { method: 'POST', body: JSON.stringify(payload) })
}

export async function pickBottle(filter: BottlePickFilter): Promise<BottlePickResult | null> {
  const result = await request<BottlePickResult | undefined>('/bottles/pick', {
    method: 'POST',
    body: JSON.stringify({ filter }),
  })
  return result ?? null
}

export function getBottle(bottleId: string): Promise<Bottle> {
  return request<Bottle>(`/bottles/${encodeURIComponent(bottleId)}`)
}

export function updateBottle(bottleId: string, payload: BottleUpdatePayload): Promise<void> {
  return request<void>(`/bottles/${encodeURIComponent(bottleId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteBottle(bottleId: string): Promise<void> {
  return request<void>(`/bottles/${encodeURIComponent(bottleId)}`, { method: 'DELETE' })
}

export function listBottleComments(
  bottleId: string,
  params: CursorParams = {},
): Promise<CursorPage<BottleComment>> {
  return request<CursorPage<BottleComment>>(
    withQuery(`/bottles/${encodeURIComponent(bottleId)}/comments`, {
      cursor: params.cursor,
      limit: params.limit,
    }),
  )
}

export function createBottleComment(bottleId: string, body: string): Promise<BottleComment> {
  return request<BottleComment>(`/bottles/${encodeURIComponent(bottleId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  })
}

export function updateBottleComment(commentId: string, body: string): Promise<void> {
  return request<void>(`/bottles/comments/${encodeURIComponent(commentId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ body }),
  })
}

export function deleteBottleComment(commentId: string): Promise<void> {
  return request<void>(`/bottles/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' })
}

export function listMyBottles(params: CursorParams = {}): Promise<CursorPage<Bottle>> {
  return request<CursorPage<Bottle>>(
    withQuery('/users/me/bottles', { cursor: params.cursor, limit: params.limit }),
  )
}

export function listCommentedBottles(params: CursorParams = {}): Promise<CursorPage<Bottle>> {
  return request<CursorPage<Bottle>>(
    withQuery('/users/me/bottles/commented', { cursor: params.cursor, limit: params.limit }),
  )
}
