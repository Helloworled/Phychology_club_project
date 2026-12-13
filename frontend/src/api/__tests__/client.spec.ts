import type { Mock } from 'vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { request, setAuthFailureHandler } from '../client'

interface MockResponseInit {
  status?: number
  body?: unknown
  headers?: Record<string, string>
}

function mockResponse({ status = 200, body, headers = {} }: MockResponseInit = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: new Headers(headers),
    text: async () => {
      if (body === undefined) return ''
      return typeof body === 'string' ? body : JSON.stringify(body)
    },
  } as unknown as Response
}

describe('api client', () => {
  let fetchMock: Mock<typeof fetch>

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    setAuthFailureHandler(null)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setAuthFailureHandler(null)
  })

  it('sends cookies with every request', async () => {
    fetchMock.mockResolvedValue(mockResponse({ body: { ok: true } }))
    const result = await request<{ ok: boolean }>('/users/me')
    expect(result.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(init.credentials).toBe('include')
  })

  it('parses the standard error envelope and field details', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        status: 422,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid input.',
            details: [{ field: 'email', issue: 'Invalid email address.' }],
          },
        },
      }),
    )

    const error = await request('/x').catch((cause: unknown) => cause)
    expect(error).toMatchObject({
      name: 'ApiError',
      status: 422,
      code: 'VALIDATION_ERROR',
    })
    if (!(error instanceof ApiError)) throw new Error('Expected an ApiError')
    expect(error.fieldError('email')).toBe('Invalid email address.')
  })

  it('treats 204 responses as undefined', async () => {
    fetchMock.mockResolvedValue(mockResponse({ status: 204 }))
    await expect(request('/x')).resolves.toBeUndefined()
  })

  it('maps Retry-After to retryAfter seconds', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        status: 429,
        headers: { 'Retry-After': '12' },
        body: { error: { code: 'RATE_LIMITED', message: 'Slow down.' } },
      }),
    )
    const error = await request('/x').catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).retryAfter).toBe(12)
  })

  it('refreshes once on 401 and retries the original request', async () => {
    let userCalls = 0
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/refresh')) return mockResponse({ status: 204 })
      userCalls += 1
      if (userCalls === 1) {
        return mockResponse({
          status: 401,
          body: { error: { code: 'UNAUTHORIZED', message: 'No.' } },
        })
      }
      return mockResponse({ body: { id: 'user-1' } })
    })

    const result = await request<{ id: string }>('/users/me')
    expect(result.id).toBe('user-1')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('coalesces concurrent refreshes into one request', async () => {
    let userCalls = 0
    let refreshCalls = 0
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1
        await new Promise((resolve) => setTimeout(resolve, 5))
        return mockResponse({ status: 204 })
      }
      userCalls += 1
      if (userCalls <= 2) {
        return mockResponse({
          status: 401,
          body: { error: { code: 'UNAUTHORIZED', message: 'No.' } },
        })
      }
      return mockResponse({ body: { ok: true } })
    })

    const [first, second] = await Promise.all([request('/a'), request('/b')])
    expect(first).toEqual({ ok: true })
    expect(second).toEqual({ ok: true })
    expect(refreshCalls).toBe(1)
  })

  it('does not retry in a loop when refresh fails', async () => {
    let sessionFailures = 0
    setAuthFailureHandler(() => {
      sessionFailures += 1
    })
    fetchMock.mockResolvedValue(
      mockResponse({ status: 401, body: { error: { code: 'UNAUTHORIZED', message: 'No.' } } }),
    )

    await expect(request('/users/me')).rejects.toMatchObject({ status: 401 })
    // Original request + one refresh attempt, then stop.
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sessionFailures).toBe(1)
  })

  it('never refreshes for auth endpoints', async () => {
    fetchMock.mockResolvedValue(
      mockResponse({
        status: 401,
        body: { error: { code: 'INVALID_CREDENTIALS', message: 'No.' } },
      }),
    )
    await expect(request('/auth/login', { method: 'POST' })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
