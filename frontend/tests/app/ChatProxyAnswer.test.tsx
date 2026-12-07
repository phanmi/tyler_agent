import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../src/App'

// The page with its own HTTP layer, against a stand-in for what answers its requests. The other
// tests of a cut-off chat put a stand-in in the HTTP layer's place (ChatCutOff.test.tsx).
vi.mock('react-calendar', () => ({ default: () => null }))

const CHAT = '/api/agent/chat'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

// A proxy answers the chat request in the backend's place, with an error that has no body, as
// when the backend behind it is restarted. The backend runs the message all the same, and
// answers the question about it.
function proxyThatAnswersTheChatRequest() {
  const sentUnder: string[] = []
  const askedAbout: string[] = []
  const answer = (url: string, init: RequestInit = {}) => {
    if (url === CHAT && init.method === 'POST') {
      sentUnder.push((JSON.parse(init.body as string) as { messageId: string }).messageId)
      return new Response(null, { status: 502 })
    }
    if (url.startsWith(`${CHAT}/`)) {
      askedAbout.push(url.slice(CHAT.length + 1))
      return json({ state: 'answered', reply: 'Recorded two eggs.' })
    }
    if (url === '/api/agent/history' || url.startsWith('/api/food')) return json([])
    // The provider settings: the chat is allowed without them.
    return json({ error: 'not needed here' }, 500)
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => answer(url, init)),
  )
  return { sentUnder, askedAbout }
}

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('asks what became of a message whose request a proxy answered with an error, and shows no error', async () => {
  const proxy = proxyThatAnswersTheChatRequest()
  await act(async () => {
    render(<App />)
  })
  const composer = await screen.findByPlaceholderText<HTMLTextAreaElement>(/Write a message/)
  await vi.waitFor(() => expect(composer.disabled).toBe(false))

  fireEvent.change(composer, { target: { value: 'two eggs' } })
  fireEvent.submit(composer.closest('form')!)

  expect(await screen.findByText('Recorded two eggs.')).toBeTruthy()
  expect(screen.queryByText(/^Error:/)).toBeNull()
  // The page asked about the message by the ID that it sent it under.
  expect(proxy.sentUnder).toHaveLength(1)
  expect(proxy.askedAbout).toEqual(proxy.sentUnder)
})
