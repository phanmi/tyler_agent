import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import TitleBar from '../../src/components/layout/TitleBar'

afterEach(() => {
  cleanup()
  delete window.tylerWindow
})

it('shows the title and no window buttons on a page in a browser', () => {
  render(<TitleBar />)

  expect(screen.getByText('Tyler Agent')).toBeTruthy()
  expect(screen.queryAllByRole('button')).toEqual([])
})

it('gives the desktop app its three window buttons, each wired to the window', () => {
  let reportMaximized: (maximized: boolean) => void = () => {}
  const unsubscribe = vi.fn()
  const windowApi = {
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    onMaximizedChange: (callback: (maximized: boolean) => void) => {
      reportMaximized = callback
      return unsubscribe
    },
  }
  window.tylerWindow = windowApi
  const { unmount } = render(<TitleBar />)

  fireEvent.click(screen.getByRole('button', { name: 'Minimize' }))
  fireEvent.click(screen.getByRole('button', { name: 'Maximize' }))
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))

  expect(windowApi.minimize).toHaveBeenCalledTimes(1)
  expect(windowApi.toggleMaximize).toHaveBeenCalledTimes(1)
  expect(windowApi.close).toHaveBeenCalledTimes(1)

  // The window reports its state, and the middle button names what it will do next.
  act(() => reportMaximized(true))
  expect(screen.getByRole('button', { name: 'Restore' })).toBeTruthy()

  unmount()
  expect(unsubscribe).toHaveBeenCalledTimes(1)
})
