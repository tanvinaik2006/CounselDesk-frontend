import type { E3Context } from '../api/types'
import { getDb } from '../fallback/db'
import scenarios from '../fallback/data/e3-scenarios.json'

export interface Scenario {
  id: string
  name: string
  description: string
  context: E3Context
}

export const fixtureScenarios = scenarios as unknown as Scenario[]

/**
 * Build an E3 snapshot from the local E1 replica for a round, following the
 * E1 → E3 mapping in the planner's README: verified facts only, locked lists,
 * current holdings with their upgrade flag, vacancies net of held seats.
 * E1's eligibility groups have no E3 rule key, so each category seat code
 * requires only the matching vertical category (OPEN requires nothing).
 */
export async function contextFromLocalE1(roundId: string): Promise<E3Context> {
  const db = await getDb()
  const round = db.rounds.find((r) => r._id === roundId)
  if (!round) throw new Error('Round not found on the local replica')
  const rules = db.ruleSets.find((r) => r._id === round.ruleSet)
  const categories = rules?.seatCategories.map((c) => c.category) ?? [...new Set(db.pools.map((p) => p.category))]
  const holdings = new Map(db.holdings.filter((h) => h.academicYear === round.academicYear).map((h) => [h.student, db.allocations.find((a) => a._id === h.allocation)]))
  return {
    roundId: round._id,
    academicYear: String(round.academicYear),
    snapshotId: `local-${Date.now().toString(36)}`,
    ruleSet: {
      id: rules?._id ?? 'local-rules',
      version: String(rules?.version ?? 1),
      strategy: 'ORDERED_FIRST_FIT',
      inventoryMode: 'DISJOINT_POOLS',
      roster: categories.map((code) => {
        const rule = rules?.seatCategories.find((c) => c.category === code)
        const open = !rule || rule.allowedStudentCategories.length > 1
        return { code, requires: open ? {} : { verticalCategory: rule!.allowedStudentCategories } }
      }),
    },
    seatPools: db.pools
      .filter((p) => p.academicYear === round.academicYear && categories.includes(p.category))
      .map((p) => ({ id: p._id, collegeId: p.college, branchId: p.branch, seatCode: p.category, totalSeats: p.totalSeats, availableSeats: p.availableSeats })),
    candidates: db.students
      .filter((s) => s.academicYear === round.academicYear)
      .map((s) => {
        const list = db.preferences.find((p) => p.student === s._id && p.round === roundId)
        const held = holdings.get(s._id)
        return {
          id: s._id,
          rank: s.rank,
          dateOfBirth: s.dateOfBirth.slice(0, 10),
          status: s.status === 'WITHDRAWN' ? ('WITHDRAWN' as const) : ('ACTIVE' as const),
          facts: { verticalCategory: s.verificationStatus === 'VERIFIED' ? s.category : 'OPEN', rural: false, kannadaMedium: false, govtEligible: true, region: null, specialClaims: [] },
          preferencesLocked: !!list?.locked,
          preferences: (list?.choices ?? []).map((c) => ({ collegeId: c.college, branchId: c.branch })),
          currentHolding: held ? { poolId: held.seatMatrix, upgradeRequested: held.status === 'UPGRADE_REQUESTED' } : null,
        }
      }),
  }
}
