import { allPages, student } from '../api/clients'
import { useEngines } from '../api/engines'
import { useSession } from '../api/session'
import type { Allocation } from '../api/types'
import { localCandidate } from '../fallback/e1'
import { useStage } from './season'
import { useAsync } from './useAsync'

export const HOLDING = ['ALLOTTED', 'ACCEPTED', 'UPGRADE_REQUESTED']

/** Everything the candidate pages share: session, season stage, seat history, profile. */
export function useCandidate() {
  const session = useSession('student')!
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const season = useStage()
  const stageKey = `${season.stage?.kind}-${season.stage?.round?._id}`
  const history = useAsync<Allocation[]>(
    () => allPages((page) => student.allocations({ page, limit: 100 })),
    [session.route, stageKey],
  )
  const held = history.data?.filter((a) => HOLDING.includes(a.status)).at(-1)
  const profile = useAsync(() => localCandidate(session.account.id), [local, session.account.id], { enabled: local })
  return { session, ...season, history, held, profile: profile.data ?? null }
}
