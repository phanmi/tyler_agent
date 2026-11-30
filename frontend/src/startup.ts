import { configureApiBaseUrl } from './api'

// The three ways this page is started. The way decides where the API is and who holds the
// access token.
// - desktop: Electron loads the built page from a file. The preload bridge gives the page its
//   own backend's address and the per-launch token, and the page sends the token in a header.
// - development: `npm run dev` serves the page from Vite's development server. The page calls
//   its own origin, and Vite's proxy adds the token, so the page never holds it.
// - served: a web server serves the built page on the API's own origin, which is how a phone
//   gets it. The page calls its own origin, and the browser carries the token in a cookie that
//   the backend sets when the user signs in. Page scripts cannot read that cookie.
//   `npm run preview` is this way too; its proxy adds the token as in development.
export type StartMode = 'desktop' | 'development' | 'served'

// What Electron's preload script exposes as window.tylerBackend.
type BackendBridge = NonNullable<Window['tylerBackend']>

// `developmentBuild` is Vite's import.meta.env.DEV: true under its development server, false in
// a built page. A page loaded from a file is the desktop app whichever build it is.
export function startModeOf(protocol: string, developmentBuild: boolean): StartMode {
  if (protocol === 'file:') return 'desktop'
  return developmentBuild ? 'development' : 'served'
}

// Points the API module at the backend before React mounts. Only the desktop app has anything
// to set up: in the other two ways the API is the page's own origin, which is the API module's
// default, and the page is never given the token.
export async function connectToBackend(mode: StartMode, bridge: BackendBridge | undefined): Promise<void> {
  if (mode !== 'desktop') return
  if (!bridge) throw new Error('Electron backend bridge is unavailable')
  configureApiBaseUrl(await bridge.getBaseUrl(), await bridge.getAccessToken())
}
