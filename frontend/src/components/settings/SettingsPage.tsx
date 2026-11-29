import SignOutCard from '../session/SignOutCard'
import ProviderSettingsPanel from './ProviderSettingsPanel'
import UserInfoForm from './UserInfoForm'
import type { LlmSettingsController } from './useLlmSettings'

interface SettingsPageProps {
  // Provider settings are owned by App, which also uses them to gate chat.
  llm: LlmSettingsController
  // Given only on a page that signed in with the access token.
  onSignOut?: () => Promise<void>
}

// Settings page containing the profile, the model provider settings, and signing out where
// the page signed in. This component handles layout; each form owns its own input and saving.
export default function SettingsPage({ llm, onSignOut }: SettingsPageProps) {
  return (
    <div className="settings-page">
      <h1 className="settings-page__title">Settings</h1>
      <UserInfoForm />
      <ProviderSettingsPanel llm={llm} />
      {onSignOut && <SignOutCard onSignOut={onSignOut} />}
    </div>
  )
}
