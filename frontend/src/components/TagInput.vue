<script setup lang="ts">
import { ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { X } from 'lucide-vue-next'
import { listTags } from '@/api/tags'
import type { Tag } from '@/api/types'

const props = withDefaults(
  defineProps<{
    modelValue: string[]
    max?: number
    disabled?: boolean
    id?: string
    placeholder?: string
  }>(),
  { max: 15, disabled: false, id: 'tags', placeholder: 'Add a tag and press Enter' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const inputValue = ref('')
const suggestions = ref<Tag[]>([])
const error = ref('')
const open = ref(false)

function normalize(value: string): string {
  return value.trim().toLowerCase()
}

function setValue(next: string[]): void {
  emit('update:modelValue', next)
}

function add(raw: string): void {
  const name = raw.trim()
  if (!name) return
  error.value = ''
  if (name.length > 50) {
    error.value = 'Tags must be 50 characters or fewer.'
    return
  }
  if (props.modelValue.length >= props.max) {
    error.value = `You can add at most ${props.max} tags.`
    return
  }
  if (props.modelValue.some((tag) => normalize(tag) === normalize(name))) {
    error.value = 'That tag is already added.'
    return
  }
  setValue([...props.modelValue, name])
  inputValue.value = ''
  suggestions.value = []
  open.value = false
}

function remove(name: string): void {
  setValue(props.modelValue.filter((tag) => normalize(tag) !== normalize(name)))
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === ',' && !event.shiftKey) {
    event.preventDefault()
    add(inputValue.value)
    return
  }
  if (event.key === 'Backspace' && inputValue.value === '' && props.modelValue.length > 0) {
    const last = props.modelValue[props.modelValue.length - 1]
    if (last !== undefined) remove(last)
  }
}

const loadSuggestions = useDebounceFn(async (query: string) => {
  if (!query.trim()) {
    suggestions.value = []
    return
  }
  try {
    const page = await listTags({ q: query.trim(), limit: 8 })
    const selected = new Set(props.modelValue.map(normalize))
    suggestions.value = page.items.filter((tag) => !selected.has(normalize(tag.name)))
    open.value = suggestions.value.length > 0
  } catch {
    suggestions.value = []
  }
}, 250)

watch(inputValue, (value) => {
  if (error.value) error.value = ''
  void loadSuggestions(value)
})

function pick(tag: Tag): void {
  add(tag.name)
}
</script>

<template>
  <div>
    <div
      class="flex flex-wrap items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25"
      :class="{ 'opacity-60': disabled }"
    >
      <span
        v-for="tag in modelValue"
        :key="tag"
        class="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-strong"
      >
        {{ tag }}
        <button
          v-if="!disabled"
          type="button"
          class="rounded-full p-0.5 hover:bg-accent/15"
          :aria-label="`Remove tag ${tag}`"
          @click="remove(tag)"
        >
          <X :size="12" />
        </button>
      </span>

      <input
        :id="id"
        v-model="inputValue"
        type="text"
        class="min-w-[8rem] flex-1 border-none bg-transparent px-1 py-1 text-sm text-ink placeholder:text-muted/70 focus:outline-none"
        :placeholder="modelValue.length === 0 ? placeholder : ''"
        :disabled="disabled || modelValue.length >= max"
        :aria-expanded="open"
        aria-autocomplete="list"
        autocomplete="off"
        @keydown="onKeydown"
        @keydown.enter.prevent="add(inputValue)"
        @focus="open = suggestions.length > 0"
        @blur="open = false"
      />
    </div>

    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <p v-else class="field-hint">{{ modelValue.length }}/{{ max }} tags</p>

    <ul
      v-if="open"
      class="mt-1 overflow-hidden rounded-lg border border-line bg-surface shadow-[var(--shadow-card)]"
      role="listbox"
      aria-label="Tag suggestions"
    >
      <li v-for="tag in suggestions" :key="tag.id">
        <button
          type="button"
          class="block w-full px-3 py-1.5 text-left text-sm hover:bg-surface-2"
          role="option"
          :aria-selected="false"
          @mousedown.prevent="pick(tag)"
        >
          {{ tag.name }}
        </button>
      </li>
    </ul>
  </div>
</template>
