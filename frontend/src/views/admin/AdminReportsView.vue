<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { Flag } from 'lucide-vue-next'
import { listReports } from '@/api/admin'
import type { AdminReport, ReportStatus, ReportTargetType } from '@/api/types'
import { useCursorList } from '@/composables/useCursorList'
import { formatDate, reportStatusLabel } from '@/utils/format'
import EmptyState from '@/components/EmptyState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ErrorNotice from '@/components/ErrorNotice.vue'
import PaginationMore from '@/components/PaginationMore.vue'

const status = ref<'all' | ReportStatus>('open')
const targetType = ref<'all' | ReportTargetType>('all')

const targetTypes: { value: 'all' | ReportTargetType; label: string }[] = [
  { value: 'all', label: 'All targets' },
  { value: 'tree_hollow_post', label: 'Tree Hollow post' },
  { value: 'tree_hollow_comment', label: 'Tree Hollow comment' },
  { value: 'bottle', label: 'Bottle' },
  { value: 'bottle_comment', label: 'Bottle comment' },
]

const list = useCursorList<AdminReport>((cursor) =>
  listReports({
    status: status.value === 'all' ? undefined : status.value,
    targetType: targetType.value === 'all' ? undefined : targetType.value,
    cursor,
    limit: 20,
  }),
)

onMounted(() => {
  void list.load(true)
})

watch(status, () => {
  void list.reset()
})
watch(targetType, () => {
  void list.reset()
})

function statusClass(value: ReportStatus): string {
  if (value === 'dismissed') return 'bg-surface-2 text-muted'
  if (value === 'resolved') return 'bg-success-soft text-success'
  return 'bg-warning-soft text-warning'
}
</script>

<template>
  <div>
    <div>
      <h2 class="text-lg font-semibold tracking-tight">Reports</h2>
      <p class="mt-1 text-sm text-muted">Reporter identity is never shown.</p>
    </div>

    <div class="card mt-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
      <div>
        <label for="report-status" class="field-label">Status</label>
        <select id="report-status" v-model="status" class="input min-w-36">
          <option value="all">All statuses</option>
          <option value="open">Open</option>
          <option value="dismissed">Dismissed</option>
          <option value="resolved">Resolved</option>
        </select>
      </div>
      <div>
        <label for="report-target-type" class="field-label">Target type</label>
        <select id="report-target-type" v-model="targetType" class="input min-w-52">
          <option v-for="option in targetTypes" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </div>
    </div>

    <div class="mt-4">
      <LoadingState v-if="list.loading.value && list.items.value.length === 0" :rows="3" />
      <ErrorNotice v-else-if="list.error.value" :error="list.error.value">
        <button type="button" class="link text-xs" @click="list.reset()">Retry</button>
      </ErrorNotice>
      <EmptyState
        v-else-if="list.items.value.length === 0"
        title="No reports"
        description="The moderation queue is clear for this filter."
      >
        <template #icon><Flag :size="18" aria-hidden="true" /></template>
      </EmptyState>

      <div v-else class="overflow-x-auto">
        <table class="table-base card overflow-hidden">
          <thead>
            <tr>
              <th>Created</th>
              <th>Target</th>
              <th>Reason</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="report in list.items.value" :key="report.id">
              <td class="whitespace-nowrap text-muted">{{ formatDate(report.createdAt) }}</td>
              <td>
                <span class="block text-sm">{{ report.targetType.replaceAll('_', ' ') }}</span>
                <span class="font-mono text-xs text-muted">{{ report.targetId }}</span>
              </td>
              <td>{{ report.reason.displayName }}</td>
              <td>
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-medium"
                  :class="statusClass(report.status)"
                >
                  {{ reportStatusLabel(report.status) }}
                </span>
              </td>
              <td class="text-right">
                <RouterLink
                  :to="{ name: 'admin-report-detail', params: { reportId: report.id } }"
                  class="btn-secondary btn-sm"
                >
                  Open
                </RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <PaginationMore
        v-if="list.items.value.length > 0"
        :has-more="list.hasMore.value"
        :loading="list.loading.value"
        @load="list.load()"
      />
    </div>
  </div>
</template>
