import { useCallback, useEffect, useState } from 'react'
import { onUnauthorized, signIn as requestSignIn, signOut as requestSignOut } from '../../api'

export type SessionStatus = 'signedIn' | 'signedOut'

export interface SessionController {
  status: SessionStatus
  // Resolves once the backend accepted the token; rejects with its error and stays signed out.
  signIn: (token: string) => Promise<void>
  // Resolves once the backend expired the cookie. Rejects when it did not confirm: the page then
  // stays signed in, unless the answer refused the access token, which signs it out as any
  // such answer does. Either way it cancels the requests the page had under way (see api.ts).
  signOut: () => Promise<void>
}

/**
 * Owns whether this browser is signed in, on a page that a web server serves.
 *
 * The page cannot see the sign-in cookie, so it starts by taking the browser to hold one from
 * an earlier sign-in, which is the usual case and costs no request. The backend corrects that:
 * the first answer that refuses the access token moves the page to signed out, at the start or
 * at any later time. Signing in and out change the status only on the backend's answer.
 */
export function useSession(): SessionController {
  const [status, setStatus] = useState<SessionStatus>('signedIn')

  useEffect(() => onUnauthorized(() => setStatus('signedOut')), [])

  const signIn = useCallback(async (token: string) => {
    await requestSignIn(token)
    setStatus('signedIn')
  }, [])

  const signOut = useCallback(async () => {
    await requestSignOut()
    setStatus('signedOut')
  }, [])

  return { status, signIn, signOut }
}
