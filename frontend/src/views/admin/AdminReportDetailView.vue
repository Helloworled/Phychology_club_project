<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { toast } from 'vue-sonner'
import { Ban, Trash2, XCircle } from 'lucide-vue-next'
import { getReport, handleReport } from '@/api/admin'
import type { AdminReport, AdminReportActionPayload } from '@/api/types'
import { useSubmit } from '@/composables/useSubmit'
import { useDocumentTitle } from '@/composables/useDocumentTitle'
import { formatDateTime, reportStatusLabel } from '@/utils/format'
import MarkdownBody from '@/components/MarkdownBody.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import LoadingState from '@/components/LoadingState.vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import FormField from '@/components/FormField.vue'

const route = useRoute()

const reportId = computed(() => String(route.params.reportId ?? ''))
const report = ref<AdminReport | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)
const actionForm = useSubmit()

const pendingAction = ref<'dismiss' | 'delete_content' | 'ban_author' | null>(null)
const banReason = ref('')
const banExpiresAt = ref('')

useDocumentTitle('Report')

const targetBody = computed(() => {
  if (!report.value?.target) return null
  const body = report.value.target.body
  return typeof body === 'string' ? body : null
})

const targetTitle = computed(() => {
  if (!report.value?.target) return null
  const title = report.value.target.title
  return typeof title === 'string' ? title : null
})

const targetJson = computed(() => {
  if (!report.value?.target) return null
  try {
    return JSON.stringify(report.value.target, null, 2)
  } catch {
    return null
  }
})

const isOpen = computed(() => report.value?.status === 'open')

const targetAuthorUsername = computed(() => {
  const target = report.value?.target
  if (!target) return ''
  const nickname = target.authorNickname
  return typeof nickname === 'string' ? nickname : ''
})

function authorTarget(userId: string) {
  return {
    name: 'admin-user-detail',
    params: { userId },
    query: targetAuthorUsername.value ? { username: targetAuthorUsername.value } : {},
  }
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    report.value = await getReport(reportId.value)
  } catch (cause) {
    loadError.value = cause
  } finally {
    loading.value = false
  }
}

onMounted(load)

function toIso(value: string): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function openAction(action: 'dismiss' | 'delete_content' | 'ban_author'): void {
  actionForm.clearError()
  pendingAction.value = action
}

function onActionDialogOpen(open: boolean): void {
  if (!open) pendingAction.value = null
}

async function onConfirmAction(): Promise<void> {
  if (!pendingAction.value) return
  const payload: AdminReportActionPayload = { action: pendingAction.value }
  if (pendingAction.value === 'ban_author') {
    payload.banReason = banReason.value.trim() || null
    payload.banExpiresAt = toIso(banExpiresAt.value)
  }
  const result = await actionForm.submit(() => handleReport(reportId.value, payload))
  if (!result.ok) return
  toast.success('Report updated.')
  pendingAction.value = null
  banReason.value = ''
  banExpiresAt.value = ''
  await load()
}
</script>

<template>
  <div>
    <RouterLink :to="{ name: 'admin-reports' }" class="text-xs text-muted hover:text-ink">
      ← Back to reports
    </RouterLink>

    <LoadingState v-if="loading" class="mt-4" :rows="2" />
    <ErrorNotice v-else-if="loadError" class="mt-4" :error="loadError">
      <button type="button" class="link text-xs" @click="load">Retry</button>
    </ErrorNotice>

    <template v-else-if="report">
      <div class="card mt-4 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-lg font-semibold tracking-tight">
            {{ report.reason.displayName }}
          </h2>
          <span class="chip">{{ reportStatusLabel(report.status) }}</span>
        </div>
        <dl class="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs text-muted">Target</dt>
            <dd class="mt-0.5">{{ report.targetType.replaceAll('_', ' ') }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted">Created</dt>
            <dd class="mt-0.5">{{ formatDateTime(report.createdAt) }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted">Target ID</dt>
            <dd class="mt-0.5 font-mono text-xs break-all">{{ report.targetId }}</dd>
          </div>
          <div>
            <dt class="text-xs text-muted">Target author</dt>
            <dd class="mt-0.5">
              <RouterLink
                v-if="report.targetAuthorId"
                :to="authorTarget(report.targetAuthorId)"
                class="link font-mono text-xs break-all"
              >
                {{ report.targetAuthorId }}
              </RouterLink>
              <span v-else class="text-muted">None (orphaned content)</span>
            </dd>
          </div>
          <div v-if="report.handledAt">
            <dt class="text-xs text-muted">Handled at</dt>
            <dd class="mt-0.5">{{ formatDateTime(report.handledAt) }}</dd>
          </div>
          <div v-if="report.resolution">
            <dt class="text-xs text-muted">Resolution</dt>
            <dd class="mt-0.5">{{ report.resolution.replaceAll('_', ' ') }}</dd>
          </div>
        </dl>
        <div v-if="report.details" class="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-sm">
          <p class="text-xs font-medium text-muted">Reporter details</p>
          <p class="mt-1 whitespace-pre-wrap">{{ report.details }}</p>
        </div>
      </div>

      <section class="card mt-4 p-4" aria-labelledby="report-target-heading">
        <h3 id="report-target-heading" class="text-sm font-semibold">Reported content</h3>
        <template v-if="report.target">
          <h4 v-if="targetTitle" class="mt-2 text-sm font-medium">{{ targetTitle }}</h4>
          <div v-if="targetBody" class="mt-2">
            <MarkdownBody :source="targetBody" />
          </div>
          <pre
            v-else-if="targetJson"
            class="mt-2 overflow-x-auto rounded-lg bg-surface-2 p-3 text-xs"
            >{{ targetJson }}</pre>
        </template>
        <p v-else class="mt-2 text-sm text-muted">The target content is no longer available.</p>
      </section>

      <section v-if="isOpen" class="card mt-4 p-4" aria-labelledby="report-actions-heading">
        <h3 id="report-actions-heading" class="text-sm font-semibold">Actions</h3>
        <div class="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            class="btn-secondary gap-1.5"
            :disabled="actionForm.pending.value"
            @click="openAction('dismiss')"
          >
            <XCircle :size="15" aria-hidden="true" /> Dismiss
          </button>
          <button
            type="button"
            class="btn-danger gap-1.5"
            :disabled="actionForm.pending.value"
            @click="openAction('delete_content')"
          >
            <Trash2 :size="15" aria-hidden="true" /> Delete content
          </button>
          <button
            type="button"
            class="btn-danger gap-1.5"
            :disabled="actionForm.pending.value"
            @click="openAction('ban_author')"
          >
            <Ban :size="15" aria-hidden="true" /> Ban author
          </button>
        </div>
        <ErrorNotice v-if="actionForm.error.value" class="mt-3" :error="actionForm.error.value" />
      </section>
      <p v-else class="mt-4 text-sm text-muted">This report has already been handled.</p>

      <ConfirmDialog
        :open="pendingAction === 'dismiss'"
        title="Dismiss this report?"
        description="The report is marked dismissed. The reported content stays visible."
        confirm-label="Dismiss report"
        :pending="actionForm.pending.value"
        @update:open="onActionDialogOpen"
        @confirm="onConfirmAction"
      />

      <ConfirmDialog
        :open="pendingAction === 'delete_content'"
        title="Delete the reported content?"
        description="The content is soft-deleted, matching the user-facing delete behavior. The report is resolved."
        confirm-label="Delete content"
        :danger="true"
        :pending="actionForm.pending.value"
        @update:open="onActionDialogOpen"
        @confirm="onConfirmAction"
      />

      <ConfirmDialog
        :open="pendingAction === 'ban_author'"
        title="Ban the target author?"
        confirm-label="Ban author"
        cancel-label="Cancel"
        :danger="true"
        :pending="actionForm.pending.value"
        @update:open="onActionDialogOpen"
        @confirm="onConfirmAction"
      >
        <p>
          The report is resolved as author banned. Expiry is optional; leave empty for permanent.
        </p>
        <div class="mt-3 space-y-2">
          <FormField label="Ban reason" for-id="ban-author-reason">
            <input
              id="ban-author-reason"
              v-model="banReason"
              type="text"
              maxlength="500"
              class="input"
            />
          </FormField>
          <FormField label="Expires at" for-id="ban-author-expiry" hint="Optional.">
            <input
              id="ban-author-expiry"
              v-model="banExpiresAt"
              type="datetime-local"
              class="input"
            />
          </FormField>
          <ErrorNotice v-if="actionForm.error.value" :error="actionForm.error.value" />
        </div>
      </ConfirmDialog>
    </template>
  </div>
</template>
