import type { Router } from 'vue-router'
import NProgress from 'nprogress'
import { useAuthStore } from '@/stores/auth'
import { safeRedirect } from '@/utils/returnUrl'

NProgress.configure({ showSpinner: false, minimum: 0.12, trickleSpeed: 150 })

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function startProgress(): void {
  if (!prefersReducedMotion()) NProgress.start()
}

function stopProgress(): void {
  NProgress.done()
}

export function setupGuards(router: Router): void {
  router.beforeEach(async (to) => {
    startProgress()

    const auth = useAuthStore()
    await auth.ensureBootstrapped()

    if (to.meta.guestOnly && auth.isAuthenticated) {
      const redirect = safeRedirect(to.query.redirect)
      if (redirect) {
        const resolved = router.resolve(redirect)
        if (resolved.matched.length > 0 && resolved.name !== 'not-found') {
          return redirect
        }
      }
      return { name: 'home' }
    }

    if (to.meta.requiresAuth && !auth.isAuthenticated) {
      return { name: 'login', query: { redirect: to.fullPath } }
    }

    if (to.meta.requiresAdmin && !auth.isAdmin) {
      return { name: 'forbidden' }
    }

    return true
  })

  router.afterEach((to) => {
    stopProgress()
    const title = to.meta.title
    document.title = title ? `${title} · Psychology Club` : 'Psychology Club'
  })

  router.onError(() => {
    stopProgress()
  })
}
