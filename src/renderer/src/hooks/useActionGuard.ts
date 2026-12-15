import { useEffect, useRef, useState } from 'react'

const repeatInterval = 350

// Guard the DOM activation so clicks on an icon, its label, or the focused
// button via keyboard all share the same cooldown, including portal buttons.
export function useButtonCooldown(): void {
  useEffect(() => {
    const lastClick = new WeakMap<Element, number>()
    const guard = (event: MouseEvent): void => {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest('button, [role="menuitem"]')
      if (!button || button.matches('[data-request-action], button[type="submit"]')) return

      const now = performance.now()
      if (now - (lastClick.get(button) ?? -Infinity) < repeatInterval) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      lastClick.set(button, now)
    }
    document.addEventListener('click', guard, true)
    return () => document.removeEventListener('click', guard, true)
  }, [])
}

interface RequestGuard {
  pending: ReadonlySet<string>
  run: (key: string, action: () => Promise<void | boolean>) => Promise<void>
}

// A form's finish handler also runs on Enter and programmatic submission.
// Take the lock synchronously, before React can paint the loading indicator.
export function useRequestGuard(): RequestGuard {
  const requests = useRef(new Map<string, number>())
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const run = async (key: string, action: () => Promise<void | boolean>): Promise<void> => {
    const started = performance.now()
    if (started < (requests.current.get(key) ?? -Infinity)) return
    requests.current.set(key, Infinity)
    setPending((previous) => new Set(previous).add(key))
    let succeeded = false
    try {
      succeeded = (await action()) !== false
    } finally {
      if (succeeded && performance.now() < started + repeatInterval) {
        requests.current.set(key, started + repeatInterval)
      } else {
        requests.current.delete(key)
      }
      setPending((previous) => {
        const next = new Set(previous)
        next.delete(key)
        return next
      })
    }
  }
  return { run, pending }
}
