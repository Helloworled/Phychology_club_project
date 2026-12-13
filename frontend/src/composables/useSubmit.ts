import { computed, ref } from 'vue'
import { ApiError, toApiError, userMessageFor } from '@/api/errors'

export type SubmitResult<T> = { ok: true; value: T } | { ok: false; error: ApiError }

export function useSubmit() {
  const pending = ref(false)
  const error = ref<ApiError | null>(null)

  const message = computed(() => (error.value ? userMessageFor(error.value) : ''))
  const fieldErrors = computed(() => error.value?.fieldErrors ?? [])

  function fieldError(field: string): string | undefined {
    return error.value?.fieldError(field)
  }

  function clearError(): void {
    error.value = null
  }

  function setError(cause: unknown): void {
    error.value = toApiError(cause)
  }

  async function submit<T>(action: () => Promise<T>): Promise<SubmitResult<T>> {
    if (pending.value) {
      return {
        ok: false,
        error: new ApiError({ status: 0, code: 'PENDING', message: 'Request in progress.' }),
      }
    }
    pending.value = true
    error.value = null
    try {
      const value = await action()
      return { ok: true, value }
    } catch (cause) {
      const apiError = toApiError(cause)
      error.value = apiError
      return { ok: false, error: apiError }
    } finally {
      pending.value = false
    }
  }

  return { pending, error, message, fieldErrors, fieldError, clearError, setError, submit }
}
