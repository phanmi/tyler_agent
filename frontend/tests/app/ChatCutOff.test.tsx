import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import App from '../../src/App'
import type { Message } from '../../src/types'
import { deferred } from '../helpers/deferred'

// A chat request that ends without an answer, as when a phone puts the page to sleep. The
// server may still have answered the message, so the page reads the server's state again.
vi.mock('../../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/api')>()
  return {
    ...actual,
    loadLlmSettings: vi.fn(),
    loadChatHistory: vi.fn(),
    sendMessage: vi.fn(),
    loadFoodByDate: vi.fn(),
  }
})
vi.mock('react-calendar', () => ({ default: () => null }))

// What the server has once it finished the run whose request was cut off.
const SAVED: Message[] = [
  { id: 'saved-1', role: 'user', content: 'two eggs' },
  { id: 'saved-2', role: 'assistant', content: 'Recorded two eggs.' },
]
const NOTICE = /The connection was lost while Tyler was answering/
const UNANSWERED_NOTICE = /Tyler did not answer your message/
const LOADING_AGAIN = /Loading the conversation again/

const composer = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/Write a message/)

async function openAppAndSend(text: string) {
  await act(async () => {
    render(<App />)
  })
  fireEvent.change(composer(), { target: { value: text } })
  await act(async () => {
    fireEvent.submit(composer().closest('form')!)
  })
}

// jsdom's page is always visible, so a test says when the phone puts the page away.
async function pageBecomes(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
  vi.mocked(api.loadLlmSettings).mockRejectedValue(new Error('not needed here'))
  vi.mocked(api.loadFoodByDate).mockResolvedValue([])
  vi.mocked(api.sendMessage).mockRejectedValue(new api.ChatCutOffError())
  // The first read is the one at start-up, before anything was sent.
  vi.mocked(api.loadChatHistory).mockResolvedValueOnce([])
})
afterEach(() => {
  cleanup()
  vi.mocked(api.loadChatHistory).mockReset()
  // Back to jsdom's own, visible page.
  Reflect.deleteProperty(document, 'visibilityState')
})

it('loads the conversation and the day’s records again, and shows no error to send again', async () => {
  vi.mocked(api.loadChatHistory).mockResolvedValueOnce(SAVED)

  await openAppAndSend('two eggs')

  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.getByText(NOTICE)).toBeTruthy()
  expect(screen.queryByText(/^Error:/)).toBeNull()
  // The message is shown once, from the server's conversation, not also as it was typed.
  expect(screen.getAllByText('two eggs')).toHaveLength(1)
  // Once at start-up and once more for the records that the finished run may have saved.
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(2)
  expect(composer().disabled).toBe(false)
  // Tyler answered the message, so it is not offered for sending again.
  expect(composer().value).toBe('')
})

// The message never arrived, or its run failed: the server's conversation does not end with it.
const OLDER: Message[] = [
  { id: 'older-1', role: 'user', content: 'one apple' },
  { id: 'older-2', role: 'assistant', content: 'Recorded one apple.' },
]

it.each([
  ['an older exchange', OLDER],
  ['nothing', []],
])(
  'gives a message back to the composer when the server’s conversation ends with %s, and says so',
  async (_, saved) => {
    vi.mocked(api.loadChatHistory).mockResolvedValueOnce(saved)

    await openAppAndSend('two eggs')

    expect(composer().value).toBe('two eggs')
    expect(composer().disabled).toBe(false)
    expect(screen.getByText(UNANSWERED_NOTICE)).toBeTruthy()
    // The line does not claim that Tyler was answering.
    expect(screen.queryByText(NOTICE)).toBeNull()
    expect(screen.queryByText(/^Error:/)).toBeNull()
  },
)

it('waits until the user is back on the page, and keeps the composer closed meanwhile', async () => {
  vi.mocked(api.loadChatHistory).mockResolvedValueOnce(SAVED)
  await pageBecomes('hidden')

  await openAppAndSend('two eggs')

  expect(api.loadChatHistory).toHaveBeenCalledTimes(1)
  expect(screen.getByText(LOADING_AGAIN)).toBeTruthy()
  expect(composer().disabled).toBe(true)

  await pageBecomes('visible')

  expect(api.loadChatHistory).toHaveBeenCalledTimes(2)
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
  vi.mocked(api.loadChatHistory).mockResolvedValueOnce(SAVED)
  await openAppAndSend('two eggs')

  await pageBecomes('hidden')
  // Going away cancels nothing: the answer may still come.
  expect(thinking()).toBeTruthy()
  expect(api.loadChatHistory).toHaveBeenCalledTimes(1)

  await pageBecomes('visible')

  expect(thinking()).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.queryByText(/^Error:/)).toBeNull()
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
  // The message stays as it was typed, and nothing says that a connection was lost.
  expect(screen.getAllByText('two eggs')).toHaveLength(1)
  expect(screen.queryByText(NOTICE)).toBeNull()
  // Start-up only: the conversation was not read again.
  expect(api.loadChatHistory).toHaveBeenCalledTimes(1)
  expect(composer().disabled).toBe(false)
})

it('keeps the composer closed when the reload fails, and loads again when asked', async () => {
  vi.mocked(api.loadChatHistory).mockRejectedValueOnce(new Error('still no network')).mockResolvedValueOnce(SAVED)

  await openAppAndSend('two eggs')

  expect(screen.getByRole('alert').textContent).toContain('could not be loaded again')
  // The closed composer does not claim that Tyler is still working on an answer.
  expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy()
  expect(composer().disabled).toBe(true)
  expect(screen.queryByText(NOTICE)).toBeNull()

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  })

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(composer().disabled).toBe(false)
})

it('loads again by itself when the browser reports the network back', async () => {
  vi.mocked(api.loadChatHistory).mockRejectedValueOnce(new Error('still no network')).mockResolvedValueOnce(SAVED)
  await openAppAndSend('two eggs')
  expect(screen.getByRole('alert')).toBeTruthy()

  await act(async () => {
    window.dispatchEvent(new Event('online'))
  })

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
})

it('loads again when the user comes back to the page after a failed reload', async () => {
  vi.mocked(api.loadChatHistory).mockRejectedValueOnce(new Error('still no network')).mockResolvedValueOnce(SAVED)
  await openAppAndSend('two eggs')
  expect(screen.getByRole('alert')).toBeTruthy()

  await pageBecomes('hidden')
  // Start-up and the failed reload. A page that nobody looks at sends nothing.
  expect(api.loadChatHistory).toHaveBeenCalledTimes(2)

  await pageBecomes('visible')

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
})
