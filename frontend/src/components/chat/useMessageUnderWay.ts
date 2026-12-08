import { useCallback, useEffect, useRef } from 'react'
import { sendMessage } from '../../api'
import type { Message } from '../../types'

// A message's ID is this many random bytes, written as lowercase hexadecimal. The backend
// accepts no other form (ChatRequestValidator).
const MESSAGE_ID_BYTES = 16

function newMessageId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(MESSAGE_ID_BYTES))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// A message as the page sent it.
export interface SentMessage {
  // The page's own ID for this one message. One press of Send is one ID, and the backend runs a
  // message once for each ID, however often its request arrives.
  id: string
  text: string
  // When the page sent it: milliseconds of the page's own clock, as Date.now() gives them. When
  // the backend does not know the message, it says how far back it remembers every message, and
  // this tells whether the message was sent inside that time.
  sentAt: number
}

// Both functions stay the same from one render to the next.
export interface MessageUnderWay {
  // Sends the text as a new message, under a new ID. It ends as `sendMessage` does: with the
  // answer, with the backend's refusal, or with a ChatCutOffError.
  send: (text: string) => Promise<Message>
  // The message that was sent last. A cut-off chat is settled for this message.
  latest: () => SentMessage
}

/**
 * Holds the chat message that the page sent last, and the handle that cancels its request.
 *
 * One chat request is under way at most, because the composer is closed from sending until the
 * message is settled.
 *
 * How the state changes: `send` puts a new message, with a new ID, the time and a new handle, in
 * place of the one before. Nothing takes it out again. The handle of a request that has ended cancels
 * nothing, and the message stays known for the recovery after a cut-off chat.
 *
 * Coming back to the page: the request of the latest message is cancelled when the page is shown
 * again. A request that still waits then fails as a cut-off chat, and the caller settles it as
 * one. Without this, a request that neither fails nor is answered would keep the screen at
 * "Thinking..." for ever, as on a phone that put the page to sleep. The backend does not notice
 * a cancelled request and finishes the run. A chat that was answered while the page was away
 * has no request left to cancel, so it is shown as usual.
 */
export function useMessageUnderWay(): MessageUnderWay {
  const underWay = useRef<{ message: SentMessage; request: AbortController } | null>(null)

  useEffect(() => {
    const cancelWhenShownAgain = () => {
      if (document.visibilityState === 'visible') underWay.current?.request.abort()
    }
    document.addEventListener('visibilitychange', cancelWhenShownAgain)
    return () => document.removeEventListener('visibilitychange', cancelWhenShownAgain)
  }, [])

  const send = useCallback((text: string) => {
    const message = { id: newMessageId(), text, sentAt: Date.now() }
    const request = new AbortController()
    underWay.current = { message, request }
    return sendMessage(message.id, text, request.signal)
  }, [])

  const latest = useCallback(() => {
    // Only the recovery after a cut-off chat asks, and that chat was sent through `send`.
    if (!underWay.current) throw new Error('No chat message was sent')
    return underWay.current.message
  }, [])

  return { send, latest }
}
