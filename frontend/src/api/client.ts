import { ApiError, toApiError } from './errors'

const rawBase = import.meta.env.VITE_API_BASE_URL ?? '/v1'

/** Base URL without a trailing slash. Never contains a trailing `/`. */
export const apiBaseUrl = rawBase.replace(/\/+$/, '')

export type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  /** Skip the automatic refresh-and-retry flow (used for bootstrap and auth calls). */
  skipRefresh?: boolean
}

export type AuthFailureReason = 'expired' | 'pending'

let authFailureHandler: ((reason: AuthFailureReason) => void) | null = null

/** Register global handling for a lost or unusable session. */
export function setAuthFailureHandler(handler: ((reason: AuthFailureReason) => void) | null): void {
  authFailureHandler = handler
}

function notifyAuthFailure(reason: AuthFailureReason): void {
  authFailureHandler?.(reason)
}

function isAuthEndpoint(path: string): boolean {
  return path.startsWith('/auth/')
}

function buildUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${apiBaseUrl}${normalized}`
}

function doFetch(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined && init.body !== null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(buildUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  })
}

/** Serialize query params: repeated arrays, booleans as true/false, empty values omitted. */
export function buildQuery(params: Record<string, QueryValue | QueryValue[]>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null || item === '') continue
        search.append(key, String(item))
      }
      continue
    }
    if (value === '') continue
    search.set(key, String(value))
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}

export function withQuery(path: string, params: Record<string, QueryValue | QueryValue[]>): string {
  return `${path}${buildQuery(params)}`
}

interface ParsedOk {
  ok: true
  value: unknown
}

interface ParsedError {
  ok: false
  error: ApiError
}

function parseRetryAfter(response: Response): number | null {
  const header = response.headers.get('Retry-After')
  if (!header) return null
  const parsed = Number.parseInt(header, 10)
  return Number.isFinite(parsed) ? parsed : null
}

async function parseResponse(response: Response): Promise<ParsedOk | ParsedError> {
  if (response.status === 204 || response.status === 205) {
    return { ok: true, value: undefined }
  }

  const text = await response.text()
  let data: unknown = undefined
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = text
    }
  }

  if (response.ok) {
    return { ok: true, value: data }
  }

  let code = `HTTP_${response.status}`
  let message = response.statusText || 'Request failed.'
  let details: unknown

  if (data && typeof data === 'object' && 'error' in data) {
    const envelope = (data as { error?: unknown }).error
    if (envelope && typeof envelope === 'object') {
      const record = envelope as Record<string, unknown>
      if (typeof record.code === 'string' && record.code) code = record.code
      if (typeof record.message === 'string' && record.message) message = record.message
      details = record.details
    }
  }

  return {
    ok: false,
    error: new ApiError({
      status: response.status,
      code,
      message,
      details,
      retryAfter: parseRetryAfter(response),
    }),
  }
}

let refreshPromise: Promise<boolean> | null = null

/**
 * Single-flight refresh. Concurrent 401s share one refresh request.
 * Returns true when the access cookie was restored.
 */
export function refreshAccessToken(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await doFetch('/auth/refresh', { method: 'POST' })
        return response.ok || response.status === 204
      } catch {
        return false
      }
    })().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<T> {
  let response: Response
  try {
    response = await doFetch(path, init)
  } catch (error) {
    if (isAbortError(error)) throw error
    throw toApiError(error)
  }

  if (response.status === 401 && !options.skipRefresh && !isAuthEndpoint(path)) {
    const refreshed = await refreshAccessToken()
    if (refreshed) {
      try {
        response = await doFetch(path, init)
      } catch (error) {
        if (isAbortError(error)) throw error
        throw toApiError(error)
      }
    } else {
      notifyAuthFailure('expired')
    }
  }

  const parsed = await parseResponse(response)
  if (parsed.ok) {
    return parsed.value as T
  }

  if (parsed.error.code === 'ACCOUNT_PENDING_DELETION') {
    notifyAuthFailure('pending')
  }
  if (parsed.error.code === 'CSRF_REJECTED' && import.meta.env.DEV) {
    console.error(
      '[api] CSRF_REJECTED: the browser Origin does not match the backend allowlist. ' +
        'Set backend APP_ORIGIN/ALLOWED_ORIGINS to include this app origin.',
    )
  }
  throw parsed.error
}
