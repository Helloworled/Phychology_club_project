import { request } from './client'
import type { DeletionRequest, User } from './types'

export function getMe(options: { skipRefresh?: boolean } = {}): Promise<User> {
  return request<User>('/users/me', {}, { skipRefresh: options.skipRefresh })
}

export function requestDeletion(keepPosts: boolean): Promise<DeletionRequest> {
  return request<DeletionRequest>('/users/me/deletion-request', {
    method: 'POST',
    body: JSON.stringify({ keepPosts }),
  })
}
