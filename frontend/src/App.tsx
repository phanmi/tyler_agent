import { useCallback, useEffect, useRef, useState } from 'react'
import { ChatCutOffError, clearChatHistory, loadChatHistory } from './api'
import type { Message } from './types'
import FoodCalendar from './components/food/FoodCalendar'
import { cutOffNotice, endsWithAnswerTo } from './components/chat/cutOffOutcome'
import MessageBubble from './components/chat/MessageBubble'
import MessageInput from './components/chat/MessageInput'
import { useCutOffRecovery } from './components/chat/useCutOffRecovery'
import { useMessageUnderWay } from './components/chat/useMessageUnderWay'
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

  // recordsReloads: counts the times a run may have changed the day's food records: after an
  // answer, and after the reload that follows a cut-off chat. The food calendar reads the day
  // again when it goes up.
  const [recordsReloads, setRecordsReloads] = useState(0)

  // The message that was sent last, with its ID. Its request is cancelled when the user comes
  // back to the page while it still waits, and the chat then counts as cut off.
  const { send: sendUnderWay, latest: latestMessage } = useMessageUnderWay()
  // returnedDraft: a message that a cut-off chat left unanswered, given back to the composer.
  // `returns` is the composer's key, so a new value mounts a composer whose draft starts as
  // `text`. The composer is closed from sending until the reload has ended, so the draft that
  // the new composer replaces is always empty.
  const [returnedDraft, setReturnedDraft] = useState({ text: '', returns: 0 })

  // After a cut-off chat the server's run may have finished and saved its records, so the
  // screen takes the conversation and the day's records from the server again. A message that
  // the server's conversation shows as unanswered goes back into the composer.
  const reloadAfterCutOff = useCallback(async () => {
    // The message whose request was cut off: the composer is closed until it is settled.
    const { text } = latestMessage()
    const history = await loadChatHistory()
    const answered = endsWithAnswerTo(history, text)
    setMessages([...history, cutOffNotice(answered)])
    if (!answered) setReturnedDraft((draft) => ({ text, returns: draft.returns + 1 }))
    setRecordsReloads((count) => count + 1)
  }, [latestMessage])
  const { phase: recoveryPhase, recover: recoverFromCutOff } = useCutOffRecovery(reloadAfterCutOff)

  // Anchor at the end of the message list for automatic scrolling.
  const bottomRef = useRef<HTMLDivElement>(null)

  // Scroll to the bottom when messages, loading state or the state of a recovery change.
  // Keep this DOM effect in App so each update scrolls the correct container once.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading, recoveryPhase])

  // In the phone layout the calendar takes the chat's place, and a list that is not shown
  // cannot scroll. So the chat goes to its end again when it comes back, for an answer that
  // arrived meanwhile.
  useEffect(() => {
    if (!calendarOpen && isPhoneLayout()) bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [calendarOpen])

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
        const reply = await sendUnderWay(text)
        setMessages((prev) => [...prev, reply])
        // The run behind the answer may have recorded a meal.
        setRecordsReloads((count) => count + 1)
      } catch (err) {
        // Whether the server got the message is unknown, so no error is shown that would invite
        // the user to send it again. The screen is brought back in line with the server instead.
        if (err instanceof ChatCutOffError) {
          recoverFromCutOff()
          return
        }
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
    [missingKeyProvider, recoverFromCutOff, sendUnderWay],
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
                  {(recoveryPhase === 'due' || recoveryPhase === 'loading') && (
                    <div className="loading-bubble" role="status">
                      The connection was lost. Loading the conversation again...
                    </div>
                  )}
                  {recoveryPhase === 'failed' && (
                    <div className="chat-recovery" role="alert">
                      <p>The connection was lost, and the conversation could not be loaded again.</p>
                      <button type="button" onClick={recoverFromCutOff}>
                        Try again
                      </button>
                    </div>
                  )}
                  {/* The anchor stays at the end of the list for the scrolling effect. */}
                  <div ref={bottomRef} />
                </div>

                {/* The composer stays closed until a cut-off chat is settled: sending the message
                    again before the server's state is known could record a meal twice. */}
                <MessageInput
                  key={returnedDraft.returns}
                  initialText={returnedDraft.text}
                  onSend={(text) => void handleSend(text)}
                  disabled={isLoading || isHistoryLoading || recoveryPhase !== 'idle'}
                  thinking={isLoading || isHistoryLoading}
                />
                <p className="hint">Shift + Enter for a new line. Ctrl + Enter to send.</p>
              </section>

              {/* Collapsible food calendar; closing it gives the chat more space. */}
              {calendarOpen && (
                <aside className="calendar-panel">
                  {/* Shown in the phone layout only, where the calendar hides the chat's header. */}
                  <button type="button" className="calendar-panel__back" onClick={() => setCalendarOpen(false)}>
                    ← Back to chat
                  </button>
                  <FoodCalendar reloads={recordsReloads} />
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
