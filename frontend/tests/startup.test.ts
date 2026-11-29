import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StartMode } from '../src/startup'

const TOKEN = '0123456789abcdef'.repeat(4)
const HISTORY: unknown[] = []

// Each test loads fresh modules so one test's backend address does not leak into the next.
async function freshModules() {
  vi.resetModules()
  return { startup: await import('../src/startup'), api: await import('../src/api') }
}

function stubFetch() {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(HISTORY), { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function bridge(baseUrl = 'http://127.0.0.1:43210') {
  return { getBaseUrl: vi.fn(async () => baseUrl), getAccessToken: vi.fn(async () => TOKEN) }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('how the page was started', () => {
  it.each<[string, boolean, StartMode]>([
    ['file:', false, 'desktop'],
    ['http:', true, 'development'],
    ['http:', false, 'served'],
    ['https:', false, 'served'],
  ])('a page loaded over %s with developmentBuild=%s is %s', async (protocol, developmentBuild, expected) => {
    const { startup } = await freshModules()
    expect(startup.startModeOf(protocol, developmentBuild)).toBe(expected)
  })
})

describe('connecting to the backend', () => {
  it('gives the desktop app its own backend address and token from the bridge', async () => {
    const { startup, api } = await freshModules()
    const fetchMock = stubFetch()

    await startup.connectToBackend('desktop', bridge())
    await api.loadChatHistory()

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:43210/api/agent/history')
    expect(new Headers(init.headers).get(api.ACCESS_TOKEN_HEADER)).toBe(TOKEN)
  })

  it('stops the desktop app when the bridge is missing, before any request', async () => {
    const { startup } = await freshModules()
    const fetchMock = stubFetch()

    await expect(startup.connectToBackend('desktop', undefined)).rejects.toThrow(
      'Electron backend bridge is unavailable',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('stops the desktop app when the bridge names an address that is not its own backend', async () => {
    const { startup } = await freshModules()

    await expect(startup.connectToBackend('desktop', bridge('https://tyler.example'))).rejects.toThrow(
      'Invalid backend address',
    )
  })

  it.each<StartMode>(['development', 'served'])(
    'leaves a %s page calling its own origin without the token, and asks no bridge',
    async (mode) => {
      const { startup, api } = await freshModules()
      const fetchMock = stubFetch()
      const unused = bridge()

      await startup.connectToBackend(mode, unused)
      await api.loadChatHistory()

      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
      expect(url).toBe('/api/agent/history')
      expect(new Headers(init.headers).has(api.ACCESS_TOKEN_HEADER)).toBe(false)
      expect(unused.getBaseUrl).not.toHaveBeenCalled()
      expect(unused.getAccessToken).not.toHaveBeenCalled()
    },
  )
})
