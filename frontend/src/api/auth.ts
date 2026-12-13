import { request } from './client'
import type { AccountType, RegisterPayload, User } from './types'

interface UserResponse {
  user: User
}

export async function register(payload: RegisterPayload): Promise<User> {
  const response = await request<UserResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return response.user
}

export function requestEmailVerification(email: string): Promise<void> {
  return request<void>('/auth/email-verification/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function confirmEmailVerification(email: string, code: string): Promise<void> {
  return request<void>('/auth/email-verification/confirm', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  })
}

export async function login(account: string, password: string): Promise<User> {
  const response = await request<UserResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ account, password }),
  })
  return response.user
}

export async function loginSelect(selectionToken: string, accountType: AccountType): Promise<User> {
  const response = await request<UserResponse>('/auth/login/select', {
    method: 'POST',
    body: JSON.stringify({ selectionToken, accountType }),
  })
  return response.user
}

export function refresh(): Promise<void> {
  return request<void>('/auth/refresh', { method: 'POST' }, { skipRefresh: true })
}

export function logout(): Promise<void> {
  return request<void>('/auth/logout', { method: 'POST' }, { skipRefresh: true })
}

export function requestPasswordReset(email: string): Promise<void> {
  return request<void>('/auth/password-reset/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function confirmPasswordReset(
  email: string,
  code: string,
  newPassword: string,
): Promise<void> {
  return request<void>('/auth/password-reset/confirm', {
    method: 'POST',
    body: JSON.stringify({ email, code, newPassword }),
  })
}
