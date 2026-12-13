import { request, withQuery } from './client'
import type { CursorPage, CursorParams, Tag } from './types'

export interface TagQuery extends CursorParams {
  q?: string
}

export function listTags(params: TagQuery = {}): Promise<CursorPage<Tag>> {
  return request<CursorPage<Tag>>(
    withQuery('/tags', { q: params.q, cursor: params.cursor, limit: params.limit }),
  )
}
