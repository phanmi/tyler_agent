import { useCallback, useEffect, useRef, useState } from 'react'

// - idle: nothing is owed.
// - due: a reload is owed. It starts as soon as the page is visible, which is at once, or when
//   the user comes back to a page that the phone had put away.
// - loading: the reload is under way.
// - failed: the reload did not succeed, and what became of the message is still not known.
export type RecoveryPhase = 'idle' | 'due' | 'loading' | 'failed'

export interface CutOffRecovery {
  phase: RecoveryPhase
  // Call when a chat request was cut off, and when the user asks for another try.
  recover: () => void
}

/**
 * Brings the screen back in line with the server after a chat request was cut off.
 *
 * A cut-off request leaves it unknown whether the server answered the message. The server
 * finishes a run whose request was dropped, and saves it. So the page asks the server before it
 * lets the user send anything: `reload` is that question, and what the caller does with its
 * answer. Sending the message again without it could record a meal twice.
 *
 * How the phase changes: `recover` makes a reload due from any phase. A due reload starts when
 * the page is visible. It ends in idle, or in failed when `reload` rejects. A failed reload
 * becomes due again when the page is shown again, when the browser reports the network back, or
 * when `recover` is called. No timer starts one, so a page that nobody looks at sends nothing.
 *
 * A reload that is still under way when the page is shown again becomes due again too. Its
 * request waits on the server for as long as a run takes, and a phone that put the page to
 * sleep meanwhile can leave it waiting for ever. A new reload takes its place.
 *
 * A reload's success and the page being shown again can come in the same instant, before the
 * screen is drawn anew. The first of the two stands. After a success, the return starts no
 * second reload, which would show the same outcome twice. After the return, the reload is
 * abandoned at that moment, so an answer that lands next is not used.
 *
 * `reload` gets a signal that is aborted once its outcome is no longer used: when the page is
 * shown again while it runs, when `recover` is called, or on unmount. It cancels its request
 * with the signal, and changes nothing on the screen after that.
 */
export function useCutOffRecovery(reload: (abandoned: AbortSignal) => Promise<void>): CutOffRecovery {
  const [phase, setPhase] = useState<RecoveryPhase>('idle')
  // The reload of the latest render, so a new one never restarts a reload that is under way.
  const latestReload = useRef(reload)
  useEffect(() => {
    latestReload.current = reload
  }, [reload])

  useEffect(() => {
    if (phase !== 'due') return
    const startWhenVisible = () => {
      if (document.visibilityState === 'visible') setPhase('loading')
    }
    startWhenVisible()
    document.addEventListener('visibilitychange', startWhenVisible)
    return () => document.removeEventListener('visibilitychange', startWhenVisible)
  }, [phase])

  useEffect(() => {
    if (phase !== 'loading') return
    // This reload is over once it has succeeded or was abandoned, whichever came first. React
    // runs this effect's cleanup only after it has drawn the next phase, so the reload's own
    // callbacks and the listener below go by this flag and not by the cleanup.
    let over = false
    const abandoned = new AbortController()
    // Unmounting, a call of `recover`, or the page being shown again while this reload runs
    // leaves its outcome unused, and tells the reload so.
    const abandon = () => {
      over = true
      abandoned.abort()
    }
    latestReload.current(abandoned.signal).then(
      () => {
        if (over) return
        over = true
        setPhase('idle')
      },
      () => {
        // A failed reload is not over: the page being shown again still starts it anew.
        if (!over) setPhase('failed')
      },
    )
    const startAnewWhenShownAgain = () => {
      if (over || document.visibilityState !== 'visible') return
      abandon()
      setPhase('due')
    }
    document.addEventListener('visibilitychange', startAnewWhenShownAgain)
    return () => {
      abandon()
      document.removeEventListener('visibilitychange', startAnewWhenShownAgain)
    }
  }, [phase])

  useEffect(() => {
    if (phase !== 'failed') return
    const makeDue = () => setPhase('due')
    document.addEventListener('visibilitychange', makeDue)
    window.addEventListener('online', makeDue)
    return () => {
      document.removeEventListener('visibilitychange', makeDue)
      window.removeEventListener('online', makeDue)
    }
  }, [phase])

  const recover = useCallback(() => setPhase('due'), [])

  return { phase, recover }
}
