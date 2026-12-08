import { act } from '@testing-library/react'

// jsdom's page is always visible, so a test says when the phone puts the page away, and when
// the user comes back to it.
export async function pageBecomes(state: DocumentVisibilityState): Promise<void> {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

// Back to jsdom's own, visible page, for the cleanup after a test.
export function restorePageVisibility(): void {
  Reflect.deleteProperty(document, 'visibilityState')
}
