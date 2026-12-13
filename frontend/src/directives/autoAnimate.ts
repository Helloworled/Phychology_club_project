import { autoAnimate } from '@formkit/auto-animate'
import type { Directive } from 'vue'

interface AnimateBindingValue {
  duration?: number
}

const controllers = new WeakMap<HTMLElement, { destroy?: () => void }>()

/** v-auto-animate: subtle list add/remove transitions, disabled for reduced motion. */
export const vAutoAnimate: Directive<HTMLElement, AnimateBindingValue | undefined> = {
  mounted(el, binding) {
    controllers.set(
      el,
      autoAnimate(el, {
        duration: binding.value?.duration ?? 180,
        disrespectUserMotionPreference: false,
      }),
    )
  },
  unmounted(el) {
    controllers.get(el)?.destroy?.()
    controllers.delete(el)
  },
}
