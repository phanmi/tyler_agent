import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import App from '../../src/App'
import type { Message } from '../../src/types'
import { deferred } from '../helpers/deferred'
import { pageBecomes, restorePageVisibility } from '../helpers/pageVisibility'

// A chat request that ends without an answer of the backend's, as when a phone puts the page to
// sleep. The backend may still have run the message. So the page asks the backend what became
// of that one message, and does what the answer calls for.
vi.mock('../../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/api')>()
  return {
    ...actual,
    loadLlmSettings: vi.fn(),
    loadChatHistory: vi.fn(),
    sendMessage: vi.fn(),
    loadMessageOutcome: vi.fn(),
    loadFoodByDate: vi.fn(),
    loadUserInfo: vi.fn(),
  }
})
vi.mock('react-calendar', () => ({ default: () => null }))

const ANSWERED: api.MessageOutcome = {
  state: 'answered',
  reply: { id: 'reply-1', role: 'assistant', content: 'Recorded two eggs.' },
}
// What the server's conversation holds once the run of "two eggs" has succeeded.
const SAVED: Message[] = [
  { id: 'saved-1', role: 'user', content: 'two eggs' },
  { id: 'saved-2', role: 'assistant', content: 'Recorded two eggs.' },
]

const CHECKING = /Checking with the server what became of your message/
const COULD_NOT_FIND_OUT = 'Tyler could not find out what became of your message.'
const MAY_BE_SAVED = /some of it may already be saved\. Check the Calendar before sending it again/
const NOTHING_SAVED = /nothing of it was saved\. It is back in the message field/
const NEVER_ARRIVED = /Your message did not reach the server\. It is back in the message field/
const CANNOT_TELL = /The server cannot tell what became of your message\. Check the conversation and the Calendar/
// Every line of the page's own about a cut-off message has these words.
const ABOUT_THE_MESSAGE = /your message/i

const composer = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/Write a message/)
// The ID that the page sent its latest message under.
const sentId = () => vi.mocked(api.sendMessage).mock.lastCall![0]

async function openApp() {
  await act(async () => {
    render(<App />)
  })
}

async function send(text: string) {
  fireEvent.change(composer(), { target: { value: text } })
  await act(async () => {
    fireEvent.submit(composer().closest('form')!)
  })
}

async function openAppAndSend(text: string) {
  await openApp()
  await send(text)
}

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
  vi.mocked(api.loadLlmSettings).mockRejectedValue(new Error('not needed here'))
  vi.mocked(api.loadFoodByDate).mockResolvedValue([])
  // The profile of the Settings screen, which some tests pass through.
  vi.mocked(api.loadUserInfo).mockRejectedValue(new Error('not needed here'))
  vi.mocked(api.sendMessage).mockRejectedValue(new api.ChatCutOffError())
  // The first read is the one at start-up, before anything was sent.
  vi.mocked(api.loadChatHistory).mockResolvedValueOnce([])
})
afterEach(() => {
  cleanup()
  vi.mocked(api.loadChatHistory).mockReset()
  vi.mocked(api.loadMessageOutcome).mockReset()
  // A test can leave an answer of its chat request unused.
  vi.mocked(api.sendMessage).mockReset()
  vi.useRealTimers()
  restorePageVisibility()
})

it('shows the reply that the server has for the message, as if the chat had not been cut off', async () => {
  vi.mocked(api.loadMessageOutcome).mockResolvedValue(ANSWERED)

  await openAppAndSend('two eggs')

  // The page asked about the one message that it sent, by the ID that it sent it under.
  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(1)
  expect(api.loadMessageOutcome).toHaveBeenCalledWith(sentId(), expect.any(AbortSignal))
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.queryByText(/^Error:/)).toBeNull()
  expect(screen.queryByText(ABOUT_THE_MESSAGE)).toBeNull()
  // The message stays as it was typed. The conversation is not read again: its text decides nothing.
  expect(screen.getAllByText('two eggs')).toHaveLength(1)
  expect(api.loadChatHistory).toHaveBeenCalledTimes(1)
  // Once at start-up and once more for the records that the run may have saved.
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(2)
  expect(composer().disabled).toBe(false)
  expect(composer().value).toBe('')
})

// The run saved a meal and then failed. Sent again as it is, the message would record the meal twice.
it('warns that a failed message may have saved something, and does not give it back', async () => {
  vi.mocked(api.loadMessageOutcome).mockResolvedValue({ state: 'failed', saved: true })

  await openAppAndSend('two eggs')

  expect(screen.getByText(MAY_BE_SAVED)).toBeTruthy()
  // The message stays on the screen and out of the message field.
  expect(screen.getAllByText('two eggs')).toHaveLength(1)
  expect(composer().value).toBe('')
  expect(composer().disabled).toBe(false)
  // An open calendar shows what the run saved.
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(2)
  expect(api.loadChatHistory).toHaveBeenCalledTimes(1)
})

it('gives a failed message back when nothing of it was saved, and says so', async () => {
  vi.mocked(api.loadMessageOutcome).mockResolvedValue({ state: 'failed', saved: false })

  await openAppAndSend('two eggs')

  expect(screen.getByText(NOTHING_SAVED)).toBeTruthy()
  expect(composer().value).toBe('two eggs')
  expect(composer().disabled).toBe(false)
  expect(screen.queryByText(/^Error:/)).toBeNull()
})

const FIVE_SECONDS = 5_000

// Sends a message whose request is cut off, and has the backend answer the question about it
// five seconds after the message was sent. The page's clock is the test's from here on.
async function sendAndBeToldFiveSecondsLater(text: string, outcome: api.MessageOutcome) {
  const answer = deferred<api.MessageOutcome>()
  vi.mocked(api.loadMessageOutcome).mockReturnValue(answer.promise)
  await send(text)
  vi.setSystemTime(Date.now() + FIVE_SECONDS)
  await act(async () => {
    answer.resolve(outcome)
  })
}

// The second "yes" never arrived. The server's conversation ends with the first one and its
// answer, so by its text the second would look answered.
it('gives back a message that did not reach the server, also after one with the same words', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.mocked(api.sendMessage).mockResolvedValueOnce({ id: 'reply-yes', role: 'assistant', content: 'Recorded it.' })
  await openAppAndSend('yes')
  expect(screen.getByText('Recorded it.')).toBeTruthy()
  vi.setSystemTime(Date.now() + 60_000)

  // The backend has kept every message of a little more than the last five seconds.
  await sendAndBeToldFiveSecondsLater('yes', { state: 'unknown', remembersForMs: FIVE_SECONDS + 1 })

  expect(screen.getByText(NEVER_ARRIVED)).toBeTruthy()
  expect(composer().value).toBe('yes')
  expect(composer().disabled).toBe(false)
  expect(api.loadMessageOutcome).toHaveBeenCalledWith(sentId(), expect.any(AbortSignal))
  // Start-up only: the conversation is not asked.
  expect(api.loadChatHistory).toHaveBeenCalledTimes(1)
})

// The message was sent just before the time that the backend remembers: it may have run on a
// backend that restarted since. The text of the server's conversation decides nothing, whether
// it ends with the same words or is empty, as it is when the backend cannot read it.
it.each([
  ['the same words and an answer', SAVED, 1],
  ['nothing', [], 0],
])(
  'reads the conversation and the records again when the server cannot tell, gives the message back and warns: %s',
  async (_, saved, timesInConversation) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.mocked(api.loadChatHistory).mockResolvedValueOnce(saved)
    await openApp()

    await sendAndBeToldFiveSecondsLater('two eggs', { state: 'unknown', remembersForMs: FIVE_SECONDS })

    expect(screen.getByText(CANNOT_TELL)).toBeTruthy()
    expect(composer().value).toBe('two eggs')
    expect(composer().disabled).toBe(false)
    // The conversation on the screen is the server's, and no longer has the message as typed.
    expect(screen.queryAllByText('two eggs', { ignore: 'textarea' })).toHaveLength(timesInConversation)
    expect(screen.queryAllByText('Recorded two eggs.')).toHaveLength(timesInConversation)
    expect(api.loadChatHistory).toHaveBeenCalledTimes(2)
    expect(api.loadFoodByDate).toHaveBeenCalledTimes(2)
  },
)

it('gives nothing back when the server cannot tell and the conversation cannot be read, and asks again', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.mocked(api.loadChatHistory).mockRejectedValueOnce(new Error('still no network')).mockResolvedValueOnce(SAVED)
  await openApp()

  await sendAndBeToldFiveSecondsLater('two eggs', { state: 'unknown', remembersForMs: FIVE_SECONDS })

  expect(screen.getByRole('alert').textContent).toContain(COULD_NOT_FIND_OUT)
  expect(screen.queryByText(CANNOT_TELL)).toBeNull()
  expect(composer().value).toBe('')
  expect(composer().disabled).toBe(true)

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  })

  // The question is asked again, and not only the conversation read again.
  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(2)
  expect(screen.getByText(CANNOT_TELL)).toBeTruthy()
  expect(composer().value).toBe('two eggs')
})

// The page asks anew when the user comes back while a question still waits
// (ChatProxyAnswer.test.tsx). The read of the conversation is not cancelled with the question,
// so it can end after that, for a question that the page no longer waits for.
it('does not use a conversation that arrives for a question the page has asked anew', async () => {
  const late = deferred<Message[]>()
  vi.mocked(api.loadChatHistory).mockReturnValueOnce(late.promise).mockResolvedValueOnce(SAVED)
  vi.mocked(api.loadMessageOutcome).mockResolvedValue({ state: 'unknown', remembersForMs: 0 })
  await openAppAndSend('two eggs')
  // Start-up, and the read for the first question, which still waits.
  expect(api.loadChatHistory).toHaveBeenCalledTimes(2)

  await pageBecomes('hidden')
  await pageBecomes('visible')
  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(2)
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()

  await act(async () => {
    late.resolve([])
  })

  // The conversation of the second question stays, with one line about the message.
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.getAllByText(CANNOT_TELL)).toHaveLength(1)
  expect(composer().value).toBe('two eggs')
})

// The browser's next task: by then the page's own code for an answer has run to its end.
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// The answer about the message and the user's return can come in the same instant, before the
// screen is drawn anew. A page that a phone wakes up gets both together. React draws nothing
// before the outer `act` ends, so the two tests below hold the page in that instant.
it('shows the reply once when the user comes back in the instant after the answer about the message', async () => {
  const first = deferred<api.MessageOutcome>()
  vi.mocked(api.loadMessageOutcome).mockReturnValueOnce(first.promise).mockResolvedValue(ANSWERED)
  await openAppAndSend('two eggs')

  await act(async () => {
    first.resolve(ANSWERED)
    await nextTask()
    await pageBecomes('visible')
  })

  // The message is settled, so the return starts no second question.
  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(1)
  expect(screen.getAllByText('Recorded two eggs.')).toHaveLength(1)
  expect(composer().disabled).toBe(false)
})

it('gives a waiting question up at the moment the user comes back, so an answer that lands next is not used', async () => {
  const first = deferred<api.MessageOutcome>()
  vi.mocked(api.loadMessageOutcome).mockReturnValueOnce(first.promise).mockResolvedValue(ANSWERED)
  await openAppAndSend('two eggs')
  const firstQuestion = vi.mocked(api.loadMessageOutcome).mock.calls[0][1]

  await act(async () => {
    await pageBecomes('visible')
    // Given up at the return itself, and not when React next cleans up.
    expect(firstQuestion.aborted).toBe(true)
    first.resolve(ANSWERED)
    await nextTask()
  })

  // The reply on the screen is the one that the question asked anew got.
  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(2)
  expect(screen.getAllByText('Recorded two eggs.')).toHaveLength(1)
  expect(composer().disabled).toBe(false)
})

it('asks only when the user is back on the page, and keeps the composer closed meanwhile', async () => {
  vi.mocked(api.loadMessageOutcome).mockResolvedValue(ANSWERED)
  await pageBecomes('hidden')

  await openAppAndSend('two eggs')

  expect(api.loadMessageOutcome).not.toHaveBeenCalled()
  expect(screen.getByText(CHECKING)).toBeTruthy()
  expect(composer().disabled).toBe(true)

  await pageBecomes('visible')

  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(composer().disabled).toBe(false)
})

// A chat request that waits until the test answers it. It ends as cut off when the page cancels
// it, as the real request does (tests/api.test.ts).
function waitingChatRequest() {
  const answer = deferred<Message>()
  vi.mocked(api.sendMessage).mockImplementation((_id, _text, signal) => {
    signal.addEventListener('abort', () => answer.reject(new api.ChatCutOffError()))
    return answer.promise
  })
  return answer
}

const thinking = () => screen.queryByText('Thinking...', { selector: '.loading-bubble' })

// A phone that put the page to sleep can leave the request waiting: it neither fails nor is
// answered. Without the cancelling, the screen would stay at "Thinking..." for ever.
it('settles a chat request that still waits when the user comes back to the page', async () => {
  waitingChatRequest()
  // The question waits on the backend until the run has ended.
  const outcome = deferred<api.MessageOutcome>()
  vi.mocked(api.loadMessageOutcome).mockReturnValue(outcome.promise)
  await openAppAndSend('two eggs')

  await pageBecomes('hidden')
  // Going away cancels nothing: the answer may still come.
  expect(thinking()).toBeTruthy()
  expect(api.loadMessageOutcome).not.toHaveBeenCalled()

  await pageBecomes('visible')

  expect(thinking()).toBeNull()
  expect(api.loadMessageOutcome).toHaveBeenCalledWith(sentId(), expect.any(AbortSignal))
  expect(screen.getByText(CHECKING)).toBeTruthy()
  expect(composer().disabled).toBe(true)

  await act(async () => {
    outcome.resolve(ANSWERED)
  })

  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.queryByText(/^Error:/)).toBeNull()
  expect(screen.queryByText(ABOUT_THE_MESSAGE)).toBeNull()
  expect(composer().disabled).toBe(false)
  expect(composer().value).toBe('')
})

it('shows a chat as usual that was answered while the page was away', async () => {
  const answer = waitingChatRequest()
  await openAppAndSend('two eggs')

  await pageBecomes('hidden')
  await act(async () => {
    answer.resolve({ id: 'reply-1', role: 'assistant', content: 'Recorded two eggs.' })
  })
  await pageBecomes('visible')

  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.getAllByText('two eggs')).toHaveLength(1)
  // Nothing was cut off, so nothing is asked and nothing is said about the message.
  expect(api.loadMessageOutcome).not.toHaveBeenCalled()
  expect(screen.queryByText(ABOUT_THE_MESSAGE)).toBeNull()
  expect(composer().disabled).toBe(false)
})

// No answer to the question: the request failed, or something other than the backend answered.
const noAnswerThenAnswered = () =>
  vi.mocked(api.loadMessageOutcome).mockRejectedValueOnce(new Error('still no network')).mockResolvedValueOnce(ANSWERED)

it('keeps the composer closed when the question gets no answer, and asks again when asked', async () => {
  noAnswerThenAnswered()

  await openAppAndSend('two eggs')

  expect(screen.getByRole('alert').textContent).toContain(COULD_NOT_FIND_OUT)
  // The closed composer does not claim that Tyler is still working on an answer.
  expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy()
  expect(composer().disabled).toBe(true)
  // Nothing is given back while it is not known what became of the message.
  expect(composer().value).toBe('')

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  })

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(composer().disabled).toBe(false)
})

// The run of a cut-off message can still be going on the server. What the server then says about
// the message is added below the conversation, and would stand alone on a screen that was cleared.
it('keeps "Clear conversation" closed until a cut-off message is settled', async () => {
  const clearButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Clear conversation' })
  const first = deferred<api.MessageOutcome>()
  vi.mocked(api.loadMessageOutcome).mockReturnValueOnce(first.promise).mockResolvedValue(ANSWERED)

  await openAppAndSend('two eggs')

  // While the page asks.
  expect(screen.getByText(CHECKING)).toBeTruthy()
  expect(clearButton().disabled).toBe(true)

  await act(async () => {
    first.reject(new Error('no answer'))
  })

  // While the page could not find out.
  expect(screen.getByRole('alert').textContent).toContain(COULD_NOT_FIND_OUT)
  expect(clearButton().disabled).toBe(true)

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  })

  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(clearButton().disabled).toBe(false)
})

it('asks again by itself when the browser reports the network back', async () => {
  noAnswerThenAnswered()
  await openAppAndSend('two eggs')
  expect(screen.getByRole('alert')).toBeTruthy()

  await act(async () => {
    window.dispatchEvent(new Event('online'))
  })

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
})

it('asks again when the user comes back to the page after a question without an answer', async () => {
  noAnswerThenAnswered()
  await openAppAndSend('two eggs')
  expect(screen.getByRole('alert')).toBeTruthy()

  await pageBecomes('hidden')
  // A page that nobody looks at sends nothing.
  expect(api.loadMessageOutcome).toHaveBeenCalledTimes(1)

  await pageBecomes('visible')

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
})

// A message that was given back is the composer's own draft from then on (#134). The chat screen
// is taken down while Settings or Workouts is open, so the way back to Chat mounts a new composer.
async function open(view: 'Chat' | 'Settings') {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: new RegExp(view) }))
  })
}

const NOTHING_WAS_SAVED: api.MessageOutcome = { state: 'failed', saved: false }

it.each<[string, () => Promise<void> | void]>([
  [
    'sent it and got an answer',
    async () => {
      await send('two eggs')
      expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
    },
  ],
  ['changed it', () => void fireEvent.change(composer(), { target: { value: 'two eggs and toast' } })],
  ['deleted it', () => void fireEvent.change(composer(), { target: { value: '' } })],
  // A draft does not outlast the chat screen, given back or typed.
  ['left it as it was', () => {}],
])('shows a given-back message once: the message field is empty back in Chat after the user %s', async (_, use) => {
  vi.mocked(api.sendMessage).mockRejectedValueOnce(new api.ChatCutOffError()).mockResolvedValueOnce(ANSWERED.reply)
  vi.mocked(api.loadMessageOutcome).mockResolvedValue(NOTHING_WAS_SAVED)
  await openAppAndSend('two eggs')
  expect(composer().value).toBe('two eggs')

  await use()
  await open('Settings')
  await open('Chat')

  expect(composer().value).toBe('')
})

// The answer about the message can come while another screen is open. No composer is there to
// take the text then, so the text waits for the one that the way back to Chat mounts.
it('keeps a message that was given back while another screen was open, until Chat is open again', async () => {
  const outcome = deferred<api.MessageOutcome>()
  vi.mocked(api.loadMessageOutcome).mockReturnValue(outcome.promise)
  await openAppAndSend('two eggs')
  await open('Settings')
  await act(async () => {
    outcome.resolve(NOTHING_WAS_SAVED)
  })

  await open('Chat')

  expect(composer().value).toBe('two eggs')
  expect(composer().disabled).toBe(false)
})
