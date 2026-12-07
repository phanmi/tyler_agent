import type { MessageOutcome } from '../../api'
import type { Message } from '../../types'

// The lines that the page adds below the conversation once the backend has said what became of
// a cut-off message. Only a message that cannot be saved twice is offered for sending again
// without a warning.
const MAY_BE_SAVED_NOTICE =
  'Tyler could not finish your message, and some of it may already be saved. Check the Calendar before sending it again.'
const NOTHING_SAVED_NOTICE =
  'Tyler could not finish your message, and nothing of it was saved. It is back in the message field.'
const NEVER_ARRIVED_NOTICE = 'Your message did not reach the server. It is back in the message field.'
const CANNOT_TELL_NOTICE =
  'The server cannot tell what became of your message. Check the conversation and the Calendar before sending it again. It is back in the message field.'

// What the page does with a cut-off message.
export interface CutOffSettlement {
  // What goes below the conversation: Tyler's reply, or the page's own line about the message.
  shown: Message
  // The message goes back into the message field, for the user to send again.
  givenBack: boolean
  // The run may have saved something, so the day's records are read again.
  recordsRead: boolean
  // The conversation is read from the server again, and takes the place of the one on the screen.
  conversationRead: boolean
}

function notice(content: string): Message {
  return { id: `cut-off-${Date.now()}`, role: 'assistant', content }
}

/**
 * What the page does with a cut-off message, from what the backend says became of it.
 *
 * `sentAgoMs` is how long ago the page sent the message. It matters only when the backend does
 * not know the message. The backend then says for how long it has kept every message that
 * arrived. A message sent inside that time never arrived. One sent before it may have run on a
 * backend that has restarted since, or have been dropped from the backend's memory. Then only
 * the conversation and the records can show what it did, so the page reads both again.
 *
 * The text of the conversation decides nothing here. It cannot tell a message that never arrived
 * from one whose run failed, nor two messages with the same words from one.
 */
export function settleCutOff(outcome: MessageOutcome, sentAgoMs: number): CutOffSettlement {
  switch (outcome.state) {
    case 'answered':
      return { shown: outcome.reply, givenBack: false, recordsRead: true, conversationRead: false }
    case 'failed':
      // A message that may have saved something stays on the screen and out of the message
      // field: sent again as it is, it could save the same thing twice.
      return outcome.saved
        ? { shown: notice(MAY_BE_SAVED_NOTICE), givenBack: false, recordsRead: true, conversationRead: false }
        : { shown: notice(NOTHING_SAVED_NOTICE), givenBack: true, recordsRead: false, conversationRead: false }
    case 'unknown':
      return sentAgoMs < outcome.remembersForMs
        ? { shown: notice(NEVER_ARRIVED_NOTICE), givenBack: true, recordsRead: false, conversationRead: false }
        : { shown: notice(CANNOT_TELL_NOTICE), givenBack: true, recordsRead: true, conversationRead: true }
  }
}
