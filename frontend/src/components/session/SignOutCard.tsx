import { useId, useState } from 'react'

interface SignOutCardProps {
  // Resolves when this browser is signed out; the caller then replaces the app with the token screen.
  onSignOut: () => Promise<void>
}

// Signing out from inside the app. Settings shows it only on a page that signed in with the
// access token: the desktop app and browser development have nothing to sign out of.
export default function SignOutCard({ onSignOut }: SignOutCardProps) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const headingId = useId()

  const signOut = async () => {
    if (pending) return
    setPending(true)
    setFailed(false)
    try {
      await onSignOut()
    } catch {
      // No answer confirmed the sign-out, and the card cannot tell why. The request may never
      // have reached the backend, and the browser is then still signed in. Or the backend
      // recorded the sign-out and its answer was lost: it then refuses this browser, and the
      // next request shows the token screen. So the card claims neither.
      setPending(false)
      setFailed(true)
    }
  }

  return (
    <section className="session-card" aria-labelledby={headingId}>
      <h2 id={headingId}>This browser</h2>
      <p className="session-card__text">
        This browser is signed in to Tyler. After signing out, it asks for the server&apos;s access token again.
      </p>
      <button type="button" onClick={() => void signOut()} disabled={pending}>
        {pending ? 'Signing out…' : 'Sign out'}
      </button>
      {failed && (
        <p className="session-card__error" role="alert">
          Could not confirm the sign-out, so this browser may still be signed in. Check the connection and try again.
        </p>
      )}
    </section>
  )
}
