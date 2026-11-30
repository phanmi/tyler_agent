import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ACCESS_TOKEN_PATTERN, ApiError, UNAUTHORIZED_STATUS } from '../../api'

interface TokenScreenProps {
  // Resolves when the backend accepted the token; the caller then replaces this screen.
  onSignIn: (token: string) => Promise<void>
}

const MALFORMED_TOKEN =
  'An access token is 64 characters: the digits 0 to 9 and the letters a to f. Check what you pasted.'
const WRONG_TOKEN = "This is not the server's access token."
const UNREACHABLE = 'Could not reach the server. Check the connection and try again.'

// A wrong token is told apart by its status, not by the wording of the backend's message.
function messageFor(error: unknown): string {
  if (error instanceof ApiError) return error.status === UNAUTHORIZED_STATUS ? WRONG_TOKEN : error.message
  return UNREACHABLE
}

// Asks for the server's access token on a page that is not signed in. The token is held in this
// field only: it goes to the backend once, is written to no storage, and leaves the page with
// this component when signing in succeeds.
export default function TokenScreen({ onSignIn }: TokenScreenProps) {
  const [value, setValue] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const helpId = useId()
  const errorId = useId()

  // Keep what was entered so it can be corrected, and put the cursor back in the field.
  const fail = (message: string) => {
    setError(message)
    input.current?.focus()
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) return
    // A token copied from a note often comes with a space or a line break around it.
    const token = value.trim()
    if (!ACCESS_TOKEN_PATTERN.test(token)) {
      fail(MALFORMED_TOKEN)
      return
    }
    setPending(true)
    setError('')
    try {
      await onSignIn(token)
    } catch (err) {
      setPending(false)
      fail(messageFor(err))
    }
  }

  return (
    <main className="token-screen">
      <form className="token-screen__card" onSubmit={(event) => void submit(event)} noValidate>
        <h1 className="token-screen__title">Tyler</h1>
        <p id={helpId} className="token-screen__help">
          Paste the server&apos;s access token to use Tyler in this browser. You are not asked again while you keep
          using Tyler here.
        </p>
        <label htmlFor={inputId}>Access token</label>
        <input
          id={inputId}
          ref={input}
          type="password"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={`${helpId}${error ? ` ${errorId}` : ''}`}
        />
        {error && (
          <p id={errorId} className="token-screen__error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending}>
          {pending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
