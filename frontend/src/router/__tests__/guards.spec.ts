import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { User } from '@/api/types'

vi.mock('nprogress', () => ({
  default: {
    configure: vi.fn<() => void>(),
    start: vi.fn<() => void>(),
    done: vi.fn<() => void>(),
  },
}))
vi.mock('@/api/users', () => ({ getMe: vi.fn<() => Promise<unknown>>() }))
vi.mock('@/api/auth', () => ({
  login: vi.fn<() => Promise<unknown>>(),
  loginSelect: vi.fn<() => Promise<unknown>>(),
  logout: vi.fn<() => Promise<unknown>>(),
  refresh: vi.fn<() => Promise<unknown>>(),
}))
vi.mock('@/api/client', () => ({ refreshAccessToken: vi.fn<() => Promise<unknown>>() }))

import { setupGuards } from '../guards'
import { useAuthStore } from '@/stores/auth'

const Dummy = defineComponent({ render: () => null })

const regularUser: User = {
  id: 'regular-1',
  username: 'regular',
  email: 'regular@example.com',
  emailVerified: true,
  accountType: 'regular',
  createdAt: '2026-01-01T00:00:00Z',
}

const adminUser: User = { ...regularUser, id: 'admin-1', username: 'admin', accountType: 'admin' }

function buildRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: Dummy },
      { path: '/login', name: 'login', component: Dummy, meta: { guestOnly: true } },
      { path: '/secret', name: 'secret', component: Dummy, meta: { requiresAuth: true } },
      { path: '/admin', name: 'admin', component: Dummy, meta: { requiresAdmin: true } },
      { path: '/forbidden', name: 'forbidden', component: Dummy },
    ],
  })
  setupGuards(router)
  return router
}

describe('router guards', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('redirects anonymous users to login with the original path', async () => {
    const auth = useAuthStore()
    auth.clearSession()
    const router = buildRouter()

    await router.push('/secret')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/secret')
  })

  it('redirects authenticated users away from guest-only pages', async () => {
    const auth = useAuthStore()
    auth.setUser(regularUser)
    const router = buildRouter()

    await router.push('/login')

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('honors a validated internal redirect after login', async () => {
    const auth = useAuthStore()
    auth.setUser(regularUser)
    const router = buildRouter()

    await router.push('/login?redirect=/secret')

    expect(router.currentRoute.value.name).toBe('secret')
  })

  it('rejects external redirect targets', async () => {
    const auth = useAuthStore()
    auth.setUser(regularUser)
    const router = buildRouter()

    await router.push('/login?redirect=https://evil.example')

    expect(router.currentRoute.value.name).toBe('home')
  })

  it('blocks non-admins from admin routes', async () => {
    const auth = useAuthStore()
    auth.setUser(regularUser)
    const router = buildRouter()

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('forbidden')
  })

  it('allows admins into admin routes', async () => {
    const auth = useAuthStore()
    auth.setUser(adminUser)
    const router = buildRouter()

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('admin')
  })
})
