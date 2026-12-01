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

beforeEach(() => {
  // jsdom has no layout, so it does not implement scrolling.
  Element.prototype.scrollIntoView = vi.fn()
  vi.mocked(api.loadLlmSettings).mockRejectedValue(new Error('not needed here'))
  vi.mocked(api.loadChatHistory).mockResolvedValue([])
  vi.mocked(api.loadFoodByDate).mockResolvedValue([])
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
