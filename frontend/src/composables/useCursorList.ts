import { computed, ref, type Ref } from 'vue'
import type { CursorPage } from '@/api/types'
import { ApiError, toApiError } from '@/api/errors'

export type CursorFetcher<T> = (cursor: string | null) => Promise<CursorPage<T>>

export function useCursorList<T>(fetcher: CursorFetcher<T>, options: { limit?: number } = {}) {
  const items = ref([]) as Ref<T[]>
  const nextCursor = ref<string | null>(null)
  const loading = ref(false)
  const error = ref<ApiError | null>(null)
  const hasMore = computed(() => nextCursor.value !== null)
  let requestId = 0

  async function load(reset = false): Promise<void> {
    if (loading.value) return
    const id = ++requestId
    loading.value = true
    error.value = null
    try {
      const page = await fetcher(reset ? null : nextCursor.value)
      if (id !== requestId) return
      items.value = reset ? page.items : [...items.value, ...page.items]
      nextCursor.value = page.nextCursor
    } catch (cause) {
      if (id === requestId) error.value = toApiError(cause)
    } finally {
      if (id === requestId) loading.value = false
    }
  }

  async function reset(): Promise<void> {
    requestId += 1
    loading.value = false
    items.value = []
    nextCursor.value = null
    error.value = null
    await load(true)
  }

  function clear(): void {
    requestId += 1
    loading.value = false
    items.value = []
    nextCursor.value = null
    error.value = null
  }

  /** Remove one item locally after a delete without a full refetch. */
  function remove(predicate: (item: T) => boolean): void {
    items.value = items.value.filter((item) => !predicate(item))
  }

  return {
    items,
    nextCursor,
    loading,
    error,
    hasMore,
    limit: options.limit,
    load,
    reset,
    clear,
    remove,
  }
}
