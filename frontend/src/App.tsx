import { useCallback, useEffect, useRef, useState } from 'react'
import { clearChatHistory, loadChatHistory, sendMessage } from './api'
import type { Message } from './types'
import FoodCalendar from './components/food/FoodCalendar'
import MessageBubble from './components/chat/MessageBubble'
import MessageInput from './components/chat/MessageInput'
import SettingsPage from './components/settings/SettingsPage'
import { findProvider, useLlmSettings } from './components/settings/useLlmSettings'
import { isPhoneLayout } from './components/layout/phoneLayout'
import Sidebar from './components/layout/Sidebar'
import type { View } from './components/layout/Sidebar'
import TitleBar from './components/layout/TitleBar'
import WorkoutPage from './components/workout/WorkoutPage'

interface AppProps {
  // Given only on a page that signed in with the access token; Settings then offers signing out.
  onSignOut?: () => Promise<void>
}

// App is the root of the application's own screens and the single source of truth for message state.
// Message state is shared by the list and the composer:
// the list renders the history,
// and the composer appends new messages.
// Their common parent owns the state to keep both views consistent.
export default function App({ onSignOut }: AppProps) {
  // messages: append new messages to the conversation history.
  const [messages, setMessages] = useState<Message[]>([])
  // isLoading: disable input and show a thinking indicator while waiting for a reply.
  const [isLoading, setIsLoading] = useState(false)
  // llm: provider settings shared with the Settings page.
  const llm = useLlmSettings()
  // The active provider when settings are loaded and it has no key. While settings are
  // loading or failed to load, chat is allowed and the backend reports a missing key.
  const missingKeyProvider =
    llm.state.status === 'ready' && !findProvider(llm.state.settings, llm.state.settings.activeProvider).configured
      ? findProvider(llm.state.settings, llm.state.settings.activeProvider).name
      : null
  // isHistoryLoading: disable input while restoring saved messages
  // so setMessages(history) cannot overwrite a newly submitted message.
  const [isHistoryLoading, setIsHistoryLoading] = useState(true)
  // view: switch between chat and settings using local state.
  const [view, setView] = useState<View>('chat')
  // calendarOpen: show or hide the food calendar. Beside the chat it starts open. In the phone
  // layout it takes the chat's place while it is open (layout.css), so there it starts closed.
  const [calendarOpen, setCalendarOpen] = useState(() => !isPhoneLayout())

  // Anchor at the end of the message list for automatic scrolling.
  const bottomRef = useRef<HTMLDivElement>(null)

  // Scroll to the bottom when messages or loading state change.
  // Keep this DOM effect in App so each update scrolls the correct container once.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Restore saved history on mount; a failed restore leaves an empty conversation.
  useEffect(() => {
    let cancelled = false
    loadChatHistory()
      .then((history) => {
        if (!cancelled) setMessages(history)
      })
      .catch(() => {
        // Keep an empty history if the backend is unavailable.
      })
      .finally(() => {
        if (!cancelled) setIsHistoryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // handleSend: called when the composer submits a message.
  // Append the user message, set loading, call the backend, and append the reply.
  // Append an assistant error message when the request fails.
  const handleSend = useCallback(
    async (text: string) => {
      const userMessage: Message = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: text,
      }
      setMessages((prev) => [...prev, userMessage])

      // Show a missing-key message before calling the chat API; the backend also validates it.
      if (missingKeyProvider) {
        setMessages((prev) => [
          ...prev,
          {
            id: `hint-${Date.now()}`,
            role: 'assistant',
            content: `${missingKeyProvider} API key is empty; chat is unavailable`,
          },
        ])
        return
      }

      setIsLoading(true)
      try {
        const reply = await sendMessage(text)
        setMessages((prev) => [...prev, reply])
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: `error-${Date.now()}`,
            role: 'assistant',
            content: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
          },
        ])
      } finally {
        setIsLoading(false)
      }
    },
    [missingKeyProvider],
  )

  // Clear saved and displayed history; show an assistant error message on failure.
  const handleClear = useCallback(async () => {
    try {
      await clearChatHistory()
      setMessages([])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `clear-error-${Date.now()}`,
          role: 'assistant',
          content: `Failed to clear conversation: ${err instanceof Error ? err.message : 'Unknown error'}`,
        },
      ])
    }
  }, [])

  return (
    <div className="app-shell">
      {/* Custom title bar with minimize, maximize, and close controls. */}
      <TitleBar />

      <div className="app-body">
        {/* Sidebar navigation: chat, workouts, and settings. */}
        <Sidebar current={view} onNavigate={setView} />

        <main className="app-main">
          {view === 'chat' ? (
            <div className={calendarOpen ? 'chat-view chat-view--calendar-open' : 'chat-view'}>
              {/* Main chat area. */}
              <section className="chat-pane card">
                <header className="chat-pane__header">
                  <h1 className="chat-pane__title">Tyler</h1>
                  <div className="chat-pane__actions">
                    <button
                      type="button"
                      className={`btn-calendar ${calendarOpen ? 'btn-calendar--active' : ''}`}
                      onClick={() => setCalendarOpen((v) => !v)}
                    >
                      📅 Calendar
                    </button>
                    {messages.length > 0 && (
                      <button
                        type="button"
                        className="btn-clear"
                        onClick={() => void handleClear()}
                        disabled={isLoading}
                      >
                        Clear conversation
                      </button>
                    )}
                  </div>
                </header>

                {/* Render messages as bubbles directly here.
                    The list currently needs only mapping and scrolling.
                    Extract a component if grouping, date separators, or virtualization are added. */}
                <div className="messages" role="log" aria-live="polite">
                  {messages.length === 0 && <div className="empty">Replies will appear here.</div>}
                  {messages.map((msg) => (
                    <MessageBubble key={msg.id} message={msg} />
                  ))}
                  {isLoading && <div className="loading-bubble">Thinking...</div>}
                  {/* The anchor stays at the end of the list for the scrolling effect. */}
                  <div ref={bottomRef} />
                </div>

                <MessageInput onSend={(text) => void handleSend(text)} disabled={isLoading || isHistoryLoading} />
                <p className="hint">Shift + Enter for a new line. Ctrl + Enter to send.</p>
              </section>

              {/* Collapsible food calendar; closing it gives the chat more space. */}
              {calendarOpen && (
                <aside className="calendar-panel">
                  {/* Shown in the phone layout only, where the calendar hides the chat's header. */}
                  <button type="button" className="calendar-panel__back" onClick={() => setCalendarOpen(false)}>
                    ← Back to chat
                  </button>
                  <FoodCalendar />
                </aside>
              )}
            </div>
          ) : view === 'workout' ? (
            <WorkoutPage />
          ) : (
            <SettingsPage llm={llm} onSignOut={onSignOut} />
          )}
        </main>
      </div>
    </div>
  )
}
