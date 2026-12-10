const dateTime = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const dateOnly = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const timeOnly = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const number = new Intl.NumberFormat('en-IN')

export const fmt = {
  dateTime: (iso?: string | number) => (iso ? dateTime.format(new Date(iso)) : '—'),
  date: (iso?: string) => (iso ? dateOnly.format(new Date(iso)) : '—'),
  time: (iso?: string | number) => (iso ? timeOnly.format(new Date(iso)) : '—'),
  n: (value?: number) => (value === undefined ? '—' : number.format(value)),
  year: (y: number) => `${y}–${String((y + 1) % 100).padStart(2, '0')}`,
  /** "SC_RURAL" → "Sc rural" is wrong for codes; keep codes as codes, humanise enums. */
  enumLabel: (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' '),
  shortId: (id?: string) => (id ? `…${id.slice(-6)}` : '—'),
  pct: (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0),
  /** A college with its city, unless the official name already ends with it. */
  college: (c: { name: string; location: string }) => {
    const city = c.location.split(',')[0].trim()
    return c.name.toLowerCase().includes(city.toLowerCase()) ? c.name : `${c.name}, ${c.location}`
  },
}

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}
