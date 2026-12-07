import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import { useMessageUnderWay } from '../../src/components/chat/useMessageUnderWay'

// tests/app/ChatCutOff.test.tsx covers what the page does when the user comes back to a chat
// request that still waits.
vi.mock('../../src/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/api')>()
  return { ...actual, sendMessage: vi.fn() }
})

// The form that the backend accepts for a message's ID (ChatRequestValidator).
const MESSAGE_ID = /^[0-9a-f]{32}$/

const sentIds = () => vi.mocked(api.sendMessage).mock.calls.map(([id]) => id)

beforeEach(() => {
  vi.mocked(api.sendMessage).mockResolvedValue({ id: 'reply', role: 'assistant', content: 'Recorded.' })
})
afterEach(() => {
  cleanup()
  vi.mocked(api.sendMessage).mockReset()
})

it('sends each message under a new ID of the form that the backend accepts', async () => {
  const { result } = renderHook(useMessageUnderWay)

  // The same words twice are two messages.
  await result.current.send('two eggs')
  await result.current.send('two eggs')

  const [first, second] = sentIds()
  expect(first).toMatch(MESSAGE_ID)
  expect(second).toMatch(MESSAGE_ID)
  expect(second).not.toBe(first)
  expect(api.sendMessage).toHaveBeenLastCalledWith(second, 'two eggs', expect.any(AbortSignal))
})

it('knows the message that was sent last, with the ID that went to the backend', async () => {
  const { result } = renderHook(useMessageUnderWay)

  await result.current.send('two eggs')
  await result.current.send('one apple')

  expect(result.current.latest()).toEqual({ id: sentIds()[1], text: 'one apple' })
})
