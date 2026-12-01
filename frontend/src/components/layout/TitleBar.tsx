import { useEffect, useState } from 'react'

// Window-control API exposed by preload through contextBridge as window.tylerWindow.
// Available only in Electron; a page in a browser has none.
interface TylerWindowApi {
  minimize?: () => void
  toggleMaximize?: () => void
  close?: () => void
  onMaximizedChange?: (cb: (maximized: boolean) => void) => () => void
}

declare global {
  interface Window {
    tylerWindow?: TylerWindowApi
  }
}

// Custom title bar with the app title and, in the desktop app, the minimize, maximize/restore,
// and close buttons. A page in a browser has no window of its own to control, so it gets the
// title alone, and the phone layout hides the bar altogether (layout.css).
// CSS -webkit-app-region: drag moves the window; controls use no-drag.
export default function TitleBar() {
  // Set by the preload script before the page's scripts run, so it does not change later.
  const windowApi = window.tylerWindow
  const [maximized, setMaximized] = useState(false)

  // Subscribe to maximized-state changes to update the maximize/restore icon.
  useEffect(() => {
    if (!windowApi?.onMaximizedChange) return
    return windowApi.onMaximizedChange(setMaximized)
  }, [windowApi])

  return (
    <header className={windowApi ? 'titlebar' : 'titlebar titlebar--browser'}>
      <div className="titlebar__brand">
        <span className="titlebar__logo" />
        <span>Tyler Agent</span>
      </div>
      {windowApi && (
        <div className="titlebar__controls">
          <button type="button" className="titlebar__btn" aria-label="Minimize" onClick={() => windowApi.minimize?.()}>
            ─
          </button>
          <button
            type="button"
            className="titlebar__btn"
            aria-label={maximized ? 'Restore' : 'Maximize'}
            onClick={() => windowApi.toggleMaximize?.()}
          >
            {maximized ? '❐' : '□'}
          </button>
          <button
            type="button"
            className="titlebar__btn titlebar__btn--close"
            aria-label="Close"
            onClick={() => windowApi.close?.()}
          >
            ✕
          </button>
        </div>
      )}
    </header>
  )
}
