<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import {
  Bell,
  Ban,
  ChevronDown,
  Feather,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  Waves,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'

const auth = useAuthStore()
const notifications = useNotificationsStore()
const router = useRouter()
const route = useRoute()
const visibility = useDocumentVisibility()

const mobileOpen = ref(false)

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
  },
)

watch(
  () => auth.canUseNotifications,
  (allowed) => {
    if (allowed) void notifications.refresh()
    else notifications.reset()
  },
  { immediate: true },
)

const { pause, resume } = useIntervalFn(
  () => {
    if (document.visibilityState === 'visible') void notifications.refresh()
  },
  60_000,
  { immediate: false },
)

watch(
  visibility,
  (state) => {
    if (state === 'visible' && auth.canUseNotifications) resume()
    else pause()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  pause()
})

const navLinks = computed(() =>
  [
    { name: 'tree-hollow', label: 'Tree Hollow', show: true },
    { name: 'bottles', label: 'Bottles', show: auth.isAuthenticated },
    { name: 'my-posts', label: 'My posts', show: auth.isAuthenticated },
    { name: 'notifications', label: 'Notifications', show: auth.canUseNotifications },
    { name: 'admin-home', label: 'Admin', show: auth.isAdmin },
  ].filter((link) => link.show),
)

const unread = computed(() => notifications.unreadCount)

async function onLogout(): Promise<void> {
  await auth.logout()
  notifications.reset()
  await router.push({ name: 'home' })
}

function go(name: string): void {
  void router.push({ name })
}
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2 focus:text-sm"
    >
      Skip to content
    </a>

    <header class="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur">
      <div class="mx-auto flex h-16 w-full max-w-[1080px] items-center gap-3 px-4 sm:px-6">
        <RouterLink
          :to="{ name: 'home' }"
          class="flex shrink-0 items-center gap-2 text-base font-semibold tracking-tight"
        >
          <span
            class="grid size-8 place-items-center rounded-lg bg-accent text-accent-ink"
            aria-hidden="true"
          >
            <Feather :size="17" :stroke-width="2.1" />
          </span>
          <span class="hidden sm:inline">Psychology Club</span>
          <span class="sm:hidden">PsyClub</span>
        </RouterLink>

        <nav class="ml-3 hidden items-center gap-1 md:flex" aria-label="Primary">
          <RouterLink
            v-for="link in navLinks"
            :key="link.name"
            :to="{ name: link.name }"
            class="relative rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            active-class="bg-accent-soft text-accent-strong hover:bg-accent-soft hover:text-accent-strong"
          >
            <span class="inline-flex items-center gap-1.5">
              {{ link.label }}
              <span
                v-if="link.name === 'notifications' && unread > 0"
                class="inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] leading-5 font-semibold text-accent-ink"
                :aria-label="`${unread} unread notifications`"
              >
                {{ unread > 99 ? '99+' : unread }}
              </span>
            </span>
          </RouterLink>
        </nav>

        <div class="ml-auto flex items-center gap-2">
          <template v-if="auth.isAuthenticated">
            <DropdownMenuRoot>
              <DropdownMenuTrigger as-child>
                <button
                  type="button"
                  class="btn-secondary btn-sm max-w-[11rem] gap-1.5"
                  aria-label="Account menu"
                >
                  <UserRound :size="15" aria-hidden="true" />
                  <span class="truncate">{{ auth.displayName }}</span>
                  <ChevronDown :size="14" class="shrink-0 text-muted" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent
                  align="end"
                  :side-offset="6"
                  class="z-50 min-w-48 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-card)]"
                >
                  <DropdownMenuLabel class="px-2 py-1.5 text-xs text-muted">
                    Signed in as
                    <span class="font-semibold text-ink">{{ auth.displayName }}</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator class="my-1 h-px bg-line" />
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-surface-2"
                    @select="go('profile')"
                  >
                    <UserRound :size="15" aria-hidden="true" /> Profile
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-surface-2"
                    @select="go('blocks')"
                  >
                    <Ban :size="15" aria-hidden="true" /> Blocked users
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    v-if="auth.isAdmin"
                    class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-surface-2"
                    @select="go('admin-home')"
                  >
                    <ShieldCheck :size="15" aria-hidden="true" /> Admin
                  </DropdownMenuItem>
                  <DropdownMenuSeparator class="my-1 h-px bg-line" />
                  <DropdownMenuItem
                    class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-danger outline-none select-none data-[highlighted]:bg-danger-soft"
                    @select="onLogout"
                  >
                    <LogOut :size="15" aria-hidden="true" /> Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </template>
          <template v-else>
            <RouterLink :to="{ name: 'login' }" class="btn-ghost btn-sm">Sign in</RouterLink>
            <RouterLink :to="{ name: 'register' }" class="btn-primary btn-sm">
              Create account
            </RouterLink>
          </template>

          <button
            type="button"
            class="btn-ghost btn-sm md:hidden"
            :aria-expanded="mobileOpen"
            aria-controls="mobile-nav"
            aria-label="Toggle navigation"
            @click="mobileOpen = !mobileOpen"
          >
            <X v-if="mobileOpen" :size="18" aria-hidden="true" />
            <Menu v-else :size="18" aria-hidden="true" />
          </button>
        </div>
      </div>

      <nav
        v-if="mobileOpen"
        id="mobile-nav"
        class="border-t border-line bg-surface px-4 py-3 md:hidden"
        aria-label="Mobile primary"
      >
        <div class="flex flex-col gap-1">
          <RouterLink
            v-for="link in navLinks"
            :key="link.name"
            :to="{ name: link.name }"
            class="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink"
            active-class="bg-accent-soft text-accent-strong"
          >
            <span class="inline-flex items-center gap-2">
              <Bell v-if="link.name === 'notifications'" :size="15" aria-hidden="true" />
              <LayoutDashboard v-if="link.name === 'admin-home'" :size="15" aria-hidden="true" />
              <Waves v-if="link.name === 'bottles'" :size="15" aria-hidden="true" />
              {{ link.label }}
            </span>
            <span
              v-if="link.name === 'notifications' && unread > 0"
              class="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-ink"
            >
              {{ unread > 99 ? '99+' : unread }}
            </span>
          </RouterLink>
        </div>
      </nav>
    </header>

    <main id="main-content" class="flex-1">
      <RouterView />
    </main>

    <footer class="border-t border-line">
      <div
        class="mx-auto flex w-full max-w-[1080px] flex-col gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <p>Psychology Club · A quiet place to be heard.</p>
        <div class="flex items-center gap-4">
          <RouterLink :to="{ name: 'about' }" class="hover:text-ink">About</RouterLink>
          <RouterLink :to="{ name: 'tree-hollow' }" class="hover:text-ink">Tree Hollow</RouterLink>
        </div>
      </div>
    </footer>
  </div>
</template>
