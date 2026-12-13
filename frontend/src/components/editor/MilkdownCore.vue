<script setup lang="ts">
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { Component } from 'vue'
import {
  Editor,
  commandsCtx,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  prosePluginsCtx,
  rootCtx,
} from '@milkdown/kit/core'
import type { CmdKey } from '@milkdown/kit/core'
import {
  commonmark,
  paragraphSchema,
  setBlockTypeCommand,
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleOrderedListCommand,
  toggleStrongCommand,
  createCodeBlockCommand,
  insertHrCommand,
  setLinkCommand,
  wrapInHeadingCommand,
} from '@milkdown/kit/preset/commonmark'
import {
  gfm,
  insertTableCommand,
  toggleStrikethroughCommand,
  toggleTaskListCommand,
} from '@milkdown/kit/preset/gfm'
import { history, redoCommand, undoCommand } from '@milkdown/kit/plugin/history'
import { listener, listenerCtx, listenerConfigCtx } from '@milkdown/kit/plugin/listener'
import { nord } from '@milkdown/theme-nord'
import { Milkdown, useEditor } from '@milkdown/vue'
import { replaceAll, getMarkdown } from '@milkdown/kit/utils'
import type { ResolvedPos } from '@milkdown/kit/prose/model'
import type { Selection } from '@milkdown/kit/prose/state'
import {
  Bold,
  Code,
  Code2,
  FileCode2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  SquareCheck,
  Strikethrough,
  Table,
  Undo2,
} from 'lucide-vue-next'
import { blockImagesPlugin, isSafeHref, pasteAsPlainText } from './milkdownConfig'
import '@milkdown/theme-nord/style.css'
import './editor.css'

const props = withDefaults(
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

const active = reactive({
  strong: false,
  emphasis: false,
  strike: false,
  inlineCode: false,
  bulletList: false,
  orderedList: false,
  blockquote: false,
  codeBlock: false,
  heading: 0,
})

const sourceMode = ref(false)
const sourceValue = ref(props.modelValue)
let latestMarkdown = props.modelValue
let emitTimer: ReturnType<typeof setTimeout> | null = null

function emitValue(value: string): void {
  if (emitTimer) {
    clearTimeout(emitTimer)
    emitTimer = null
  }
  emit('update:modelValue', value)
}

/** Milkdown's serializer ends with a newline; the backend counts the stored source. */
function normalize(markdown: string): string {
  return markdown.endsWith('\n') ? markdown.slice(0, -1) : markdown
}

function schedule(value: string): void {
  latestMarkdown = value
  sourceValue.value = sourceMode.value ? sourceValue.value : value
  if (emitTimer) clearTimeout(emitTimer)
  emitTimer = setTimeout(() => {
    emitTimer = null
    emit('update:modelValue', latestMarkdown)
  }, 140)
}

function flush(): void {
  if (sourceMode.value) {
    latestMarkdown = sourceValue.value
    emitValue(latestMarkdown)
    return
  }
  const editor = get()
  if (editor) {
    try {
      const current = normalize(editor.action(getMarkdown()))
      latestMarkdown = current
      sourceValue.value = current
    } catch {
      // The editor may not be ready yet; fall back to the last known value.
    }
  }
  emitValue(latestMarkdown)
}

function hasAncestor($pos: ResolvedPos, name: string): boolean {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    if ($pos.node(depth).type.name === name) return true
  }
  return false
}

function updateActive(selection: Selection): void {
  const marks = selection.$from.marks()
  const parent = selection.$from.parent
  active.strong = marks.some((mark) => mark.type.name === 'strong')
  active.emphasis = marks.some((mark) => mark.type.name === 'emphasis')
  active.inlineCode = marks.some((mark) => mark.type.name === 'inlineCode')
  active.strike = marks.some((mark) => mark.type.name === 'strike_through')
  active.bulletList = hasAncestor(selection.$from, 'bullet_list')
  active.orderedList = hasAncestor(selection.$from, 'ordered_list')
  active.blockquote = hasAncestor(selection.$from, 'blockquote')
  active.codeBlock = parent.type.name === 'code_block'
  active.heading = parent.type.name === 'heading' ? Number(parent.attrs.level ?? 0) : 0
}

const { get } = useEditor((root) =>
  Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, props.modelValue)
      ctx.set(listenerConfigCtx, { debounce: 120 })
      ctx.update(prosePluginsCtx, (plugins) => [...plugins, blockImagesPlugin])
      ctx.update(editorViewOptionsCtx, (previous) => ({
        ...previous,
        editable: () => !props.readonly && !props.disabled,
        attributes: {
          class: 'milkdown-surface',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': props.ariaLabel,
          'data-placeholder': props.placeholder,
        },
        handlePaste: pasteAsPlainText,
        handleDrop: (_view, event) => {
          if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
            event.preventDefault()
            return true
          }
          return false
        },
      }))
      ctx
        .get(listenerCtx)
        .markdownUpdated((_ctx, markdown) => {
          const value = normalize(markdown)
          if (value !== latestMarkdown) schedule(value)
        })
        .blur(() => {
          flush()
        })
        .selectionUpdated((_ctx, selection) => {
          updateActive(selection)
        })
        .mounted((innerCtx) => {
          if (props.autofocus && !props.readonly) {
            innerCtx.get(editorViewCtx).focus()
          }
        })
    })
    .config(nord)
    .use(commonmark)
    .use(gfm)
    .use(history)
    .use(listener),
)

function run<T>(command: { key: CmdKey<T> }, payload?: T): void {
  get()?.action((ctx) => {
    ctx.get(commandsCtx).call(command.key, payload)
  })
}

function setParagraph(): void {
  get()?.action((ctx) => {
    const nodeType = paragraphSchema.type(ctx)
    ctx.get(commandsCtx).call(setBlockTypeCommand.key, { nodeType })
  })
}

function addLink(): void {
  const href = window.prompt('Link URL', 'https://')
  if (!href) return
  if (!isSafeHref(href)) {
    window.alert('Only http, https, and mailto links are allowed.')
    return
  }
  run(setLinkCommand, { href })
}

interface ToolButton {
  label: string
  run: () => void
  active?: () => boolean
  icon?: Component
  text?: string
}

const toolGroups: ToolButton[][] = [
  [
    { label: 'Bold', icon: Bold, run: () => run(toggleStrongCommand), active: () => active.strong },
    {
      label: 'Italic',
      icon: Italic,
      run: () => run(toggleEmphasisCommand),
      active: () => active.emphasis,
    },
    {
      label: 'Strikethrough',
      icon: Strikethrough,
      run: () => run(toggleStrikethroughCommand),
      active: () => active.strike,
    },
    {
      label: 'Inline code',
      icon: Code,
      run: () => run(toggleInlineCodeCommand),
      active: () => active.inlineCode,
    },
  ],
  [
    {
      label: 'Heading 1',
      text: 'H1',
      run: () => run(wrapInHeadingCommand, 1),
      active: () => active.heading === 1,
    },
    {
      label: 'Heading 2',
      text: 'H2',
      run: () => run(wrapInHeadingCommand, 2),
      active: () => active.heading === 2,
    },
    {
      label: 'Heading 3',
      text: 'H3',
      run: () => run(wrapInHeadingCommand, 3),
      active: () => active.heading === 3,
    },
    {
      label: 'Paragraph',
      icon: Pilcrow,
      run: setParagraph,
      active: () => active.heading === 0 && !active.blockquote && !active.codeBlock,
    },
  ],
  [
    {
      label: 'Bullet list',
      icon: List,
      run: () => run(toggleBulletListCommand),
      active: () => active.bulletList,
    },
    {
      label: 'Numbered list',
      icon: ListOrdered,
      run: () => run(toggleOrderedListCommand),
      active: () => active.orderedList,
    },
    { label: 'Task list', icon: SquareCheck, run: () => run(toggleTaskListCommand) },
    {
      label: 'Blockquote',
      icon: Quote,
      run: () => run(toggleBlockquoteCommand),
      active: () => active.blockquote,
    },
  ],
  [
    { label: 'Code block', icon: Code2, run: () => run(createCodeBlockCommand) },
    { label: 'Table', icon: Table, run: () => run(insertTableCommand, { row: 3, col: 3 }) },
    { label: 'Link', icon: Link2, run: addLink },
    { label: 'Horizontal rule', icon: Minus, run: () => run(insertHrCommand) },
  ],
  [
    { label: 'Undo', icon: Undo2, run: () => run(undoCommand) },
    { label: 'Redo', icon: Redo2, run: () => run(redoCommand) },
  ],
]

function toggleSource(): void {
  if (!sourceMode.value) {
    sourceValue.value = latestMarkdown
    sourceMode.value = true
    return
  }
  sourceMode.value = false
  latestMarkdown = sourceValue.value
  get()?.action((ctx) => {
    replaceAll(sourceValue.value)(ctx)
  })
  emitValue(sourceValue.value)
}

function onSourceInput(): void {
  latestMarkdown = sourceValue.value
  schedule(sourceValue.value)
}

watch(
  () => props.modelValue,
  (value) => {
    if (value === latestMarkdown) return
    latestMarkdown = value
    sourceValue.value = value
    if (!sourceMode.value) {
      get()?.action((ctx) => {
        replaceAll(value)(ctx)
      })
    }
  },
)

onBeforeUnmount(() => {
  if (emitTimer) clearTimeout(emitTimer)
})

defineExpose({ flush, focus: () => get()?.action((ctx) => ctx.get(editorViewCtx).focus()) })
</script>

<template>
  <div
    class="rounded-xl border border-line bg-surface transition-shadow focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20"
  >
    <div
      v-if="!readonly && !disabled"
      class="flex flex-wrap items-center gap-0.5 border-b border-line px-2 py-1.5"
      role="toolbar"
      aria-label="Formatting"
    >
      <template v-for="(group, index) in toolGroups" :key="index">
        <span v-if="index > 0" class="mx-1 h-5 w-px bg-line" aria-hidden="true" />
        <button
          v-for="tool in group"
          :key="tool.label"
          type="button"
          class="grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          :class="{ 'bg-accent-soft text-accent-strong': tool.active?.() }"
          :title="tool.label"
          :aria-label="tool.label"
          :aria-pressed="tool.active ? tool.active() : undefined"
          @click="tool.run()"
        >
          <component :is="tool.icon" v-if="tool.icon" :size="16" />
          <span v-else class="text-[11px] font-semibold">{{ tool.text }}</span>
        </button>
      </template>
      <span class="mx-1 h-5 w-px bg-line" aria-hidden="true" />
      <button
        type="button"
        class="grid h-8 place-items-center rounded-md px-2 text-muted transition-colors hover:bg-surface-2 hover:text-ink"
        :class="{ 'bg-accent-soft text-accent-strong': sourceMode }"
        aria-label="Toggle Markdown source"
        :aria-pressed="sourceMode"
        title="Markdown source"
        @click="toggleSource"
      >
        <FileCode2 :size="16" />
      </button>
    </div>

    <div v-show="!sourceMode" class="milkdown-host">
      <Milkdown />
    </div>

    <textarea
      v-if="sourceMode"
      v-model="sourceValue"
      class="block min-h-[220px] w-full resize-y bg-transparent px-4 py-3 font-mono text-sm text-ink outline-none"
      :aria-label="`${ariaLabel} (Markdown source)`"
      spellcheck="false"
      @input="onSourceInput"
      @blur="flush"
    />
  </div>
</template>
