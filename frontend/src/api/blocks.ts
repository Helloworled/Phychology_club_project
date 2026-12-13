import { request, withQuery } from './client'
import type { CursorPage, CursorParams, UserBlock } from './types'

export function listBlocks(params: CursorParams = {}): Promise<CursorPage<UserBlock>> {
  return request<CursorPage<UserBlock>>(
    withQuery('/users/me/blocks', { cursor: params.cursor, limit: params.limit }),
  )
}

export function createBlock(username: string): Promise<UserBlock> {
  return request<UserBlock>('/users/me/blocks', {
    method: 'POST',
    body: JSON.stringify({ username }),
  })
}

export function deleteBlock(username: string): Promise<void> {
  return request<void>(`/users/me/blocks/${encodeURIComponent(username)}`, { method: 'DELETE' })
}
