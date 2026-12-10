import { AlertTriangle, Loader2, RotateCw } from 'lucide-react'
import { forwardRef, useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { describeError } from '../api/errors'
import { cn, fmt } from '../lib/format'

// ---------- buttons ----------

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-canvas border border-ink hover:bg-ink-2 active:bg-black',
  secondary: 'bg-paper text-ink border border-rule-strong hover:border-ink hover:bg-canvas active:bg-mist-50',
  quiet: 'bg-transparent text-ink border border-transparent hover:bg-ink/5 active:bg-ink/10',
  danger: 'bg-paper text-bad border border-bad/50 hover:bg-bad-50 hover:border-bad active:bg-bad-50',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-semibold whitespace-nowrap transition-[background-color,border-color,color] duration-150',
        'disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-9 px-3.5 text-sm',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : icon}
      {children}
    </button>
  )
})

// ---------- state marks ----------
// States are marks in a fixed cell: filled holds, hollow waits, struck is
// spent (released, cancelled, failed). Colour adds meaning on top.

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral'
export type Fill = 'filled' | 'hollow' | 'struck'

const toneInk: Record<Tone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-cornflower-ink',
  neutral: 'text-ink-3',
}

export function Mark({ tone = 'neutral', fill = 'filled', className }: { tone?: Tone; fill?: Fill; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className={cn('size-3 shrink-0', toneInk[tone], className)}>
      <rect x="1.5" y="1.5" width="9" height="9" rx="1.5" fill={fill === 'filled' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" />
      {fill === 'struck' && <path d="M2 10 10 2" stroke="currentColor" strokeWidth="1.4" />}
    </svg>
  )
}

export function StatusMark({ tone = 'neutral', fill = 'filled', children, className }: { tone?: Tone; fill?: Fill; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide whitespace-nowrap uppercase', toneInk[tone], fill === 'struck' && 'line-through decoration-1', className)}>
      <Mark tone={tone} fill={fill} />
      <span className={tone === 'neutral' ? 'text-ink-2' : undefined}>{children}</span>
    </span>
  )
}

// ---------- layout pieces ----------

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 max-w-3xl">
        <h1 className="text-2xl font-bold tracking-[-0.015em]">{title}</h1>
        {description && <p className="mt-1.5 text-base text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** A ruled section of the form. Never nested inside another Section. */
export function Section({ title, description, actions, children, className, flush }: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  flush?: boolean
}) {
  return (
    <section className={cn('rounded-lg border border-rule bg-paper', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-md font-bold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-ink-3">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={flush ? undefined : 'p-4'}>{children}</div>
    </section>
  )
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children(id)}
      {error ? <p className="mt-1 text-xs text-bad">{error}</p> : hint ? <p className="mt-1 text-xs text-ink-3">{hint}</p> : null}
    </div>
  )
}

export function KeyValues({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-ink-3">{k}</dt>
          <dd className="min-w-0 font-medium break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

// ---------- tables ----------

const alignClass = { left: 'text-left', right: 'text-right', center: 'text-center' } as const

export function Table({ children, className, caption }: { children: ReactNode; className?: string; caption?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full border-collapse text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}
export function Th({ children, className, align = 'left' }: { children?: ReactNode; className?: string; align?: 'left' | 'right' | 'center' }) {
  return (
    <th scope="col" className={cn('sticky top-0 border-b border-rule bg-paper px-3 py-2 text-2xs font-bold tracking-wider whitespace-nowrap text-ink-3 uppercase', alignClass[align], className)}>
      {children}
    </th>
  )
}
export function Td({ children, className, align = 'left', colSpan }: { children?: ReactNode; className?: string; align?: 'left' | 'right' | 'center'; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cn('border-b border-rule/70 px-3 py-2 align-middle', alignClass[align], className)}>
      {children}
    </td>
  )
}

export function SkeletonRows({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} aria-hidden>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="border-b border-rule/70 px-3 py-2.5">
              <div className="skeleton h-3.5 rounded" style={{ width: `${55 + ((r * 7 + c * 13) % 40)}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

export function SkeletonBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-busy className="space-y-2.5">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-3.5 rounded" style={{ width: `${90 - i * 14}%` }} />
      ))}
    </div>
  )
}

export function Pager({ page, hasMore, onPage, loading, label }: { page: number; hasMore: boolean; onPage: (p: number) => void; loading?: boolean; label?: string }) {
  return (
    <nav aria-label={label ?? 'Pagination'} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
      <span className="text-ink-3">Page {page}</span>
      <div className="flex gap-2">
        <Button size="sm" disabled={page <= 1 || loading} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button size="sm" disabled={!hasMore || loading} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  )
}

// ---------- feedback ----------

export function Notice({ tone = 'info', title, children, action, className }: { tone?: Tone; title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  const ground: Record<Tone, string> = {
    ok: 'bg-ok-50 border-ok/30',
    warn: 'bg-warn-50 border-warn/30',
    bad: 'bg-bad-50 border-bad/30',
    info: 'bg-cornflower-50 border-cornflower/50',
    neutral: 'bg-mist-50 border-rule',
  }
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cn('flex flex-wrap items-start gap-3 rounded-md border px-3.5 py-3 text-sm', ground[tone], className)}>
      <Mark tone={tone} fill={tone === 'bad' ? 'struck' : tone === 'warn' ? 'hollow' : 'filled'} className="mt-1" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{title}</p>
        {children && <div className="mt-0.5 text-ink-2">{children}</div>}
      </div>
      {action}
    </div>
  )
}

export function ErrorNotice({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const d = describeError(error)
  return (
    <Notice
      tone="bad"
      className={className}
      title={d.title}
      action={onRetry && <Button size="sm" icon={<RotateCw className="size-3.5" />} onClick={onRetry}>Try again</Button>}
    >
      {(d.detail || d.code) && (
        <p>
          {d.detail}
          {d.code && <span className="ml-1 font-mono text-xs text-ink-3">{d.code}{d.requestId ? ` · ${d.requestId}` : ''}</span>}
        </p>
      )}
    </Notice>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 px-4 py-8">
      <p className="text-md font-semibold">{title}</p>
      {children && <div className="max-w-prose text-sm text-ink-2">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function Progress({ value, max, label, tone = 'info' }: { value: number; max: number; label: string; tone?: 'info' | 'ok' | 'bad' }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const fill = tone === 'ok' ? 'bg-ok' : tone === 'bad' ? 'bg-bad' : 'bg-cornflower'
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="h-2 w-full overflow-hidden rounded-sm bg-mist">
      <div className={cn('h-full transition-[width] duration-300 ease-out', fill)} style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Seats left in a pool, drawn as a ruled bar. */
export function SeatBar({ available, total }: { available: number; total: number }) {
  const tone = available === 0 ? 'text-bad' : available / Math.max(total, 1) <= 0.2 ? 'text-warn' : 'text-ink'
  return (
    <div className="flex min-w-32 items-center gap-2.5">
      <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-mist" aria-hidden>
        <div className="h-full bg-cornflower" style={{ width: `${total ? (available / total) * 100 : 0}%` }} />
      </div>
      <span className={cn('w-14 text-right text-sm font-semibold tabular-nums', tone)}>
        {available}/{total}
      </span>
    </div>
  )
}

// ---------- the carbon receipt (signature) ----------

export interface ReceiptData {
  title: string
  requestId: string
  at: number
  lines: [string, ReactNode][]
  route: 'live' | 'fallback'
}

/**
 * The carbon slip printed under every committed action. Its serial number is
 * the request id E1 recorded in the audit trail, so an evaluator can find the
 * same action on the audit page.
 */
export function Receipt({ data, onDismiss }: { data: ReceiptData; onDismiss?: () => void }) {
  return (
    <div className="animate-slip relative overflow-hidden rounded-md border border-dashed border-rule-strong bg-paper shadow-slip" role="status">
      <div className="flex items-baseline justify-between gap-4 border-b border-dashed border-rule px-4 py-2.5">
        <p className="text-sm font-bold">{data.title}</p>
        <p className="font-mono text-2xs text-ink-3">No. {data.requestId}</p>
      </div>
      <div className="grid gap-x-6 gap-y-1 px-4 py-3 text-sm sm:grid-cols-2">
        {data.lines.map(([k, v]) => (
          <p key={k} className="flex justify-between gap-3 border-b border-dotted border-rule/80 py-0.5">
            <span className="text-ink-3">{k}</span>
            <span className="text-right font-semibold">{v}</span>
          </p>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 bg-canvas px-4 py-2 text-2xs text-ink-3">
        <span>
          Recorded {fmt.time(data.at)} · {data.route === 'live' ? 'Live E1' : 'Local E1 replica'}
        </span>
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="font-semibold text-ink-2 hover:text-ink">
            Dismiss
          </button>
        )}
      </div>
    </div>
  )
}

export function InlineWarning({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-warn">
      <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
