import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../src/App'
import { pageBecomes, restorePageVisibility } from '../helpers/pageVisibility'

// The page with its own HTTP layer, against a stand-in for what answers its requests. The other
// tests of a cut-off chat put a stand-in in the HTTP layer's place (ChatCutOff.test.tsx).
vi.mock('react-calendar', () => ({ default: () => null }))

const CHAT = '/api/agent/chat'

type Answer = (init: RequestInit) => Response | Promise<Response>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

// A proxy answers in the backend's place, with an error that has no body, as when the backend
// behind it is restarted. The backend runs the message all the same.
const proxyError: Answer = () => new Response(null, { status: 502 })
const answered: Answer = () => json({ state: 'answered', reply: 'Recorded two eggs.' })
// No answer comes. The request ends when the page cancels it, as a browser ends one.
const waitsForEver: Answer = (init) =>
  new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error)))

// What answers the page's requests. A test says how the chat request and the question about a
// message are answered. Everything else is answered as by a Tyler that has nothing saved.
function standIn(chat: Answer, question: Answer) {
  const sentUnder: string[] = []
  const questions: { about: string; signal: AbortSignal }[] = []
  const answer = (url: string, init: RequestInit = {}) => {
    if (url === CHAT && init.method === 'POST') {
      sentUnder.push((JSON.parse(init.body as string) as { messageId: string }).messageId)
      return chat(init)
    }
    if (url.startsWith(`${CHAT}/`)) {
      questions.push({ about: url.slice(CHAT.length + 1), signal: init.signal! })
      return question(init)
    }
    if (url === '/api/agent/history' || url.startsWith('/api/food')) return json([])
    // The provider settings: the chat is allowed without them.
    return json({ error: 'not needed here' }, 500)
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => answer(url, init)),
  )
  return { sentUnder, questions }
}

async function openAppAndSend(text: string) {
  await act(async () => {
    render(<App />)
  })
  const composer = await screen.findByPlaceholderText<HTMLTextAreaElement>(/Write a message/)
  await vi.waitFor(() => expect(composer.disabled).toBe(false))
  fireEvent.change(composer, { target: { value: text } })
  fireEvent.submit(composer.closest('form')!)
}

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  restorePageVisibility()
})

it('asks what became of a message whose request a proxy answered with an error, and shows no error', async () => {
  const server = standIn(proxyError, answered)

  await openAppAndSend('two eggs')

  expect(await screen.findByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.queryByText(/^Error:/)).toBeNull()
  // The page asked about the message by the ID that it sent it under.
  expect(server.sentUnder).toHaveLength(1)
  expect(server.questions.map((question) => question.about)).toEqual(server.sentUnder)
})

// The question waits on the backend for as long as the run takes. A phone that puts the page to
// sleep meanwhile can leave it waiting for ever, and the screen at "Checking with the server...".
it('cancels a question that still waits when the user comes back to the page, and asks anew', async () => {
  let asked = 0
  const server = standIn(proxyError, (init) => (asked++ === 0 ? waitsForEver(init) : answered(init)))
  await openAppAndSend('two eggs')
  await vi.waitFor(() => expect(server.questions).toHaveLength(1))

  await pageBecomes('hidden')
  // Going away cancels nothing: the answer may still come.
  expect(server.questions[0].signal.aborted).toBe(false)

  await pageBecomes('visible')

  expect(server.questions[0].signal.aborted).toBe(true)
  expect(await screen.findAllByText('Recorded two eggs.')).toHaveLength(1)
  // Both questions are about the one message that was sent.
  expect(server.questions.map((question) => question.about)).toEqual([server.sentUnder[0], server.sentUnder[0]])
  expect(screen.getByPlaceholderText<HTMLTextAreaElement>(/Write a message/).disabled).toBe(false)
})
