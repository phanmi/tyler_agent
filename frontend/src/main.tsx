import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import SessionGate from './components/session/SessionGate'
import { connectToBackend, startModeOf } from './startup'
import './styles/tokens.css'
import './styles/theme.css'
import './styles/layout.css'
import './styles/chat.css'
import './styles/workout.css'
import './styles/settings.css'
import './styles/session.css'

// Mount the React component tree in index.html at <div id="root">.
// StrictMode repeats some calls in development to expose side-effect bugs.
// Load CSS in order: tokens, base theme, application layout, and chat details.
async function startFrontend() {
  // startup.ts describes the three ways this page is started.
  const startMode = startModeOf(window.location.protocol, import.meta.env.DEV)
  await connectToBackend(startMode, window.tylerBackend)

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SessionGate startMode={startMode} />
    </StrictMode>,
  )
}

startFrontend().catch((error) => {
  document.getElementById('root')!.textContent = error instanceof Error ? error.message : 'Failed to start Tyler'
})
