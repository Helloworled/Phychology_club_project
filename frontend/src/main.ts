import './assets/main.css'
import 'vue-sonner/style.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { setAuthFailureHandler } from './api/client'
import { useAuthStore } from './stores/auth'
import { useNotificationsStore } from './stores/notifications'
import { vAutoAnimate } from './directives/autoAnimate'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.directive('auto-animate', vAutoAnimate)

const auth = useAuthStore(pinia)
const notifications = useNotificationsStore(pinia)

// Restore the session before the first render so protected routes do not flash.
await auth.bootstrap()

setAuthFailureHandler((reason) => {
  const current = router.currentRoute.value
  auth.clearSession()
  notifications.reset()

  if (reason === 'pending') {
    if (current.name !== 'account-pending') {
      void router.push({ name: 'account-pending' })
    }
    return
  }

  if (current.meta.requiresAuth && current.name !== 'login') {
    void router.push({ name: 'login', query: { redirect: current.fullPath } })
  }
})

app.use(router)
await router.isReady()
app.mount('#app')
