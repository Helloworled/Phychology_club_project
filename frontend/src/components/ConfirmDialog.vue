<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'

withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    confirmLabel?: string
    cancelLabel?: string
    danger?: boolean
    pending?: boolean
  }>(),
  {
    description: '',
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    danger: false,
    pending: false,
  },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  confirm: []
}>()
</script>

<template>
  <DialogRoot :open="open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px]" />
      <DialogContent
        class="fixed top-1/2 left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-5 shadow-xl focus:outline-none"
      >
        <DialogTitle class="text-base font-semibold">{{ title }}</DialogTitle>
        <DialogDescription :class="description ? 'mt-1.5 text-sm text-muted' : 'sr-only'">
          {{ description || title }}
        </DialogDescription>
        <div v-if="$slots.default" class="mt-1.5 text-sm text-muted">
          <slot />
        </div>
        <div class="mt-5 flex justify-end gap-2">
          <DialogClose as-child>
            <button type="button" class="btn-secondary" :disabled="pending">
              {{ cancelLabel }}
            </button>
          </DialogClose>
          <button
            type="button"
            :class="danger ? 'btn-danger' : 'btn-primary'"
            :disabled="pending"
            @click="emit('confirm')"
          >
            {{ pending ? 'Working…' : confirmLabel }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
