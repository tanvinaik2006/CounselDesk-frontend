import type { EngineId } from './types'

/** One error type for all three engines, whatever envelope they used. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly engine: EngineId
  readonly requestId?: string

  constructor(engine: EngineId, status: number, code: string, message: string, requestId?: string) {
    super(message)
    this.name = 'ApiError'
    this.engine = engine
    this.status = status
    this.code = code
    this.requestId = requestId
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError
}

/** Plain-language messages for codes a person is likely to hit. */
const friendly: Record<string, string> = {
  UNAUTHORIZED: 'Your session has ended or the email and password do not match.',
  FORBIDDEN: 'This record belongs to another account.',
  VERSION_CONFLICT: 'Your list changed somewhere else. Reload it, then make your edit again.',
  PREFERENCES_LOCKED: 'This list is locked, so it can no longer change.',
  PREFERENCE_WINDOW_CLOSED: 'The preference window for this round is closed.',
  CURRENT_SEAT_REQUIRED: 'Keep the branch you currently hold somewhere in your list.',
  RESULT_UNPUBLISHED: 'Results for this round are not published yet.',
  DECISION_WINDOW_CLOSED: 'Seat decisions for this round are closed.',
  NOT_HELD: 'You no longer hold this seat.',
  ACTION_DISABLED: 'This action is turned off for this round.',
  INVALID_TRANSITION: 'Rounds move DRAFT → OPEN → LOCKED → PROCESSING → COMPLETED → PUBLISHED, one step at a time.',
  ROUND_INCOMPLETE: 'Every participating student needs a successful outcome before the round can complete.',
  ROUND_ALREADY_OPEN: 'Another round is already active this year.',
  PREVIOUS_ROUND_OPEN: 'The previous round must be published and its decision window closed first.',
  ROUND_WINDOW_CLOSED: 'The current time is outside this round’s allowed window.',
  ROUND_BUSY: 'Another round is running. Wait for it to finish or cancel it.',
  ROUND_ORDER: 'Run the previous round to completion first.',
  ROUND_DONE: 'This round has already completed.',
  ROUND_NOT_STARTED: 'This round has not been started on E2 yet.',
  ROUND_NOT_LOADED: 'No snapshot is loaded for this round on E3. Load a context first.',
  RATE_LIMITED: 'Too many attempts. Wait a minute and try again.',
  NETWORK: 'The engine could not be reached.',
  TIMEOUT: 'The engine took too long to answer.',
}

export function describeError(error: unknown): { title: string; detail?: string; code?: string; requestId?: string } {
  if (isApiError(error)) {
    return {
      title: friendly[error.code] ?? error.message,
      detail: friendly[error.code] && error.message !== friendly[error.code] ? error.message : undefined,
      code: error.code,
      requestId: error.requestId,
    }
  }
  if (error instanceof Error) return { title: error.message }
  return { title: 'Something went wrong.' }
}
