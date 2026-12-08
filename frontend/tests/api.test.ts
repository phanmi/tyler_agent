import { afterEach, describe, expect, it, vi } from 'vitest'
import { deferred } from './helpers/deferred'

const TOKEN = '0123456789abcdef'.repeat(4)
// A chat message's ID as the page makes it, and the signal of a caller that does not cancel.
const MESSAGE_ID = '0123456789abcdef'.repeat(2)
const notCancelled = () => new AbortController().signal

// Each test loads a fresh module so the configured address and token do not leak between tests.
async function freshApi() {
  vi.resetModules()
  return import('../src/api')
}

function stubFetch(body: unknown = { provider: 'anthropic', configured: true }, status = 200) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const provider = (id: string, name: string, model: string) => ({
  id,
  name,
  model,
  defaultModel: model,
  suggestedModels: [model],
  modelLabels: {},
  configured: false,
})
const SETTINGS = {
  activeProvider: 'openai',
  providers: [
    provider('openai', 'OpenAI', 'gpt-6-sol'),
    provider('anthropic', 'Claude', 'claude-sonnet-5-5'),
    provider('deepseek', 'DeepSeek', 'deepseek-flash'),
  ],
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('backend access token', () => {
  it('is sent on every request once configured', async () => {
    const api = await freshApi()
    const fetchMock = stubFetch()
    api.configureApiBaseUrl('http://127.0.0.1:43210/', TOKEN)

    await api.saveProviderKey('anthropic', 'SYNTHETIC_KEY')

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:43210/api/llm/keys/anthropic')
    expect(init.method).toBe('PUT')
    const headers = new Headers(init.headers)
    expect(headers.get(api.ACCESS_TOKEN_HEADER)).toBe(TOKEN)
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  // tests/startup.test.ts covers the pages that call their own origin and send no token.

  it.each(['', 'short', TOKEN.toUpperCase(), TOKEN + '0'])('rejects a malformed token %#', async (token) => {
    const api = await freshApi()
    expect(() => api.configureApiBaseUrl('http://127.0.0.1:43210/', token)).toThrow('Invalid backend access token')
  })
})

describe('a refusal of the access token', () => {
  const answer = (headers: Record<string, string>) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers })),
    )

  // tests/session/SessionGate.test.tsx covers what the page does with it.
  it('is reported for the access-token challenge only, and to no listener that unsubscribed', async () => {
    const api = await freshApi()
    const listener = vi.fn()
    const unsubscribe = api.onUnauthorized(listener)

    answer({ 'WWW-Authenticate': 'Basic realm="proxy"' })
    await expect(api.loadLlmSettings()).rejects.toThrow('Unauthorized')
    expect(listener).not.toHaveBeenCalled()

    answer({ 'WWW-Authenticate': 'TylerToken' })
    await expect(api.loadLlmSettings()).rejects.toThrow('Unauthorized')
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    await expect(api.loadLlmSettings()).rejects.toThrow('Unauthorized')
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('signing out', () => {
  // What a request that signing out cancelled fails with.
  const CANCELLED = 'Cancelled because this browser signed out'

  // A backend that answers nothing by itself. A request ends when its signal cancels it, as a
  // browser ends one, and signing out ends when the test answers it.
  function slowBackend() {
    const signals = new Map<string, AbortSignal>()
    const signOutAnswer = deferred<Response>()
    const request = (url: string, init: RequestInit = {}) => {
      const signal = init.signal!
      signals.set(`${init.method ?? 'GET'} ${url}`, signal)
      if (init.method === 'DELETE' && url === '/api/session') return signOutAnswer.promise
      return new Promise<Response>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason as Error))
      })
    }
    vi.stubGlobal('fetch', vi.fn(request))
    return { cancelled: (route: string) => signals.get(route)!.aborted, signOutAnswer }
  }

  // The backend renews the sign-in cookie on every answer, so one that came in after signing out
  // would give the browser the old cookie back, in the place of the cookie of a sign-in that
  // followed. tests/session/SessionGate.test.tsx covers what the page shows.
  it('cancels the requests under way and those begun while the backend answers, and no later one', async () => {
    const api = await freshApi()
    const backend = slowBackend()
    const chat = api.sendMessage(MESSAGE_ID, 'hello', notCancelled())

    const signedOut = api.signOut()

    expect(backend.cancelled('POST /api/agent/chat')).toBe(true)
    expect(backend.cancelled('DELETE /api/session')).toBe(false)
    // The backend still finishes the run, so the chat is reported as cut off, not as an error.
    await expect(chat).rejects.toBeInstanceOf(api.ChatCutOffError)

    const profile = api.loadUserInfo()
    expect(backend.cancelled('GET /api/userinfo')).toBe(false)
    backend.signOutAnswer.resolve(new Response(null, { status: 204 }))
    await signedOut
    expect(backend.cancelled('GET /api/userinfo')).toBe(true)
    await expect(profile).rejects.toMatchObject({ name: 'AbortError' })

    // The token screen's own request has to get through.
    void api.loadChatHistory()
    expect(backend.cancelled('GET /api/agent/history')).toBe(false)
  })

  // Safari before 17.4 and Chrome before 116 have no AbortSignal.any.
  it.each(['with AbortSignal.any', 'without AbortSignal.any'])(
    'leaves a request its own way of being cancelled, and cancels it as well, in a browser %s',
    async (browser) => {
      if (browser === 'without AbortSignal.any') vi.stubGlobal('AbortSignal', withoutAny(AbortSignal))
      const api = await freshApi()
      const backend = slowBackend()
      const own = new AbortController()
      const settings = api.loadLlmSettings(own.signal)

      own.abort()

      expect(backend.cancelled('GET /api/llm/settings')).toBe(true)
      await expect(settings).rejects.toMatchObject({ name: 'AbortError' })

      const again = api.loadLlmSettings(new AbortController().signal)
      void api.signOut()

      expect(backend.cancelled('GET /api/llm/settings')).toBe(true)
      await expect(again).rejects.toMatchObject({ message: CANCELLED })

      // A request whose caller has cancelled it already does not go on.
      void api.loadLlmSettings(own.signal).catch(() => {})
      expect(backend.cancelled('GET /api/llm/settings')).toBe(true)
    },
  )
})

// The browser's AbortSignal as it was before it had `any`.
function withoutAny(real: typeof AbortSignal): typeof AbortSignal {
  return new Proxy(real, {
    get: (target, key): unknown => (key === 'any' ? undefined : Reflect.get(target, key)),
  })
}

describe('a chat request', () => {
  it('carries the message under the ID that its caller made', async () => {
    const api = await freshApi()
    const fetchMock = stubFetch({ reply: 'Recorded two eggs.' })

    const reply = await api.sendMessage(MESSAGE_ID, 'two eggs', notCancelled())

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/agent/chat')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ messageId: MESSAGE_ID, message: 'two eggs' })
    expect(reply).toMatchObject({ role: 'assistant', content: 'Recorded two eggs.' })
  })

  // The page cancels a request that still waits when the user comes back to it
  // (tests/app/ChatCutOff.test.tsx). The backend finishes the run all the same.
  it('is reported as cut off when its caller cancels it', async () => {
    const api = await freshApi()
    // A backend that never answers. The request ends when its signal cancels it, as in a browser.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_, reject) => {
            init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error))
          }),
      ),
    )
    const caller = new AbortController()
    const chat = api.sendMessage(MESSAGE_ID, 'two eggs', caller.signal)

    // A browser makes this reason by itself when a request is cancelled. In the test environment
    // the reason that an AbortController makes is not an instance of the page's DOMException, so
    // the test names the reason.
    caller.abort(new DOMException('The request was cancelled', 'AbortError'))

    await expect(chat).rejects.toBeInstanceOf(api.ChatCutOffError)
  })
})

describe('a chat whose connection fails', () => {
  // The page then reads the server's state again and does not take the message for unsent
  // (tests/app/ChatCutOff.test.tsx).
  it('is reported as cut off, when no answer comes and when the answer breaks off', async () => {
    const api = await freshApi()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(api.sendMessage(MESSAGE_ID, 'hello', notCancelled())).rejects.toBeInstanceOf(api.ChatCutOffError)

    // The answer's status and headers arrived, and its body did not.
    const brokenBody = new ReadableStream({
      start: (controller) => controller.error(new TypeError('network error')),
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(brokenBody, { status: 200 })),
    )
    await expect(api.sendMessage(MESSAGE_ID, 'hello', notCancelled())).rejects.toBeInstanceOf(api.ChatCutOffError)
  })

  it('is kept apart from a refusal by the backend, which keeps its status and message', async () => {
    const api = await freshApi()
    stubFetch({ error: 'OpenAI API key is empty; chat is unavailable' }, 400)

    await expect(api.sendMessage(MESSAGE_ID, 'hello', notCancelled())).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'OpenAI API key is empty; chat is unavailable',
    })
  })

  // A proxy that gives up on a long run answers in the backend's place, and the run may go on.
  // Every error of the backend carries its own text. tests/app/ChatProxyAnswer.test.tsx has the
  // error without a body, and what the page does then.
  it('is what an error without the backend’s own text counts as, and not a refusal', async () => {
    const api = await freshApi()
    answerWith('<html><body>504 Gateway Time-out</body></html>', 504)

    await expect(api.sendMessage(MESSAGE_ID, 'hello', notCancelled())).rejects.toBeInstanceOf(api.ChatCutOffError)
  })
})

// An answer whose body is this text, as it is, where stubFetch writes its body as JSON.
function answerWith(body: string, status = 200) {
  const fetchMock = vi.fn(async () => new Response(body, { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('the question what became of a chat message', () => {
  it.each([
    [
      { state: 'answered', reply: 'Recorded two eggs.' },
      { reply: { role: 'assistant', content: 'Recorded two eggs.' } },
    ],
    [{ state: 'failed', saved: true }, {}],
    [{ state: 'failed', saved: false }, {}],
    [{ state: 'unknown', remembersForMs: 90_000 }, {}],
  ])('goes to the backend with the message’s ID, and returns its answer %j', async (answer, asThePageHoldsIt) => {
    const api = await freshApi()
    const fetchMock = stubFetch(answer)

    const outcome = await api.loadMessageOutcome(MESSAGE_ID, notCancelled())

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`/api/agent/chat/${MESSAGE_ID}`)
    // A read: it starts no run.
    expect(init.method).toBeUndefined()
    expect(outcome).toMatchObject({ ...answer, ...asThePageHoldsIt })
  })

  // Without one of the backend's three answers the page knows nothing new about the message,
  // and asks again later (tests/app/ChatCutOff.test.tsx).
  it('fails with the status of an answer that is an error', async () => {
    const api = await freshApi()
    answerWith('', 502)

    await expect(api.loadMessageOutcome(MESSAGE_ID, notCancelled())).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
    })
  })

  it.each([
    ['a state that the backend does not have', '{"state":"running"}'],
    ['an answered message without its reply', '{"state":"answered"}'],
    ['a failed message without what was saved', '{"state":"failed","saved":"no"}'],
    ['an unknown message without the time that the backend remembers', '{"state":"unknown"}'],
    ['nothing', 'null'],
  ])('fails for a body of another form: %s', async (_, body) => {
    const api = await freshApi()
    answerWith(body)

    await expect(api.loadMessageOutcome(MESSAGE_ID, notCancelled())).rejects.toThrow(
      'Invalid message outcome from the backend',
    )
  })
})

describe('provider settings calls', () => {
  it('loads and validates settings', async () => {
    const api = await freshApi()
    stubFetch(SETTINGS)
    const settings = await api.loadLlmSettings()
    expect(settings.activeProvider).toBe('openai')
    expect(settings.providers.map((item) => item.name)).toEqual(['OpenAI', 'Claude', 'DeepSeek'])
  })

  it('reads the label of each suggested model that has one, by model ID', async () => {
    const api = await freshApi()
    const deepseek = { ...SETTINGS.providers[2], modelLabels: { 'deepseek-flash': 'DeepSeek V4.1 Flash' } }
    stubFetch({ ...SETTINGS, providers: [...SETTINGS.providers.slice(0, 2), deepseek] })

    const settings = await api.loadLlmSettings()

    expect(settings.providers[2].modelLabels).toEqual(new Map([['deepseek-flash', 'DeepSeek V4.1 Flash']]))
    expect(settings.providers[0].modelLabels.size).toBe(0)
    // A model ID that is also the name of an inherited object property has no label.
    expect(settings.providers[0].modelLabels.get('constructor')).toBeUndefined()
  })

  it.each([
    { ...SETTINGS, activeProvider: 'mistral' },
    { ...SETTINGS, providers: SETTINGS.providers.slice(0, 2) },
    { ...SETTINGS, providers: [...SETTINGS.providers.slice(0, 2), SETTINGS.providers[0]] },
    { ...SETTINGS, providers: [{ ...SETTINGS.providers[0], configured: 'yes' }, ...SETTINGS.providers.slice(1)] },
    { ...SETTINGS, providers: [{ ...SETTINGS.providers[0], suggestedModels: [1] }, ...SETTINGS.providers.slice(1)] },
    { ...SETTINGS, providers: [{ ...SETTINGS.providers[0], modelLabels: ['GPT'] }, ...SETTINGS.providers.slice(1)] },
    {
      ...SETTINGS,
      providers: [{ ...SETTINGS.providers[0], modelLabels: { 'gpt-6-sol': 1 } }, ...SETTINGS.providers.slice(1)],
    },
    { ...SETTINGS, providers: [{ ...SETTINGS.providers[0], modelLabels: undefined }, ...SETTINGS.providers.slice(1)] },
    null,
  ])('rejects malformed settings %#', async (body) => {
    const api = await freshApi()
    stubFetch(body)
    await expect(api.loadLlmSettings()).rejects.toThrow('Invalid provider settings')
  })

  it('sends every model with the active provider when saving', async () => {
    const api = await freshApi()
    const fetchMock = stubFetch(SETTINGS)
    const models = { openai: 'gpt-6-luna', anthropic: 'claude-opus-5-5', deepseek: 'deepseek-flash' }

    await api.saveLlmSettings({ activeProvider: 'anthropic', models })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/llm/settings')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({ activeProvider: 'anthropic', models })
  })

  it('keeps the HTTP status and the backend message on failure', async () => {
    const api = await freshApi()
    stubFetch({ error: 'API key must be at most 512 visible ASCII characters with no spaces' }, 400)

    const failure = await api.saveProviderKey('deepseek', 'bad key').catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(api.ApiError)
    expect((failure as InstanceType<typeof api.ApiError>).status).toBe(400)
    expect((failure as Error).message).toBe('API key must be at most 512 visible ASCII characters with no spaces')
  })

  it('falls back to a status message when the error body is not JSON', async () => {
    const api = await freshApi()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('oops', { status: 500 })),
    )
    await expect(api.loadLlmSettings()).rejects.toThrow('Failed to load provider settings (HTTP 500)')
  })

  it('resets settings with DELETE and recognises only the invalid-file error', async () => {
    const api = await freshApi()
    const fetchMock = stubFetch(SETTINGS)

    expect((await api.resetLlmSettings()).activeProvider).toBe('openai')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/llm/settings')
    expect(init.method).toBe('DELETE')

    stubFetch({ error: 'Failed to read file: LLM settings file is invalid' }, 500)
    expect(api.isInvalidSettingsFile(await api.loadLlmSettings().catch((error: unknown) => error))).toBe(true)
    stubFetch({ error: 'Failed to read file: LLM settings file is invalid' }, 400)
    expect(api.isInvalidSettingsFile(await api.loadLlmSettings().catch((error: unknown) => error))).toBe(false)
    expect(api.isInvalidSettingsFile(new Error('LLM settings file is invalid'))).toBe(false)
  })

  it('rejects a key status for another provider', async () => {
    const api = await freshApi()
    stubFetch({ provider: 'openai', configured: true })
    await expect(api.saveProviderKey('anthropic', 'SYNTHETIC_KEY')).rejects.toThrow('Invalid key status')
  })
})
