import { PHONE_LAYOUT_QUERY } from '../../src/components/layout/phoneLayout'

// jsdom lays nothing out and has no matchMedia, so a test says which layout its page has.
// The code reads `matches` alone.
export function givePage(layout: 'desktop' | 'phone'): void {
  window.matchMedia = (query: string) =>
    ({ matches: layout === 'phone' && query === PHONE_LAYOUT_QUERY, media: query }) as MediaQueryList
}
