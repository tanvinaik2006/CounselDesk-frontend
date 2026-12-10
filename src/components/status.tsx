import type { AllocationStatus, E2State, E3Outcome, ResultOutcome, RoundStatus } from '../api/types'
import { StatusMark, type Fill, type Tone } from './ui'

type Look = [Tone, Fill, string]

const round: Record<RoundStatus, Look> = {
  DRAFT: ['neutral', 'hollow', 'Draft'],
  OPEN: ['info', 'filled', 'Open'],
  LOCKED: ['warn', 'filled', 'Locked'],
  PROCESSING: ['warn', 'hollow', 'Processing'],
  COMPLETED: ['ok', 'hollow', 'Completed'],
  PUBLISHED: ['ok', 'filled', 'Published'],
  FAILED: ['bad', 'struck', 'Failed'],
}
export const RoundStatusMark = ({ status }: { status: RoundStatus }) => {
  const [tone, fill, label] = round[status]
  return <StatusMark tone={tone} fill={fill}>{label}</StatusMark>
}

const allocation: Record<AllocationStatus, Look> = {
  ALLOTTED: ['info', 'hollow', 'Allotted'],
  ACCEPTED: ['ok', 'filled', 'Accepted'],
  UPGRADE_REQUESTED: ['warn', 'filled', 'Upgrade requested'],
  RELEASED: ['neutral', 'struck', 'Released'],
  UPGRADED: ['neutral', 'struck', 'Upgraded away'],
  CANCELLED: ['bad', 'struck', 'Cancelled'],
}
export const AllocationStatusMark = ({ status }: { status: AllocationStatus }) => {
  const [tone, fill, label] = allocation[status]
  return <StatusMark tone={tone} fill={fill}>{label}</StatusMark>
}

const outcome: Record<ResultOutcome, Look> = {
  ALLOTTED: ['ok', 'filled', 'Allotted'],
  UNALLOCATED: ['neutral', 'hollow', 'Unallocated'],
  FAILED: ['bad', 'struck', 'Failed'],
}
export const OutcomeMark = ({ outcome: o }: { outcome: ResultOutcome }) => {
  const [tone, fill, label] = outcome[o]
  return <StatusMark tone={tone} fill={fill}>{label}</StatusMark>
}

const e2: Record<E2State, Look> = {
  NOT_STARTED: ['neutral', 'hollow', 'Not started'],
  RUNNING: ['info', 'filled', 'Running'],
  COMPLETED: ['ok', 'filled', 'Completed'],
  FAILED: ['bad', 'struck', 'Failed'],
  CANCELLED: ['warn', 'struck', 'Cancelled'],
}
export const E2StateMark = ({ state }: { state: E2State }) => {
  const [tone, fill, label] = e2[state]
  return <StatusMark tone={tone} fill={fill}>{label}</StatusMark>
}

const e3: Record<E3Outcome, Look> = {
  ALLOTTED: ['ok', 'filled', 'Allotted'],
  UPGRADED: ['info', 'filled', 'Upgraded'],
  RETAINED: ['neutral', 'filled', 'Retained'],
  UNALLOCATED: ['warn', 'hollow', 'Unallocated'],
  SKIPPED: ['neutral', 'struck', 'Skipped'],
}
export const E3OutcomeMark = ({ outcome: o }: { outcome: E3Outcome }) => {
  const [tone, fill, label] = e3[o]
  return <StatusMark tone={tone} fill={fill}>{label}</StatusMark>
}

/** E3 reason codes are designed to be shown to students; these add plain words. */
export const reasonText: Record<string, string> = {
  SEAT_ALLOTTED: 'Best available seat in preference order',
  BETTER_SEAT_FOUND: 'Moved to a strictly better seat',
  UPGRADE_NOT_REQUESTED: 'Keeps the held seat; no upgrade asked',
  NO_BETTER_SEAT: 'No better seat was free',
  PREFERENCES_NOT_LOCKED: 'Preferences were not locked',
  NO_PREFERENCES: 'No preferences submitted',
  NO_ELIGIBLE_SEAT_CODE: 'Not eligible for any seat code',
  NO_SEAT_AVAILABLE: 'Every eligible seat was taken',
  WITHDRAWN: 'Withdrawn from counselling',
  WITHDRAWN_WITH_HOLDING: 'Withdrawn while holding a seat',
}

export const roundOrder: RoundStatus[] = ['DRAFT', 'OPEN', 'LOCKED', 'PROCESSING', 'COMPLETED', 'PUBLISHED']

/** The six lifecycle steps as a ruled strip of cells. */
export function LifecycleStrip({ status }: { status: RoundStatus }) {
  const at = roundOrder.indexOf(status)
  return (
    <ol className="flex items-center gap-1" aria-label={`Lifecycle: ${status.toLowerCase()}`}>
      {roundOrder.map((s, i) => {
        const done = at >= 0 && i < at
        const current = i === at
        return (
          <li key={s} title={s} className="flex items-center">
            <span
              className={
                current
                  ? 'h-2.5 w-6 rounded-sm bg-cornflower ring-1 ring-ink/70'
                  : done
                    ? 'h-2.5 w-6 rounded-sm bg-ink'
                    : 'h-2.5 w-6 rounded-sm border border-rule-strong bg-paper'
              }
            />
            <span className="sr-only">{s}{current ? ' (current)' : done ? ' (done)' : ''}</span>
          </li>
        )
      })}
      {status === 'FAILED' && <span className="ml-2 text-xs font-semibold text-bad">Failed</span>}
    </ol>
  )
}
