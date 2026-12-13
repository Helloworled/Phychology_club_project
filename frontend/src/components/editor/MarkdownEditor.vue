<script setup lang="ts">
import type { Component } from 'vue'
import { computed, onBeforeUnmount, onErrorCaptured, onMounted, ref, shallowRef, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    minLength?: number
    maxLength?: number
    placeholder?: string
    disabled?: boolean
    autofocus?: boolean
    ariaLabel?: string
    readonly?: boolean
  }>(),
  {
    minLength: 0,
    maxLength: 1000,
    placeholder: '',
    disabled: false,
    autofocus: false,
    ariaLabel: 'Markdown editor',
    readonly: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: string]
  error: [error: unknown]
}>()

const internalValue = ref(props.modelValue)
const inner = shallowRef<Component | null>(null)
const mode = ref<'loading' | 'rich' | 'fallback'>('loading')
const fallbackReason = ref('')
const innerRef = ref<{ flush?: () => void; focus?: () => void } | null>(null)

const length = computed(() => internalValue.value.length)
const remaining = computed(() => props.maxLength - length.value)
const overMax = computed(() => props.maxLength > 0 && length.value > props.maxLength)
const underMin = computed(() => props.minLength > 0 && length.value < props.minLength)

watch(
  () => props.modelValue,
  (value) => {
    if (value !== internalValue.value) internalValue.value = value
  },
)

function onUpdate(value: string): void {
  internalValue.value = value
  emit('update:modelValue', value)
  emit('change', value)
}

function onInput(event: Event): void {
  const target = event.target as HTMLTextAreaElement
  onUpdate(target.value)
}

function useFallback(error: unknown, reason: string): void {
  mode.value = 'fallback'
  fallbackReason.value = reason
  emit('error', error)
  if (import.meta.env.DEV) {
    console.warn('[MarkdownEditor] Falling back to plain Markdown mode:', error)
  }
}

onMounted(async () => {
  try {
    const module = await import('./MilkdownInner.vue')
    inner.value = module.default
    mode.value = 'rich'
  } catch (error) {
    useFallback(error, 'The rich editor failed to load. Plain Markdown mode is active.')
  }
})

onErrorCaptured((error) => {
  if (mode.value === 'rich') {
    useFallback(error, 'The rich editor could not start. Plain Markdown mode is active.')
  }
  return false
})

function flush(): void {
  innerRef.value?.flush?.()
}

function focus(): void {
  if (mode.value === 'rich') {
    innerRef.value?.focus?.()
  } else {
    const textarea = document.querySelector<HTMLTextAreaElement>(
      `[data-markdown-fallback="${props.ariaLabel}"]`,
    )
    textarea?.focus()
  }
}

/**
 * Flush the serialized Markdown during the capture phase so the parent's
 * v-model is current before the form's own submit handler validates it.
 */
function onDocumentSubmit(): void {
  flush()
}

onMounted(() => {
  document.addEventListener('submit', onDocumentSubmit, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('submit', onDocumentSubmit, true)
})

defineExpose({ flush, focus })
</script>

<template>
  <div>
    <div v-if="mode === 'loading'" class="rounded-xl border border-line bg-surface p-4">
      <div class="flex animate-pulse flex-col gap-2" aria-hidden="true">
        <div class="h-3 w-2/3 rounded bg-surface-2" />
        <div class="h-3 w-full rounded bg-surface-2" />
        <div class="h-3 w-5/6 rounded bg-surface-2" />
        <div class="h-3 w-1/2 rounded bg-surface-2" />
      </div>
      <p class="mt-3 text-xs text-muted">Loading editor…</p>
    </div>

    <component
      :is="inner"
      v-else-if="mode === 'rich' && inner"
      ref="innerRef"
      :model-value="internalValue"
      :placeholder="placeholder"
      :aria-label="ariaLabel"
      :autofocus="autofocus"
      :readonly="readonly"
      :disabled="disabled"
      @update:model-value="onUpdate"
      @error="
        (error: unknown) =>
          useFallback(error, 'The rich editor stopped working. Plain Markdown mode is active.')
      "
    />

    <div v-else class="rounded-xl border border-line bg-surface">
      <textarea
        :value="internalValue"
        :placeholder="placeholder"
        :disabled="disabled"
        :readonly="readonly"
        :aria-label="ariaLabel"
        :data-markdown-fallback="ariaLabel"
        class="block min-h-[200px] w-full resize-y rounded-xl bg-transparent px-4 py-3 font-mono text-sm leading-6 text-ink placeholder:text-muted/60 focus:outline-none"
        spellcheck="false"
        @input="onInput"
        @blur="flush"
      />
    </div>

    <p
      v-if="mode === 'fallback' && fallbackReason"
      class="mt-1.5 text-xs text-warning"
      role="status"
    >
      {{ fallbackReason }} Markdown syntax is supported.
    </p>

    <div class="mt-1.5 flex items-center justify-between gap-3 text-xs" aria-live="polite">
      <span v-if="underMin" class="text-warning">
        At least {{ minLength }} characters required ({{ length }} so far).
      </span>
      <span v-else class="text-muted">Markdown supported</span>
      <span :class="overMax ? 'text-danger' : 'text-muted'">
        {{ length }}/{{ maxLength }}
        <template v-if="!overMax"> · {{ remaining }} left</template>
        <span v-if="overMax" class="sr-only">characters, over the limit by {{ -remaining }}</span>
      </span>
    </div>
  </div>
</template>
