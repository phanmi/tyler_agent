import App from '../../App'
import type { StartMode } from '../../startup'
import TokenScreen from './TokenScreen'
import { useSession } from './useSession'

interface SessionGateProps {
  startMode: StartMode
}

// Decides what the page shows. Only a page that a web server serves signs in with the access
// token. The desktop app and browser development are given their access another way (see
// startup.ts), so they go straight to the app and can never show the token screen.
export default function SessionGate({ startMode }: SessionGateProps) {
  return startMode === 'served' ? <ServedApp /> : <App />
}

// The app is mounted only while signed in, so it loads its data afresh after every sign-in.
function ServedApp() {
  const session = useSession()
  if (session.status === 'signedOut') return <TokenScreen onSignIn={session.signIn} />
  return <App onSignOut={session.signOut} />
}
