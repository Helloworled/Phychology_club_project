<script setup lang="ts">
import { ref } from 'vue'
import { MilkdownProvider } from '@milkdown/vue'
import MilkdownCore from './MilkdownCore.vue'

withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    ariaLabel?: string
    autofocus?: boolean
    readonly?: boolean
    disabled?: boolean
  }>(),
  {
    placeholder: '',
    ariaLabel: 'Markdown editor',
    autofocus: false,
    readonly: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  error: [error: unknown]
}>()

const coreRef = ref<{ flush?: () => void; focus?: () => void } | null>(null)

function flush(): void {
  coreRef.value?.flush?.()
}

function focus(): void {
  coreRef.value?.focus?.()
}

defineExpose({ flush, focus })
</script>

<template>
  <MilkdownProvider>
    <MilkdownCore
      ref="coreRef"
      :model-value="modelValue"
      :placeholder="placeholder"
      :aria-label="ariaLabel"
      :autofocus="autofocus"
      :readonly="readonly"
      :disabled="disabled"
      @update:model-value="emit('update:modelValue', $event)"
      @error="emit('error', $event)"
    />
  </MilkdownProvider>
</template>
