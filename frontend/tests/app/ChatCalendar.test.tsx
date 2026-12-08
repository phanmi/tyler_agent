import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import App from '../../src/App'
import { givePage } from '../helpers/pageLayout'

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

const calendar = () => screen.queryByRole('heading', { name: 'Food calendar' })
const draft = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/Write a message/)

async function openApp() {
  await act(async () => {
    render(<App />)
  })
}

async function send(text: string) {
  fireEvent.change(draft(), { target: { value: text } })
  await act(async () => {
    fireEvent.submit(draft().closest('form')!)
  })
}

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
  vi.mocked(api.loadLlmSettings).mockRejectedValue(new Error('not needed here'))
  vi.mocked(api.loadChatHistory).mockResolvedValue([])
  vi.mocked(api.loadFoodByDate).mockResolvedValue([])
  vi.mocked(api.sendMessage).mockResolvedValue({ id: 'reply-1', role: 'assistant', content: 'Recorded two eggs.' })
})
afterEach(cleanup)

it('opens with the calendar beside the chat on a page as wide as a desktop window', async () => {
  await openApp()

  expect(calendar()).toBeTruthy()
})

it('opens with the chat alone in the phone layout', async () => {
  givePage('phone')
  await openApp()

  expect(calendar()).toBeNull()
  expect(api.loadFoodByDate).not.toHaveBeenCalled()
})

it('lets the phone layout go to the calendar and back without losing the message being typed', async () => {
  givePage('phone')
  await openApp()
  fireEvent.change(draft(), { target: { value: 'two eggs and' } })

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Calendar/ }))
  })
  expect(calendar()).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: /Back to chat/ }))

  expect(calendar()).toBeNull()
  expect(draft().value).toBe('two eggs and')
})

it('reads the day’s records again after an answer, whose run may have recorded a meal', async () => {
  await openApp()
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(1)

  await send('two eggs')

  expect(screen.getByText('Recorded two eggs.')).toBeTruthy()
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(2)
})

it('reads the day’s records again after an answer that is an error, whose run may have recorded a meal first', async () => {
  // What the backend answers when a run saved a meal and then failed, as `sendMessage` passes it on.
  const failedAfterSaving = new api.ApiError(
    'The model could not complete a required check. Some foods from this message may already be saved. ' +
      'Check the Calendar before sending it again',
    502,
  )
  vi.mocked(api.sendMessage).mockRejectedValue(failedAfterSaving)
  await openApp()
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(1)

  await send('two eggs')

  expect(screen.getByText(`Error: ${failedAfterSaving.message}`)).toBeTruthy()
  expect(api.loadFoodByDate).toHaveBeenCalledTimes(2)
})

// The phone layout hides the chat behind the calendar, and a hidden list cannot scroll.
it('goes to the end of the chat on the way back from the calendar in the phone layout', async () => {
  givePage('phone')
  await openApp()
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /Calendar/ }))
  })
  // Counts from here on, without the scrolling of the start.
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll

  fireEvent.click(screen.getByRole('button', { name: /Back to chat/ }))

  expect(scroll).toHaveBeenCalledTimes(1)
})

it('leaves the chat where it is when the calendar beside it is closed', async () => {
  await openApp()
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll

  fireEvent.click(screen.getByRole('button', { name: /Calendar/ }))

  expect(calendar()).toBeNull()
  expect(scroll).not.toHaveBeenCalled()
})
