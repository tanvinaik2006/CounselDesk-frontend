import { allPages, catalogue } from '../api/clients'
import type { Branch, College, SeatPool } from '../api/types'
import { useAsync } from './useAsync'

export interface CatalogueIndex {
  pools: SeatPool[]
  poolById: Map<string, SeatPool>
  branchById: Map<string, { branch: Branch; college: College }>
  /** Programmes that have at least one seat pool this year. */
  offered: { branch: Branch; college: College; pools: SeatPool[] }[]
}

let cache: { year: number; at: number; promise: Promise<CatalogueIndex> } | null = null

export function invalidateCatalogue() {
  cache = null
}

/** Every seat pool for a year (with populated college and branch), indexed. Cached for 20 s. */
export function loadCatalogueIndex(year: number, fresh = false): Promise<CatalogueIndex> {
  if (!fresh && cache && cache.year === year && Date.now() - cache.at < 20_000) return cache.promise
  const promise = allPages((page) => catalogue.seatPools({ academicYear: year, page, limit: 100 })).then((pools) => {
    const poolById = new Map(pools.map((p) => [p._id, p]))
    const branchById = new Map<string, { branch: Branch; college: College }>()
    const grouped = new Map<string, { branch: Branch; college: College; pools: SeatPool[] }>()
    for (const pool of pools) {
      branchById.set(pool.branch._id, { branch: pool.branch, college: pool.college })
      const entry = grouped.get(pool.branch._id) ?? { branch: pool.branch, college: pool.college, pools: [] }
      entry.pools.push(pool)
      grouped.set(pool.branch._id, entry)
    }
    const offered = [...grouped.values()].sort((a, b) => a.college.name.localeCompare(b.college.name) || a.branch.programCode.localeCompare(b.branch.programCode))
    return { pools, poolById, branchById, offered }
  })
  promise.catch(() => {
    if (cache?.promise === promise) cache = null
  })
  cache = { year, at: Date.now(), promise }
  return promise
}

export function useCatalogueIndex(year: number) {
  return useAsync(() => loadCatalogueIndex(year), [year])
}
