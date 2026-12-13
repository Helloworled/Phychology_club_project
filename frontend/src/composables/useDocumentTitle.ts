import { watchEffect, type MaybeRefOrGetter, toValue } from 'vue'

const APP_NAME = 'Psychology Club'

export function useDocumentTitle(title: MaybeRefOrGetter<string | null | undefined>): void {
  watchEffect(() => {
    const value = toValue(title)
    document.title = value ? `${value} · ${APP_NAME}` : APP_NAME
  })
}
