// Small per-browser memory of IDs the office has seen, because E1 has no
// list endpoints for students or rule sets. Kept in localStorage only as a
// convenience; nothing depends on it being there.

type Kind = 'ruleSets' | 'students'
export interface KnownItem {
  id: string
  label: string
}

const key = (kind: Kind) => `counseldesk.known.${kind}`

export function readKnown(kind: Kind): KnownItem[] {
  try {
    return JSON.parse(localStorage.getItem(key(kind)) ?? '[]') as KnownItem[]
  } catch {
    return []
  }
}

export function remember(kind: Kind, item: KnownItem) {
  try {
    const next = [item, ...readKnown(kind).filter((k) => k.id !== item.id)].slice(0, 50)
    localStorage.setItem(key(kind), JSON.stringify(next))
  } catch {
    /* ignore */
  }
}

/** datetime-local value → ISO 8601 with the browser's offset, as E1 requires. */
export function localToIso(value: string) {
  if (!value) return ''
  const date = new Date(value)
  const offset = -date.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0')
  return `${value.length === 16 ? `${value}:00` : value}${sign}${pad(offset / 60)}:${pad(offset % 60)}`
}

export function isoToLocal(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
