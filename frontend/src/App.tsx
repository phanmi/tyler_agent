import { useCallback, useEffect, useRef, useState } from 'react'
import { ChatCutOffError, clearChatHistory, loadChatHistory, loadMessageOutcome } from './api'
import type { Message } from './types'
import FoodCalendar from './components/food/FoodCalendar'
import { settleCutOff } from './components/chat/cutOffOutcome'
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
  // answer, after an answer that is an error, and after a cut-off chat whose run may have saved
  // something. The food calendar reads the day again when it goes up.
  const [recordsReloads, setRecordsReloads] = useState(0)
  const readRecordsAgain = useCallback(() => setRecordsReloads((count) => count + 1), [])

  // The message that was sent last, with its ID. Its request is cancelled when the user comes
  // back to the page while it still waits, and the chat then counts as cut off.
  const { send: sendUnderWay, latest: latestMessage } = useMessageUnderWay()
  // returnedDraft: a cut-off message that the server did not finish, given back to the composer.
  // `returns` is the composer's key, so a new value mounts a composer whose draft starts as
  // `text`. The composer is closed from sending until the message is settled, so the draft that
  // the new composer replaces is always empty.
  // `text` is App's only until a composer has started with it. That is at once, or on the way
  // back to Chat when the message was given back while another screen was open. The composer
  // then says so, and App forgets the text: a composer that mounts later, after a visit to
  // another screen, would otherwise start with a message that was sent or changed long ago.
  const [returnedDraft, setReturnedDraft] = useState({ text: '', returns: 0 })
  const forgetReturnedText = useCallback(
    () => setReturnedDraft((draft) => (draft.text ? { ...draft, text: '' } : draft)),
    [],
  )

  // After a cut-off chat the page asks the backend what became of that one message, and does
  // what the answer calls for (cutOffOutcome.ts). The question waits on the backend until the
  // message's run has ended. Without an answer to it nothing changes on the screen, and the
  // recovery asks again later. `abandoned` aborts when the recovery has started the question
  // anew: that cancels this one, and whatever still arrives for it is not used.
  const settleCutOffMessage = useCallback(
    async (abandoned: AbortSignal) => {
      // The message whose request was cut off: the composer is closed until it is settled.
      const message = latestMessage()
      const outcome = await loadMessageOutcome(message.id, abandoned)
      const settlement = settleCutOff(outcome, Date.now() - message.sentAt)
      // Read before anything is shown, so a read that fails leaves the screen as it was.
      const saved = settlement.conversationRead ? await loadChatHistory() : null
      // The read of the conversation is not cancelled, so it can end after a new question began.
      if (abandoned.aborted) return
      setMessages((onScreen) => [...(saved ?? onScreen), settlement.shown])
      if (settlement.givenBack) setReturnedDraft((draft) => ({ text: message.text, returns: draft.returns + 1 }))
      if (settlement.recordsRead) readRecordsAgain()
    },
    [latestMessage, readRecordsAgain],
  )
  const { phase: recoveryPhase, recover: recoverFromCutOff } = useCutOffRecovery(settleCutOffMessage)
  // A cut-off message is settled once the recovery is idle again. Until then its run can still
  // be going on the server, and the composer and "Clear conversation" are closed.
  const cutOffUnsettled = recoveryPhase !== 'idle'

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
        readRecordsAgain()
      } catch (err) {
        // Whether the server got the message is unknown, so no error is shown that would invite
        // the user to send it again. The server is asked what became of the message instead.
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
        // A run can record a meal and fail afterwards. The calendar beside the chat would then
        // show the day without the meal, while the error says to check the Calendar.
        readRecordsAgain()
      } finally {
        setIsLoading(false)
      }
    },
    [missingKeyProvider, readRecordsAgain, recoverFromCutOff, sendUnderWay],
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
                    {/* Closed until a cut-off chat is settled: what the server then says about the
                        message is added below the conversation, and would stand alone on a
                        screen that was cleared meanwhile. */}
                    {messages.length > 0 && (
                      <button
                        type="button"
                        className="btn-clear"
                        onClick={() => void handleClear()}
                        disabled={isLoading || cutOffUnsettled}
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
                      Checking with the server what became of your message...
                    </div>
                  )}
                  {recoveryPhase === 'failed' && (
                    <div className="chat-recovery" role="alert">
                      <p>Tyler could not find out what became of your message.</p>
                      <button type="button" onClick={recoverFromCutOff}>
                        Try again
                      </button>
                    </div>
                  )}
                  {/* The anchor stays at the end of the list for the scrolling effect. */}
                  <div ref={bottomRef} />
                </div>

                {/* The composer stays closed until a cut-off chat is settled: sending the message
                    again before the server has said what became of it could record a meal twice. */}
                <MessageInput
                  key={returnedDraft.returns}
                  initialText={returnedDraft.text}
                  onInitialTextTaken={forgetReturnedText}
                  onSend={(text) => void handleSend(text)}
                  disabled={isLoading || isHistoryLoading || cutOffUnsettled}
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
