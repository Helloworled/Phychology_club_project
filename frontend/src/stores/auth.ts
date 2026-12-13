import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as authApi from '@/api/auth'
import { getMe } from '@/api/users'
import { refreshAccessToken } from '@/api/client'
import { ApiError, getLoginSelection } from '@/api/errors'
import type { AccountType, LoginSelection, User } from '@/api/types'

export type AuthStatus = 'unknown' | 'authenticated' | 'anonymous'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const status = ref<AuthStatus>('unknown')
  const bootstrapped = ref(false)
  const pendingSelection = ref<LoginSelection | null>(null)
  let bootstrapPromise: Promise<void> | null = null

  const isAuthenticated = computed(() => status.value === 'authenticated' && user.value !== null)
  const isAdmin = computed(
    () => user.value?.accountType === 'admin' || user.value?.accountType === 'dev',
  )
  const isDev = computed(() => user.value?.accountType === 'dev')
  const canUseNotifications = computed(() => isAuthenticated.value && !isDev.value)
  const displayName = computed(() => user.value?.username ?? '')

  function setUser(next: User): void {
    user.value = next
    status.value = 'authenticated'
    bootstrapped.value = true
    pendingSelection.value = null
  }

  function clearSession(): void {
    user.value = null
    status.value = 'anonymous'
    bootstrapped.value = true
    pendingSelection.value = null
  }

  async function runBootstrap(): Promise<void> {
    try {
      // Fast path: the dev account has no refresh token, so calling refresh
      // first would clear its cookies on failure.
      const me = await getMe({ skipRefresh: true })
      setUser(me)
      return
    } catch (cause) {
      if (!(cause instanceof ApiError)) {
        clearSession()
        return
      }
      if (cause.code === 'ACCOUNT_PENDING_DELETION') {
        clearSession()
        return
      }
      if (cause.status !== 401) {
        clearSession()
        return
      }
    }

    const refreshed = await refreshAccessToken()
    if (!refreshed) {
      clearSession()
      return
    }

    try {
      const me = await getMe({ skipRefresh: true })
      setUser(me)
    } catch {
      clearSession()
    }
  }

  async function bootstrap(): Promise<void> {
    if (bootstrapped.value) return
    if (bootstrapPromise) return bootstrapPromise
    bootstrapPromise = runBootstrap().finally(() => {
      bootstrapped.value = true
      bootstrapPromise = null
    })
    return bootstrapPromise
  }

  async function ensureBootstrapped(): Promise<void> {
    if (!bootstrapped.value) await bootstrap()
  }

  async function login(account: string, password: string): Promise<'authenticated' | 'selection'> {
    try {
      const me = await authApi.login(account, password)
      setUser(me)
      return 'authenticated'
    } catch (cause) {
      const selection = getLoginSelection(cause)
      if (selection) {
        pendingSelection.value = {
          selectionToken: selection.selectionToken,
          accounts: selection.accounts.map((entry) => ({
            accountType: entry.accountType as AccountType,
          })),
        }
        return 'selection'
      }
      throw cause
    }
  }

  async function selectAccount(accountType: AccountType): Promise<User> {
    const selection = pendingSelection.value
    if (!selection) {
      throw new ApiError({
        status: 409,
        code: 'INVALID_SELECTION_TOKEN',
        message: 'Account selection expired. Please sign in again.',
      })
    }
    const me = await authApi.loginSelect(selection.selectionToken, accountType)
    setUser(me)
    return me
  }

  function cancelSelection(): void {
    pendingSelection.value = null
  }

  async function logout(): Promise<void> {
    try {
      await authApi.logout()
    } catch {
      // Always clear local state, even if the request fails.
    } finally {
      clearSession()
    }
  }

  return {
    user,
    status,
    bootstrapped,
    pendingSelection,
    isAuthenticated,
    isAdmin,
    isDev,
    canUseNotifications,
    displayName,
    bootstrap,
    ensureBootstrapped,
    login,
    selectAccount,
    cancelSelection,
    logout,
    clearSession,
    setUser,
  }
})
