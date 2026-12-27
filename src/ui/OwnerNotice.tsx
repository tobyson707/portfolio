import { useEffect, useState } from 'react'
import { useBooks } from '../sketchbook/useBooks'
import { useStore } from '../store'

const MESSAGES = {
  ok: 'Signed in as the owner. Open a sketchbook and press EDIT.',
  denied: 'That Vercel account isn’t an owner of this site.',
  error: 'Sign-in didn’t finish. Please try again.',
} as const

/** Reports the result of "Sign in with Vercel" (the ?owner= the sign-in sends back), then tidies the address */
export default function OwnerNotice() {
  const [result] = useState<keyof typeof MESSAGES | null>(() => {
    if (typeof window === 'undefined') return null
    const value = new URLSearchParams(window.location.search).get('owner')
    return value === 'ok' || value === 'denied' || value === 'error' ? value : null
  })
  const [visible, setVisible] = useState(result !== null)
  // In Full mode the loading screen covers the page until the visitor enters; the notice waits for that
  const entered = useStore((s) => s.entered || s.experienceMode === 'quick')

  useEffect(() => {
    if (!result) return
    const url = new URL(window.location.href)
    url.searchParams.delete('owner')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    // Owner status is known before any sketchbook is opened
    if (result === 'ok') useBooks.getState().load()
  }, [result])

  useEffect(() => {
    if (!result || !entered) return
    const id = window.setTimeout(() => setVisible(false), 8000)
    return () => window.clearTimeout(id)
  }, [result, entered])

  if (!result || !visible || !entered) return null
  return (
    <div className={`owner-notice is-${result}`} role="status">
      <span>{MESSAGES[result]}</span>
      <button type="button" aria-label="Dismiss" onClick={() => setVisible(false)}>
        ✕
      </button>
    </div>
  )
}
