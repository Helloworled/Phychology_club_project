import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { User } from '@/api/types'
import { ApiError } from '@/api/errors'

vi.mock('@/api/users', () => ({ getMe: vi.fn<() => Promise<unknown>>() }))
vi.mock('@/api/auth', () => ({
  login: vi.fn<() => Promise<unknown>>(),
  loginSelect: vi.fn<() => Promise<unknown>>(),
  logout: vi.fn<() => Promise<unknown>>(),
  refresh: vi.fn<() => Promise<unknown>>(),
}))
vi.mock('@/api/client', () => ({ refreshAccessToken: vi.fn<() => Promise<unknown>>() }))

import { getMe } from '@/api/users'
import * as authApi from '@/api/auth'
import { refreshAccessToken } from '@/api/client'
import { useAuthStore } from '../auth'

const user: User = {
  id: 'user-1',
  username: 'tester',
  email: 'tester@example.com',
  emailVerified: true,
  accountType: 'regular',
  createdAt: '2026-01-01T00:00:00Z',
}

const unauthorized = () =>
  new ApiError({ status: 401, code: 'UNAUTHORIZED', message: 'No session.' })

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(refreshAccessToken).mockResolvedValue(false)
  })

  it('bootstraps through GET /users/me without refreshing', async () => {
    vi.mocked(getMe).mockResolvedValue(user)
    const auth = useAuthStore()

    await auth.bootstrap()

    expect(auth.isAuthenticated).toBe(true)
    expect(auth.bootstrapped).toBe(true)
    expect(refreshAccessToken).not.toHaveBeenCalled()
  })

  it('refreshes when the fast path returns 401 and then retries /users/me', async () => {
    vi.mocked(getMe).mockRejectedValueOnce(unauthorized()).mockResolvedValueOnce(user)
    vi.mocked(refreshAccessToken).mockResolvedValueOnce(true)
    const auth = useAuthStore()

    await auth.bootstrap()

    expect(refreshAccessToken).toHaveBeenCalledTimes(1)
    expect(getMe).toHaveBeenCalledTimes(2)
    expect(auth.isAuthenticated).toBe(true)
  })

  it('becomes anonymous when refresh fails', async () => {
    vi.mocked(getMe).mockRejectedValue(unauthorized())
    const auth = useAuthStore()

    await auth.bootstrap()

    expect(auth.isAuthenticated).toBe(false)
    expect(auth.status).toBe('anonymous')
  })

  it('signs in with a single matching account', async () => {
    vi.mocked(authApi.login).mockResolvedValue(user)
    const auth = useAuthStore()

    const result = await auth.login('tester', 'password1234')

    expect(result).toBe('authenticated')
    expect(auth.user?.username).toBe('tester')
    expect(auth.pendingSelection).toBeNull()
  })

  it('exposes account selection and completes it with the token', async () => {
    vi.mocked(authApi.login).mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'ACCOUNT_SELECTION_REQUIRED',
        message: 'Multiple accounts match.',
        details: {
          selectionToken: 'selection-token',
          accounts: [{ accountType: 'regular' }, { accountType: 'admin' }],
        },
      }),
    )
    vi.mocked(authApi.loginSelect).mockResolvedValue({ ...user, accountType: 'admin' })
    const auth = useAuthStore()

    const result = await auth.login('tester', 'password1234')

    expect(result).toBe('selection')
    expect(auth.pendingSelection?.accounts).toHaveLength(2)

    await auth.selectAccount('admin')
    expect(authApi.loginSelect).toHaveBeenCalledWith('selection-token', 'admin')
    expect(auth.isAdmin).toBe(true)
  })

  it('bubbles invalid credentials to the form', async () => {
    const error = new ApiError({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Incorrect account or password.',
    })
    vi.mocked(authApi.login).mockRejectedValue(error)
    const auth = useAuthStore()

    await expect(auth.login('tester', 'wrong')).rejects.toBe(error)
    expect(auth.isAuthenticated).toBe(false)
  })

  it('clears local state even when logout fails', async () => {
    vi.mocked(authApi.logout).mockRejectedValue(new Error('network down'))
    const auth = useAuthStore()
    auth.setUser(user)

    await auth.logout()

    expect(authApi.logout).toHaveBeenCalledTimes(1)
    expect(auth.user).toBeNull()
    expect(auth.status).toBe('anonymous')
  })
})
