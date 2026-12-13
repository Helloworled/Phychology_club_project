<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useIntervalFn } from '@vueuse/core'
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from 'reka-ui'
import { Plus, Waves } from 'lucide-vue-next'
import { listCommentedBottles, listMyBottles, pickBottle } from '@/api/bottles'
import { toApiError, type ApiError } from '@/api/errors'
import type { Bottle, BottlePickFilter, BottlePickResult } from '@/api/types'
import { useCursorList } from '@/composables/useCursorList'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { vAutoAnimate } from '@/directives/autoAnimate'
import BottleCard from '@/components/BottleCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import PaginationMore from '@/components/PaginationMore.vue'

useDocumentTitle('Floating Bottles')

const tab = ref<'pick' | 'mine' | 'commented'>('pick')

const pickFilter = ref<BottlePickFilter>('all')
const pickResult = ref<BottlePickResult | null>(null)
const pickEmpty = ref(false)
const pickPending = ref(false)
const pickError = ref<ApiError | null>(null)
const cooldown = ref(0)

const pickFilters: { value: BottlePickFilter; label: string }[] = [
  { value: 'all', label: 'Any open bottle' },
  { value: 'not_commented', label: 'Bottles I haven’t commented on' },
  { value: 'commented', label: 'Bottles I’ve commented on' },
]

const { resume } = useIntervalFn(
  () => {
    if (cooldown.value > 0) cooldown.value -= 1
  },
  1000,
  { immediate: false },
)

function startCooldown(seconds: number): void {
  cooldown.value = Math.max(1, Math.round(seconds))
  resume()
}

const mine = useCursorList<Bottle>((cursor) => listMyBottles({ cursor, limit: 20 }))
const commented = useCursorList<Bottle>((cursor) => listCommentedBottles({ cursor, limit: 20 }))
const loaded = ref({ mine: false, commented: false })

watch(tab, (value) => {
  if (value === 'mine' && !loaded.value.mine) {
    loaded.value.mine = true
    void mine.reset()
  }
  if (value === 'commented' && !loaded.value.commented) {
    loaded.value.commented = true
    void commented.reset()
  }
})

const pickDisabled = computed(() => pickPending.value || cooldown.value > 0)

async function onPick(): Promise<void> {
  if (pickDisabled.value) return
  pickPending.value = true
  pickError.value = null
  pickEmpty.value = false
  pickResult.value = null
  try {
    const result = await pickBottle(pickFilter.value)
    pickResult.value = result
    pickEmpty.value = result === null
  } catch (cause) {
    pickError.value = toApiError(cause)
    if (pickError.value.status === 429 && pickError.value.retryAfter !== null) {
      startCooldown(pickError.value.retryAfter)
    }
  } finally {
    pickPending.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">Floating Bottles</h1>
        <p class="mt-1 text-sm text-muted">
          Release a note, or pick one up from the current. No names, no pressure.
        </p>
      </div>
      <RouterLink :to="{ name: 'bottle-new' }" class="btn-primary gap-1.5">
        <Plus :size="16" aria-hidden="true" /> Release a bottle
      </RouterLink>
    </div>

    <TabsRoot v-model="tab" class="mt-5">
      <TabsList class="flex flex-wrap gap-1 border-b border-line pb-2" aria-label="Bottle sections">
        <TabsTrigger
          value="pick"
          class="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink data-[state=active]:bg-accent-soft data-[state=active]:text-accent-strong"
        >
          Pick a bottle
        </TabsTrigger>
        <TabsTrigger
          value="mine"
          class="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink data-[state=active]:bg-accent-soft data-[state=active]:text-accent-strong"
        >
          My bottles
        </TabsTrigger>
        <TabsTrigger
          value="commented"
          class="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink data-[state=active]:bg-accent-soft data-[state=active]:text-accent-strong"
        >
          Commented
        </TabsTrigger>
      </TabsList>

      <TabsContent value="pick" class="mt-4 focus:outline-none">
        <div class="card p-4">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div class="flex-1">
              <label for="pick-filter" class="field-label">Filter</label>
              <select id="pick-filter" v-model="pickFilter" class="input" :disabled="pickPending">
                <option v-for="option in pickFilters" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
            </div>
            <button
              type="button"
              class="btn-primary gap-1.5"
              :disabled="pickDisabled"
              @click="onPick"
            >
              <Waves :size="16" aria-hidden="true" />
              <span v-if="cooldown > 0">Wait {{ cooldown }}s</span>
              <span v-else>{{ pickPending ? 'Reaching…' : 'Pick a bottle' }}</span>
            </button>
          </div>
        </div>

        <ErrorNotice v-if="pickError" class="mt-3" :error="pickError" />

        <EmptyState
          v-if="pickEmpty"
          class="mt-3"
          title="No bottle available right now"
          description="Every bottle may be closed, or the current is quiet. Try again in a little while."
        >
          <template #icon><Waves :size="18" aria-hidden="true" /></template>
        </EmptyState>

        <div v-if="pickResult" class="mt-3 space-y-2">
          <BottleCard :bottle="pickResult.bottle" />
          <p class="text-xs text-muted">
            {{ pickResult.remainingPickups }} counted
            {{ pickResult.remainingPickups === 1 ? 'pickup' : 'pickups' }} remaining today.
            <span v-if="!pickResult.countedTowardLimit">
              This bottle was full, so this pickup did not count toward your limit.
            </span>
          </p>
        </div>
      </TabsContent>

      <TabsContent value="mine" class="mt-4 focus:outline-none">
        <LoadingState v-if="mine.loading.value && mine.items.value.length === 0" :rows="2" />
        <ErrorNotice v-else-if="mine.error.value" :error="mine.error.value">
          <button type="button" class="link text-xs" @click="mine.reset()">Retry</button>
        </ErrorNotice>
        <EmptyState
          v-else-if="mine.items.value.length === 0"
          title="You haven’t released a bottle yet"
          description="Write a short note and set how long it stays open."
        >
          <template #icon><Waves :size="18" aria-hidden="true" /></template>
          <RouterLink :to="{ name: 'bottle-new' }" class="btn-primary">Release a bottle</RouterLink>
        </EmptyState>
        <div v-else v-auto-animate class="space-y-3">
          <BottleCard v-for="bottle in mine.items.value" :key="bottle.id" :bottle="bottle" />
        </div>
        <PaginationMore
          v-if="mine.items.value.length > 0"
          :has-more="mine.hasMore.value"
          :loading="mine.loading.value"
          @load="mine.load()"
        />
      </TabsContent>

      <TabsContent value="commented" class="mt-4 focus:outline-none">
        <LoadingState
          v-if="commented.loading.value && commented.items.value.length === 0"
          :rows="2"
        />
        <ErrorNotice v-else-if="commented.error.value" :error="commented.error.value">
          <button type="button" class="link text-xs" @click="commented.reset()">Retry</button>
        </ErrorNotice>
        <EmptyState
          v-else-if="commented.items.value.length === 0"
          title="No commented bottles"
          description="Bottles you comment on will appear here, even after they close."
        />
        <div v-else v-auto-animate class="space-y-3">
          <BottleCard v-for="bottle in commented.items.value" :key="bottle.id" :bottle="bottle" />
        </div>
        <PaginationMore
          v-if="commented.items.value.length > 0"
          :has-more="commented.hasMore.value"
          :loading="commented.loading.value"
          @load="commented.load()"
        />
      </TabsContent>
    </TabsRoot>
  </div>
</template>
