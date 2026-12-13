<script setup lang="ts">
withDefaults(
  defineProps<{
    label?: string
    forId?: string
    hint?: string
    error?: string
    required?: boolean
  }>(),
  { label: '', forId: undefined, hint: '', error: '', required: false },
)
</script>

<template>
  <div>
    <label v-if="label" :for="forId" class="field-label">
      {{ label }}
      <span v-if="required" class="text-danger" aria-hidden="true">*</span>
    </label>
    <slot />
    <p v-if="hint && !error" class="field-hint">{{ hint }}</p>
    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
  </div>
</template>
