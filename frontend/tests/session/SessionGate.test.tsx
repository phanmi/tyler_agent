import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SessionGate from '../../src/components/session/SessionGate'
import type { StartMode } from '../../src/startup'
import { deferred } from '../helpers/deferred'

vi.mock('react-calendar', () => ({ default: () => null }))

const TOKEN = '0123456789abcdef'.repeat(4)
const ANOTHER_TOKEN = 'f'.repeat(64)
// What Settings says after a sign-out that no answer confirmed.
const SIGN_OUT_NOT_CONFIRMED = /Could not confirm the sign-out, so this browser may still be signed in/

const provider = (id: string, name: string, model: string) => ({
  id,
  name,
  model,
  defaultModel: model,
  suggestedModels: [model],
  modelLabels: {},
  configured: true,
})
const SETTINGS = {
  activeProvider: 'openai',
  providers: [
    provider('openai', 'OpenAI', 'gpt-6-sol'),
    provider('anthropic', 'Claude', 'claude-sonnet-5-5'),
    provider('deepseek', 'DeepSeek', 'deepseek-flash'),
  ],
}
const PROFILE = { User: { Name: '', Gender: '', Age: null, JobType: '' }, Other: { Info: '', expectationFromLLM: '' } }

interface Call {
  method: string
  url: string
  // What the page sent in X-Tyler-Token, if anything.
  token: string | null
  body: unknown
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const signedInAnswer = () => new Response(null, { status: 204 })
// The access-token filter's 401, with the header that marks it.
const refusal = () =>
  new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    headers: { 'WWW-Authenticate': 'TylerToken' },
  })

interface FakeBackend {
  // Whether the browser holds a cookie the backend accepts. The page never sees the cookie itself.
  accepts: boolean
  calls: Call[]
  // Lets a test answer a request its own way; undefined leaves it to the usual answers. The
  // signal is the request's, for an answer that waits until the page cancels the request.
  takeOver: (call: Call, signal: AbortSignal) => Promise<Response> | undefined
  sessionCalls: () => Call[]
}

// Stands in for the backend behind fetch, so the real API module and its handling of a refusal run.
function startBackend(accepts: boolean): FakeBackend {
  const backend: FakeBackend = {
    accepts,
    calls: [],
    takeOver: () => undefined,
    sessionCalls: () => backend.calls.filter((call) => call.url === '/api/session'),
  }
  const answer = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const call: Call = {
      method: init.method ?? 'GET',
      url,
      token: new Headers(init.headers).get('X-Tyler-Token'),
      body: init.body ?? null,
    }
    backend.calls.push(call)
    const taken = backend.takeOver(call, init.signal!)
    if (taken) return taken
    const route = `${call.method} ${url.split('?')[0]}`
    if (route === 'POST /api/session') {
      if (call.token !== TOKEN) return refusal()
      backend.accepts = true
      return signedInAnswer()
    }
    if (!backend.accepts) return refusal()
    switch (route) {
      case 'DELETE /api/session':
        backend.accepts = false
        return signedInAnswer()
      case 'GET /api/agent/history':
      case 'GET /api/food':
        return json([])
      case 'GET /api/llm/settings':
        return json(SETTINGS)
      case 'GET /api/userinfo':
        return json(PROFILE)
      default:
        throw new Error(`Unexpected request: ${route}`)
    }
  }
  vi.stubGlobal('fetch', vi.fn(answer))
  return backend
}

function open(startMode: StartMode, accepts: boolean) {
  const backend = startBackend(accepts)
  render(<SessionGate startMode={startMode} />)
  return backend
}

const tokenField = () => screen.getByLabelText<HTMLInputElement>('Access token')
const tokenScreenShown = () => screen.queryByLabelText('Access token') !== null
// The sidebar stands for the app: the token screen has none.
const appShown = () => screen.queryByRole('navigation') !== null

async function submitToken(value: string) {
  fireEvent.change(tokenField(), { target: { value } })
  await act(async () => {
    fireEvent.submit(tokenField().closest('form')!)
  })
}

async function openSettings() {
  fireEvent.click(await screen.findByRole('button', { name: /Settings/ }))
  return screen.findByRole('button', { name: 'Sign out' })
}

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('a page that a web server serves', () => {
  it('asks for the access token in place of the app when the browser is not signed in', async () => {
    const backend = open('served', false)

    expect(await screen.findByLabelText('Access token')).toBeTruthy()
    expect(appShown()).toBe(false)
    // It called its own origin, and had no token to send.
    expect(backend.calls.length).toBeGreaterThan(0)
    expect(backend.calls.every((call) => call.url.startsWith('/api/') && call.token === null)).toBe(true)
  })

  it('goes straight to the app, with no request about signing in, when the browser is still signed in', async () => {
    const backend = open('served', true)

    expect(await screen.findByRole('navigation')).toBeTruthy()
    await waitFor(() => expect(backend.calls).toHaveLength(3))
    expect(tokenScreenShown()).toBe(false)
    expect(backend.sessionCalls()).toEqual([])
  })

  it('opens the app on the right token, which goes once in the header and is kept nowhere', async () => {
    const backend = open('served', false)
    await screen.findByLabelText('Access token')

    // Pasted with the space and the line break a note app leaves around it.
    await submitToken(`  ${TOKEN}\n`)

    expect(await screen.findByRole('navigation')).toBeTruthy()
    expect(tokenScreenShown()).toBe(false)
    expect(backend.sessionCalls()).toEqual([{ method: 'POST', url: '/api/session', token: TOKEN, body: null }])
    // The app loads its data again now that the backend accepts the browser.
    await waitFor(() => expect(backend.calls.filter((call) => call.url === '/api/agent/history')).toHaveLength(2))
    const others = backend.calls.filter((call) => call.url !== '/api/session')
    expect(others.some((call) => call.token !== null || call.url.includes(TOKEN))).toBe(false)
    expect(document.body.innerHTML).not.toContain(TOKEN)
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })

  it('says so when the token is wrong, stays signed out, and keeps what was entered', async () => {
    const backend = open('served', false)
    await screen.findByLabelText('Access token')

    await submitToken(ANOTHER_TOKEN)

    expect((await screen.findByRole('alert')).textContent).toBe("This is not the server's access token.")
    expect(tokenField().value).toBe(ANOTHER_TOKEN)
    expect(tokenField().getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(tokenField())
    expect(appShown()).toBe(false)
    expect(backend.accepts).toBe(false)
  })

  it('does not send a value that cannot be a token', async () => {
    const backend = open('served', false)
    await screen.findByLabelText('Access token')

    await submitToken('not a token')

    expect((await screen.findByRole('alert')).textContent).toContain('64 characters')
    expect(backend.sessionCalls()).toEqual([])
  })

  it('signs in once when the form is submitted again before the first answer', async () => {
    const backend = open('served', false)
    await screen.findByLabelText('Access token')
    const first = deferred<Response>()
    backend.takeOver = (call) => (call.url === '/api/session' ? first.promise : undefined)

    await submitToken(TOKEN)
    await submitToken(TOKEN)

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Signing in…' }).disabled).toBe(true)
    expect(backend.sessionCalls()).toHaveLength(1)

    backend.accepts = true
    await act(async () => first.resolve(signedInAnswer()))
    expect(await screen.findByRole('navigation')).toBeTruthy()
  })

  it('tells an unreachable server from a wrong token, and signs in on the next try', async () => {
    const backend = open('served', false)
    await screen.findByLabelText('Access token')
    backend.takeOver = (call) =>
      call.url === '/api/session' ? Promise.reject(new TypeError('Failed to fetch')) : undefined

    await submitToken(TOKEN)

    expect((await screen.findByRole('alert')).textContent).toContain('Could not reach the server')
    expect(tokenField().value).toBe(TOKEN)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sign in' }).disabled).toBe(false)

    backend.takeOver = () => undefined
    await submitToken(TOKEN)
    expect(await screen.findByRole('navigation')).toBeTruthy()
  })

  it('asks for the token again when the server stops accepting the browser', async () => {
    const backend = open('served', true)
    await screen.findByRole('navigation')
    await waitFor(() => expect(backend.calls).toHaveLength(3))

    // The token was replaced on the server, or the cookie ran out. The next request finds out.
    backend.accepts = false
    fireEvent.click(screen.getByRole('button', { name: /Settings/ }))

    expect(await screen.findByLabelText('Access token')).toBeTruthy()
    expect(appShown()).toBe(false)
  })

  it('keeps the browser signed in when a request fails with a 401 of its own', async () => {
    const backend = open('served', true)
    const input = await screen.findByPlaceholderText<HTMLTextAreaElement>(/Write a message/)
    await waitFor(() => expect(input.disabled).toBe(false))
    // A model provider that rejects its API key: a 401 without the access-token marker.
    backend.takeOver = (call) =>
      call.url === '/api/agent/chat' ? Promise.resolve(json({ error: 'This API key is invalid' }, 401)) : undefined

    fireEvent.change(input, { target: { value: 'hello' } })
    await act(async () => {
      fireEvent.submit(input.closest('form')!)
    })

    expect(await screen.findByText('Error: This API key is invalid')).toBeTruthy()
    expect(appShown()).toBe(true)
    expect(tokenScreenShown()).toBe(false)
  })

  it('ignores a refusal that answers a request sent before signing in', async () => {
    const backend = startBackend(false)
    const slow = deferred<Response>()
    let held = false
    backend.takeOver = (call) => {
      if (call.url !== '/api/agent/history' || held) return undefined
      held = true
      return slow.promise
    }
    render(<SessionGate startMode="served" />)
    // The other start-up requests are refused at once and bring up the token screen.
    await screen.findByLabelText('Access token')
    await submitToken(TOKEN)
    await screen.findByRole('navigation')

    await act(async () => slow.resolve(refusal()))

    expect(appShown()).toBe(true)
    expect(tokenScreenShown()).toBe(false)
  })

  it('signs out from Settings, after which the browser has to sign in again', async () => {
    const backend = open('served', true)

    fireEvent.click(await openSettings())

    expect(await screen.findByLabelText('Access token')).toBeTruthy()
    expect(appShown()).toBe(false)
    expect(backend.sessionCalls()).toEqual([{ method: 'DELETE', url: '/api/session', token: null, body: null }])
    expect(backend.accepts).toBe(false)
  })

  it('says that the sign-out is not confirmed when it cannot reach the server, and keeps the app open', async () => {
    const backend = open('served', true)
    const signOut = await openSettings()
    backend.takeOver = (call) =>
      call.method === 'DELETE' ? Promise.reject(new TypeError('Failed to fetch')) : undefined

    fireEvent.click(signOut)

    expect(await screen.findByText(SIGN_OUT_NOT_CONFIRMED)).toBeTruthy()
    expect(appShown()).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sign out' }).disabled).toBe(false)
    expect(backend.accepts).toBe(true)
  })

  // The backend records a sign-out before it answers. An answer that is lost on its way leaves a
  // browser that the server has signed out, while the page saw its request fail.
  it('claims no sign-in after a sign-out whose answer was lost, and the next press shows the token screen', async () => {
    const backend = open('served', true)
    const signOut = await openSettings()
    backend.takeOver = (call) => {
      if (call.method !== 'DELETE' || !backend.accepts) return undefined
      backend.accepts = false
      return Promise.reject(new TypeError('Failed to fetch'))
    }

    fireEvent.click(signOut)

    expect(await screen.findByText(SIGN_OUT_NOT_CONFIRMED)).toBeTruthy()
    expect(appShown()).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByLabelText('Access token')).toBeTruthy()
    expect(appShown()).toBe(false)
  })

  // Signing out cancels a chat that is under way, and the backend finishes its run all the same.
  // So the page must not show an error that invites sending the message again.
  it('asks what became of the message when a sign-out that failed had cancelled its chat', async () => {
    const backend = open('served', true)
    const composer = await screen.findByPlaceholderText(/Write a message/)
    await waitFor(() => expect(composer).toHaveProperty('disabled', false))
    backend.takeOver = (call, signal) => {
      // The chat gets no answer. It ends when the page cancels it, as a browser ends a request.
      if (call.url === '/api/agent/chat') {
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason as Error)))
      }
      if (call.method === 'DELETE') return Promise.reject(new TypeError('Failed to fetch'))
      // What the backend says about the message once its run has ended.
      if (call.url.startsWith('/api/agent/chat/')) {
        return Promise.resolve(json({ state: 'answered', reply: 'Recorded two eggs.' }))
      }
      return undefined
    }
    fireEvent.change(composer, { target: { value: 'two eggs' } })
    fireEvent.submit(composer.closest('form')!)

    fireEvent.click(await openSettings())

    expect(await screen.findByText(SIGN_OUT_NOT_CONFIRMED)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Chat/ }))
    expect(await screen.findByText('Recorded two eggs.')).toBeTruthy()
    expect(screen.queryByText(/^Error:/)).toBeNull()
  })
})

describe('the desktop app and browser development', () => {
  it.each<StartMode>(['desktop', 'development'])(
    'a %s page never shows the token screen or a sign-out, even when the backend refuses it',
    async (startMode) => {
      open(startMode, false)
      await screen.findByRole('navigation')

      fireEvent.click(screen.getByRole('button', { name: /Settings/ }))

      // The refusal has arrived: Settings reports it as the failed load it is.
      expect((await screen.findByRole('alert')).textContent).toContain('Unauthorized')
      expect(appShown()).toBe(true)
      expect(tokenScreenShown()).toBe(false)
      expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
    },
  )
})
