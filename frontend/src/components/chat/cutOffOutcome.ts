import type { Message } from '../../types'

// One of these two lines is added below the conversation once it was loaded again after a
// cut-off chat. The first does not ask for the message to be sent again: Tyler answered it.
// The second gives a message back that the server's conversation shows was not answered.
const ANSWERED_NOTICE =
  'The connection was lost while Tyler was answering. The conversation above is what the server has saved.'
const UNANSWERED_NOTICE =
  'The connection was lost, and Tyler did not answer your message. It is back in the message field.'

/**
 * Whether the server's conversation ends with this message and an answer to it.
 *
 * The backend saves a message together with its answer, once the run has succeeded. So the
 * entry before the last is the last message that got an answer. The read that brings the
 * conversation waits on the server behind every run that was queued before it. So a message
 * that is missing after that read got no answer: it did not arrive, or its run failed. Its fate
 * is known then, and the user gets it back as after any failed run. A message sent twice in a
 * row with the same words cannot be told from its first sending.
 */
export function endsWithAnswerTo(history: Message[], text: string): boolean {
  return history.length >= 2 && history[history.length - 2].content === text
}

export function cutOffNotice(answered: boolean): Message {
  return {
    id: `cut-off-${Date.now()}`,
    role: 'assistant',
    content: answered ? ANSWERED_NOTICE : UNANSWERED_NOTICE,
  }
}
