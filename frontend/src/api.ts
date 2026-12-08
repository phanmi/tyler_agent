import type { FoodEntry, Message, UserInfo, Workout, WorkoutEntry, WorkoutPlan } from './types'

// The desktop app: Electron loads dist with loadFile and the page uses a file:// origin.
// Relative /api paths would resolve to file:///api and miss the backend, so Electron
// supplies its backend's address and access token before React mounts (see startup.ts).
// Every other way of starting keeps these defaults: the page calls its own origin with
// relative URLs and never holds the token. In browser development Vite's same-origin proxy
// adds the token. A page that a web server serves on the API's own origin relies on the
// sign-in cookie, which the browser attaches to same-origin requests by itself.
let apiBase = ''
let accessToken = ''

export const ACCESS_TOKEN_HEADER = 'X-Tyler-Token'

// 32 random bytes written as lowercase hexadecimal; the backend accepts nothing else.
export const ACCESS_TOKEN_PATTERN = /^[0-9a-f]{64}$/

// The HTTP status of a refusal. The backend answers it to a missing or wrong access token, and a
// request can also get it for a reason of its own (see ACCESS_TOKEN_CHALLENGE).
export const UNAUTHORIZED_STATUS = 401

// The backend names this in WWW-Authenticate when it refuses a request for want of the access
// token, and on no other 401 (ApiAccessTokenFilter.CHALLENGE). A 401 without it is a request
// that failed for its own reason, such as a model provider rejecting its API key.
const ACCESS_TOKEN_CHALLENGE = 'TylerToken'

// Told when the backend refuses the access token, so a signed-in page can ask for it again.
const unauthorizedListeners = new Set<() => void>()

// Counts sign-ins. A refusal that answers a request sent before the latest sign-in says
// nothing about the session that sign-in started, so it is not passed on.
let signIns = 0

// The message of the error that a request fails with when signing out cancelled it.
const CANCELLED_BY_SIGN_OUT = 'Cancelled because this browser signed out'

// Cancels the requests that are under way when the browser signs out. Every request carries its
// signal. Signing out aborts it and puts a new one in its place, so that later requests run.
// The reason: the backend puts the renewed sign-in cookie on an answer before it works on the
// request, so an answer that comes in after signing out gives the browser that cookie back. The
// backend refuses it, because its sign-in signed out. But it would take the place of the cookie
// of a sign-in that the user has made meanwhile, and the browser would be signed out again. A
// browser drops the answer to a cancelled request, and the cookie with it.
let requestsUnderWay = new AbortController()

function cancelRequestsUnderWay(): void {
  requestsUnderWay.abort(new DOMException(CANCELLED_BY_SIGN_OUT, 'AbortError'))
  requestsUnderWay = new AbortController()
}

// Subscribe to the backend refusing the access token. Returns the unsubscribe function.
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener)
  return () => {
    unauthorizedListeners.delete(listener)
  }
}

export function configureApiBaseUrl(baseUrl: string, token: string): void {
  const url = new URL(baseUrl)
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid backend address')
  }
  if (!ACCESS_TOKEN_PATTERN.test(token)) {
    throw new Error('Invalid backend access token')
  }
  apiBase = url.origin
  accessToken = token
}

// A signal that aborts when either of two does, with that one's reason. AbortSignal.any does
// this where the browser has it, which is from Safari 17.4 and Chrome 116. An older browser gets
// a controller of the request's own, and each signal aborts it. A listener stays on a signal
// that never aborts. The load of the provider settings, the chat request and the question what
// became of a message come this way.
function abortedByEither(first: AbortSignal, second: AbortSignal): AbortSignal {
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([first, second])
  const either = new AbortController()
  for (const signal of [first, second]) {
    if (signal.aborted) either.abort(signal.reason)
    else signal.addEventListener('abort', () => either.abort(signal.reason), { once: true })
  }
  return either.signal
}

// Every backend request goes through here so none can miss the access token, so a refusal of
// the token is noticed whichever request meets it, and so signing out can cancel it.
async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (accessToken) headers.set(ACCESS_TOKEN_HEADER, accessToken)
  // A caller's own signal still cancels its request.
  const signal = init.signal ? abortedByEither(init.signal, requestsUnderWay.signal) : requestsUnderWay.signal
  const sentAfterSignIn = signIns
  const res = await fetch(`${apiBase}${path}`, { ...init, headers, signal })
  if (refusesAccessToken(res) && sentAfterSignIn === signIns) {
    for (const listener of [...unauthorizedListeners]) listener()
  }
  return res
}

function refusesAccessToken(res: Response): boolean {
  return res.status === UNAUTHORIZED_STATUS && res.headers.get('WWW-Authenticate') === ACCESS_TOKEN_CHALLENGE
}

// ===== Signing a browser in and out =====

// Sign this browser in: POST /api/session with the token in the header, never in the URL or
// the body. The backend answers with a cookie that page scripts cannot read, and the browser
// attaches it to later requests by itself. A wrong token is an ApiError with status 401.
export async function signIn(token: string): Promise<void> {
  const res = await apiFetch(`/api/session`, { method: 'POST', headers: { [ACCESS_TOKEN_HEADER]: token } })
  if (!res.ok) throw await apiError(res, 'Failed to sign in')
  signIns += 1
}

// Sign this browser out: DELETE /api/session makes the backend refuse this browser's cookie from
// then on, and expire it. The answer to any other request would set the old cookie again (see
// requestsUnderWay). So the requests under way are cancelled before the backend is asked, and
// those begun while it answers are cancelled when it has. The first ones stay cancelled when
// signing out then fails.
export async function signOut(): Promise<void> {
  cancelRequestsUnderWay()
  const res = await apiFetch(`/api/session`, { method: 'DELETE' })
  if (!res.ok) throw await apiError(res, 'Failed to sign out')
  cancelRequestsUnderWay()
}

// Request body for POST /api/agent/chat.
interface ChatRequest {
  // The page's own ID for this one message: 32 lowercase hexadecimal characters, new for each
  // press of Send. The backend runs a message once for each ID, however often its request
  // arrives, and refuses a request without one (ChatRequestValidator).
  messageId: string
  message: string
}

// The non-streaming response contains a single reply field.
interface ChatResponse {
  reply?: string
}

// A chat request that ended without an answer of the backend's. One of three things happened:
// - the connection failed, because the network dropped or a phone put the page to sleep;
// - the request was cancelled, by signing out, or by the page when the user came back to a
//   request that still waited;
// - something in front of the backend answered in its place, as a proxy does with a 502 or a 504.
// It says nothing about the message itself. The backend may have received it, and then it
// finishes the run and saves the exchange whether or not anyone still waits for the answer. So
// the page must not take the message for unsent. It asks what became of it (loadMessageOutcome).
export class ChatCutOffError extends Error {
  constructor() {
    super('The chat request was cut off before its answer arrived')
    this.name = 'ChatCutOffError'
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

// Call the backend chat API.
// Keep fetch, JSON serialization, and error handling in one place
// so components can send and receive messages without handling HTTP details.
// This keeps network effects separate from UI rendering.
// `messageId` is the caller's ID for this one message (see ChatRequest), and `signal` is the
// caller's way of cancelling the request.
export async function sendMessage(messageId: string, message: string, signal: AbortSignal): Promise<Message> {
  let data: ChatResponse
  try {
    const res = await apiFetch(`/api/agent/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId, message } satisfies ChatRequest),
      signal,
    })

    if (!res.ok) throw await chatRefusal(res)

    data = (await res.json()) as ChatResponse
  } catch (error) {
    // fetch fails with a TypeError when the connection does, before the answer or while its
    // body arrives. It fails with an AbortError when the request is cancelled, by the caller's
    // signal or by signing out (requestsUnderWay). The backend does not notice either, and
    // finishes the run. A refusal by the backend is an ApiError and keeps its own meaning.
    if (error instanceof TypeError || isAbortError(error)) throw new ChatCutOffError()
    throw error
  }

  return replyMessage(data.reply ?? '(Empty reply)')
}

// What a chat request fails with when its answer is an error. Every error of the backend
// carries its own text, also the refusal of the access token. An error without it comes from
// something in front of the backend, such as a proxy that gave up on a long run or found the
// backend restarting. That says nothing about the message, so it counts as a cut-off chat.
async function chatRefusal(res: Response): Promise<Error> {
  const text = await backendErrorText(res)
  return text ? new ApiError(text, res.status) : new ChatCutOffError()
}

// The backend does not return message IDs; combine a timestamp and random value
// for the assistant message's React key until persistent IDs are available.
function replyMessage(content: string): Message {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    role: 'assistant',
    content,
  }
}

// What the backend says became of one chat message.
export type MessageOutcome =
  // The run ended with an answer, and the exchange is saved.
  | { state: 'answered'; reply: Message }
  // The run ended without an answer, or the message failed before its run started. `saved` says
  // whether something may be saved: a write that is confirmed, or one whose end is not known.
  | { state: 'failed'; saved: boolean }
  // The backend has no entry for the ID. `remembersForMs` says for how many milliseconds, up
  // to its answer, it has kept every message that arrived.
  | { state: 'unknown'; remembersForMs: number }

// Type assertions do not validate JSON; check the shape before the page acts on it.
function parseMessageOutcome(value: unknown): MessageOutcome {
  const body = value as { state?: unknown; reply?: unknown; saved?: unknown; remembersForMs?: unknown } | null
  if (body?.state === 'answered' && typeof body.reply === 'string') {
    return { state: 'answered', reply: replyMessage(body.reply) }
  }
  if (body?.state === 'failed' && typeof body.saved === 'boolean') {
    return { state: 'failed', saved: body.saved }
  }
  if (body?.state === 'unknown' && typeof body.remembersForMs === 'number' && Number.isFinite(body.remembersForMs)) {
    return { state: 'unknown', remembersForMs: body.remembersForMs }
  }
  throw new Error('Invalid message outcome from the backend')
}

// Ask what became of a chat message: GET /api/agent/chat/{messageId}, with the ID that the
// message was sent under. The backend starts no run for it. While the message still runs, the
// answer waits until the run has ended, so "still running" is no answer that comes back.
// Anything but one of the backend's three answers fails: an error status, or a body of another
// form, comes from a proxy or from a backend that is down, and says nothing about the message.
// `signal` is the caller's way of cancelling a question that waits, to ask it anew.
export async function loadMessageOutcome(messageId: string, signal: AbortSignal): Promise<MessageOutcome> {
  const res = await apiFetch(`/api/agent/chat/${encodeURIComponent(messageId)}`, { signal })
  if (!res.ok) throw await apiError(res, 'Failed to ask what became of the message')
  return parseMessageOutcome(await res.json())
}

// ===== User profile =====

// Load the profile: GET /api/userinfo.
// Missing or invalid files produce an empty profile with HTTP 200.
export async function loadUserInfo(): Promise<UserInfo> {
  const res = await apiFetch(`/api/userinfo`)
  if (!res.ok) {
    throw new Error(`Failed to load profile (HTTP ${res.status})`)
  }
  return (await res.json()) as UserInfo
}

// Save the profile: POST /api/userinfo.
// The backend validates gender and integer age, saves the profile, and returns normalized values.
export async function saveUserInfo(data: UserInfo): Promise<UserInfo> {
  const res = await apiFetch(`/api/userinfo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })

  if (!res.ok) throw await apiError(res, 'Failed to save')

  return (await res.json()) as UserInfo
}

// ===== Model providers and API keys =====

export type LlmProviderId = 'openai' | 'anthropic' | 'deepseek'

const PROVIDER_IDS: readonly LlmProviderId[] = ['openai', 'anthropic', 'deepseek']

// One provider's settings. Keys are never returned; `configured` says whether one is saved.
export interface ProviderSettings {
  id: LlmProviderId
  name: string
  model: string
  defaultModel: string
  suggestedModels: string[]
  // The name to show for a suggested model instead of its ID, by model ID. A model without
  // an entry is shown by its ID. `model`, `defaultModel` and `suggestedModels` are IDs, and
  // saving always sends the ID.
  modelLabels: ReadonlyMap<string, string>
  configured: boolean
}

export interface LlmSettings {
  activeProvider: LlmProviderId
  // Always all three providers, in backend order.
  providers: ProviderSettings[]
}

// The backend replaces the whole settings file, so every save sends every model.
export interface LlmSettingsUpdate {
  activeProvider: LlmProviderId
  models: Record<LlmProviderId, string>
}

export interface KeyStatus {
  provider: LlmProviderId
  configured: boolean
}

// Same rule the backend enforces; checked here only for immediate feedback.
export const MODEL_ID_PATTERN = /^[A-Za-z0-9._:/-]{1,100}$/

// A failed backend call with its HTTP status kept for callers that need it.
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

// Every failed call reports the backend's `error` (or Spring's `message`) text when present,
// else the caller's fallback with the HTTP status. It never contains a key: the backend's
// messages are fixed text and do not echo request values.
async function apiError(res: Response, fallback: string): Promise<ApiError> {
  const detail = await backendErrorText(res)
  return new ApiError(detail || `${fallback} (HTTP ${res.status})`, res.status)
}

// The text that the backend gives with an error: its `error`, or Spring's `message`. It is
// empty for an answer that has neither, and for one that is empty or no JSON at all.
async function backendErrorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown; message?: unknown }
    if (typeof body.error === 'string') return body.error
    if (typeof body.message === 'string') return body.message
  } catch {
    // An answer that is empty or no JSON has no such text.
  }
  return ''
}

function isProviderId(value: unknown): value is LlmProviderId {
  return typeof value === 'string' && (PROVIDER_IDS as readonly string[]).includes(value)
}

// The backend sends the labels as a JSON object of model ID to name.
function isLabelObject(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((label) => typeof label === 'string')
  )
}

function parseProvider(value: unknown): ProviderSettings {
  const item = value as Partial<Record<keyof ProviderSettings, unknown>> | null
  if (
    !item ||
    !isProviderId(item.id) ||
    typeof item.name !== 'string' ||
    typeof item.model !== 'string' ||
    typeof item.defaultModel !== 'string' ||
    !Array.isArray(item.suggestedModels) ||
    !item.suggestedModels.every((model) => typeof model === 'string') ||
    !isLabelObject(item.modelLabels) ||
    typeof item.configured !== 'boolean'
  ) {
    throw new Error('Invalid provider settings from the backend')
  }
  return {
    id: item.id,
    name: item.name,
    model: item.model,
    defaultModel: item.defaultModel,
    suggestedModels: [...item.suggestedModels],
    // A Map, so a model ID such as "constructor" never finds an inherited object property.
    modelLabels: new Map(Object.entries(item.modelLabels)),
    configured: item.configured,
  }
}

// Type assertions do not validate JSON; check the shape before the UI relies on it.
function parseLlmSettings(value: unknown): LlmSettings {
  const body = value as { activeProvider?: unknown; providers?: unknown } | null
  if (!body || !isProviderId(body.activeProvider) || !Array.isArray(body.providers)) {
    throw new Error('Invalid provider settings from the backend')
  }
  const providers = body.providers.map(parseProvider)
  const ids = providers.map((provider) => provider.id)
  if (ids.length !== PROVIDER_IDS.length || !PROVIDER_IDS.every((id) => ids.includes(id))) {
    throw new Error('Invalid provider settings from the backend')
  }
  return { activeProvider: body.activeProvider, providers }
}

// Load provider settings: GET /api/llm/settings.
export async function loadLlmSettings(signal?: AbortSignal): Promise<LlmSettings> {
  const res = await apiFetch(`/api/llm/settings`, { signal })
  if (!res.ok) throw await apiError(res, 'Failed to load provider settings')
  return parseLlmSettings(await res.json())
}

// Replace provider settings: PUT /api/llm/settings. Returns what the backend saved.
export async function saveLlmSettings(update: LlmSettingsUpdate): Promise<LlmSettings> {
  const res = await apiFetch(`/api/llm/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  })
  if (!res.ok) throw await apiError(res, 'Failed to save provider settings')
  return parseLlmSettings(await res.json())
}

// Restore the default provider and models after an invalid settings file: DELETE /api/llm/settings.
// Saved keys are kept.
export async function resetLlmSettings(): Promise<LlmSettings> {
  const res = await apiFetch(`/api/llm/settings`, { method: 'DELETE' })
  if (!res.ok) throw await apiError(res, 'Failed to reset provider settings')
  return parseLlmSettings(await res.json())
}

// LlmSettingsService.INVALID_FILE_MESSAGE, sent with HTTP 500 for an unreadable llm-settings.json.
// There is no shared contract for error text, so this copy is the one place the frontend depends on it.
const INVALID_SETTINGS_FILE_MESSAGE = 'LLM settings file is invalid'

// Reset repairs this error, so the Settings page offers it only here.
export function isInvalidSettingsFile(error: unknown): boolean {
  return error instanceof ApiError && error.status === 500 && error.message.includes(INVALID_SETTINGS_FILE_MESSAGE)
}

// Save one provider's key: PUT /api/llm/keys/{provider}. The response holds only the status.
export async function saveProviderKey(provider: LlmProviderId, apiKey: string): Promise<KeyStatus> {
  const res = await apiFetch(`/api/llm/keys/${provider}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  })
  if (!res.ok) throw await apiError(res, 'Failed to save the API key')
  const body = (await res.json()) as { provider?: unknown; configured?: unknown } | null
  if (!body || body.provider !== provider || typeof body.configured !== 'boolean') {
    throw new Error('Invalid key status from the backend')
  }
  return { provider, configured: body.configured }
}

// ===== Chat history =====

// Saved history contains role and content; the frontend generates IDs for rendering.
interface HistoryEntry {
  role: 'user' | 'assistant'
  content: string
}

// Load saved chat history: GET /api/agent/history.
// Missing or invalid history files produce an empty array with HTTP 200.
export async function loadChatHistory(): Promise<Message[]> {
  const res = await apiFetch(`/api/agent/history`)
  if (!res.ok) {
    throw new Error(`Failed to load chat history (HTTP ${res.status})`)
  }
  const data = (await res.json()) as HistoryEntry[]
  // Generate local message IDs, using the index to keep each restored batch unique.
  return data.map((entry, index) => ({
    id: `history-${Date.now()}-${index}`,
    role: entry.role,
    content: entry.content,
  }))
}

// Clear saved chat history: DELETE /api/agent/history.
export async function clearChatHistory(): Promise<void> {
  const res = await apiFetch(`/api/agent/history`, { method: 'DELETE' })
  if (!res.ok) {
    throw new Error(`Failed to clear chat history (HTTP ${res.status})`)
  }
}

// ===== Food records =====

// Load a day's food records with IDs: GET /api/food?date=YYYY-MM-DD.
// The backend returns an empty array with HTTP 200 when no records exist.
export async function loadFoodByDate(date: string): Promise<FoodEntry[]> {
  const res = await apiFetch(`/api/food?date=${encodeURIComponent(date)}`)
  if (!res.ok) throw await apiError(res, 'Failed to load food records')
  return (await res.json()) as FoodEntry[]
}

// Delete one food record: DELETE /api/food/{id}.
export async function deleteFood(id: number): Promise<boolean> {
  const res = await apiFetch(`/api/food/${id}`, { method: 'DELETE' })
  if (!res.ok) throw await apiError(res, 'Failed to delete')
  return (await res.json()) as boolean
}

// Delete all food records for a date: DELETE /api/food/date/YYYY-MM-DD.
export async function deleteFoodByDate(date: string): Promise<boolean> {
  const res = await apiFetch(`/api/food/date/${encodeURIComponent(date)}`, { method: 'DELETE' })
  if (!res.ok) throw await apiError(res, 'Failed to delete')
  return (await res.json()) as boolean
}

// ===== Workouts =====

export async function loadWorkoutsByDate(date: string): Promise<WorkoutEntry[]> {
  const res = await apiFetch(`/api/workouts?date=${encodeURIComponent(date)}`)
  if (!res.ok) throw await apiError(res, 'Failed to load workouts')
  return (await res.json()) as WorkoutEntry[]
}

export async function loadWorkoutPlan(startDate: string, goal: string, equipment: string): Promise<WorkoutPlan> {
  const params = new URLSearchParams({ startDate, goal, equipment })
  const res = await apiFetch(`/api/workouts/plan?${params}`)
  if (!res.ok) throw await apiError(res, 'Failed to load workout plan')
  return (await res.json()) as WorkoutPlan
}

export async function createWorkout(workout: Workout): Promise<WorkoutEntry> {
  const res = await apiFetch(`/api/workouts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(workout),
  })
  if (!res.ok) throw await apiError(res, 'Failed to save workout')
  return (await res.json()) as WorkoutEntry
}

export async function updateWorkout(id: number, workout: Workout): Promise<WorkoutEntry> {
  const res = await apiFetch(`/api/workouts/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(workout),
  })
  if (!res.ok) throw await apiError(res, 'Failed to update workout')
  return (await res.json()) as WorkoutEntry
}

export async function deleteWorkout(id: number): Promise<void> {
  const res = await apiFetch(`/api/workouts/${id}`, { method: 'DELETE' })
  if (!res.ok) throw await apiError(res, 'Failed to delete workout')
}
