<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { listReportReasons, createReport } from '@/api/reports'
import type { ReportReason, ReportTargetType } from '@/api/types'
import { useSubmit } from '@/composables/useSubmit'
import ErrorNotice from './ErrorNotice.vue'

const props = defineProps<{
  open: boolean
  targetType: ReportTargetType
  targetId: string
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  submitted: []
}>()

const reasons = ref<ReportReason[]>([])
const reasonLoading = ref(false)
const reasonError = ref<unknown>(null)
const reasonCode = ref('')
const details = ref('')
const { pending, error, submit, clearError } = useSubmit()

const selectedReason = computed(() =>
  reasons.value.find((reason) => reason.code === reasonCode.value),
)

async function loadReasons(): Promise<void> {
  reasonLoading.value = true
  reasonError.value = null
  try {
    reasons.value = await listReportReasons()
  } catch (cause) {
    reasonError.value = cause
  } finally {
    reasonLoading.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reasonCode.value = ''
    details.value = ''
    clearError()
    void loadReasons()
  },
)

async function onSubmit(): Promise<void> {
  if (!reasonCode.value) return
  const result = await submit(() =>
    createReport({
      targetType: props.targetType,
      targetId: props.targetId,
      reasonCode: reasonCode.value,
      details: details.value.trim() || undefined,
    }),
  )
  if (result.ok) {
    toast.success('Report submitted. Thank you for helping keep the community safe.')
    emit('submitted')
    emit('update:open', false)
  }
}
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" />
      <DialogContent
        class="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-line bg-surface p-5 shadow-xl focus:outline-none"
      >
        <DialogTitle class="text-base font-semibold">Report content</DialogTitle>
        <DialogDescription class="mt-1.5 text-sm text-muted">
          Reports are reviewed by moderators. The person you report will not see your identity.
        </DialogDescription>

        <form class="mt-4 space-y-4" @submit.prevent="onSubmit">
          <div v-if="reasonLoading" class="text-sm text-muted" role="status">Loading reasons…</div>
          <ErrorNotice v-else-if="reasonError" :error="reasonError">
            <button type="button" class="link text-xs" @click="loadReasons">Retry</button>
          </ErrorNotice>

          <div v-else>
            <label for="report-reason" class="field-label">Reason</label>
            <select id="report-reason" v-model="reasonCode" class="input" required>
              <option value="" disabled>Select a reason</option>
              <option v-for="reason in reasons" :key="reason.code" :value="reason.code">
                {{ reason.displayName }}
              </option>
            </select>
            <p v-if="selectedReason?.description" class="field-hint">
              {{ selectedReason.description }}
            </p>
          </div>

          <div>
            <label for="report-details" class="field-label">
              Additional details <span class="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="report-details"
              v-model="details"
              class="input min-h-[96px] resize-y"
              maxlength="2000"
              placeholder="Anything else moderators should know?"
            />
            <p class="field-hint">{{ details.length }}/2000</p>
          </div>

          <ErrorNotice v-if="error" :error="error" />

          <div class="flex justify-end gap-2">
            <DialogClose as-child>
              <button type="button" class="btn-secondary" :disabled="pending">Cancel</button>
            </DialogClose>
            <button
              type="submit"
              class="btn-primary"
              :disabled="pending || !reasonCode || reasonLoading"
            >
              {{ pending ? 'Submitting…' : 'Submit report' }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
