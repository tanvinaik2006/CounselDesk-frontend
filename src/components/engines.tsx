import { RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { engineStore, probe, useEngines, type EngineState } from '../api/engines'
import type { EngineId } from '../api/types'
import { config, engineMeta } from '../config'
import { cn } from '../lib/format'
import { Button, Mark } from './ui'

const ids: EngineId[] = ['e1', 'e2', 'e3']

function useSecondsSince(since?: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!since) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [since])
  return since ? Math.max(0, Math.floor((now - since) / 1000)) : 0
}

export function modeLabel(state: EngineState, demo: boolean) {
  if (demo) return 'Practice season'
  if (state.mode === 'live') return state.localEndpoints.length ? 'Live, partly local' : 'Live'
  if (state.mode === 'fallback') return 'Standby copy'
  return 'Connecting'
}

function EngineLine({ id, compact }: { id: EngineId; compact?: boolean }) {
  const { engines, demoMode } = useEngines()
  const state = engines[id]
  const seconds = useSecondsSince(state.mode === 'checking' ? state.checkingSince : undefined)
  const live = !demoMode && state.mode === 'live'
  const checking = !demoMode && state.mode === 'checking'
  return (
    <div className="flex items-center gap-2" title={state.reason ?? engineMeta[id].role}>
      <Mark tone={live ? 'ok' : checking ? 'info' : 'warn'} fill={live ? 'filled' : 'hollow'} className={checking ? 'animate-pulse' : undefined} />
      <span className="w-5 text-xs font-bold">{engineMeta[id].short}</span>
      <span className={cn('text-xs', live ? 'text-ok' : checking ? 'text-cornflower-ink' : 'text-warn', 'font-semibold')}>
        {checking ? `Waking${seconds > 2 ? ` · ${seconds}s` : '…'}` : modeLabel(state, demoMode)}
      </span>
      {!compact && live && state.latencyMs !== undefined && <span className="text-2xs text-ink-3">{state.latencyMs} ms</span>}
    </div>
  )
}

/** Small, always-visible strip: which engines are live and which are local. */
export function EngineStrip({ compact, className }: { compact?: boolean; className?: string }) {
  return (
    <div className={cn(compact ? 'flex flex-wrap items-center gap-x-4 gap-y-1' : 'space-y-1.5', className)} aria-label="Engine connection status">
      {ids.map((id) => (
        <EngineLine key={id} id={id} compact={compact} />
      ))}
    </div>
  )
}

export function DemoModeSwitch() {
  const { demoMode } = useEngines()
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
      <span>
        <span className="font-semibold text-ink">Practice season</span>
        <span className="block text-ink-3">Run the whole season in this browser, even when the services are up</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={demoMode}
        onChange={(e) => engineStore.setDemoMode(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-5 w-9 shrink-0 rounded-full border border-ink/60 bg-paper transition-colors peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cornflower-ink after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-ink after:transition-transform peer-checked:after:translate-x-4 peer-checked:after:bg-canvas"
      />
    </label>
  )
}

/** The full engine board for the overview page. */
export function EngineBoard() {
  const { engines, demoMode } = useEngines()
  return (
    <div className="divide-y divide-rule rounded-lg border border-rule bg-paper">
      {ids.map((id) => (
        <EngineRow key={id} id={id} state={engines[id]} demo={demoMode} />
      ))}
    </div>
  )
}

function EngineRow({ id, state, demo }: { id: EngineId; state: EngineState; demo: boolean }) {
  const seconds = useSecondsSince(state.mode === 'checking' ? state.checkingSince : undefined)
  const [busy, setBusy] = useState(false)
  const live = !demo && state.mode === 'live'
  const checking = !demo && state.mode === 'checking'
  const meta = engineMeta[id]
  return (
    <div className="grid gap-3 px-4 py-3.5 sm:grid-cols-[16rem_1fr_auto] sm:items-center">
      <div>
        <p className="text-sm font-bold">
          {meta.short} · {meta.name}
        </p>
        <p className="text-xs text-ink-3">{meta.role}</p>
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <Mark tone={live ? 'ok' : checking ? 'info' : 'warn'} fill={live ? 'filled' : 'hollow'} className={checking ? 'animate-pulse' : undefined} />
          <span className={cn('text-sm font-semibold', live ? 'text-ok' : checking ? 'text-cornflower-ink' : 'text-warn')}>
            {checking ? `Waking up · ${seconds}s` : demo ? 'Practice season' : live ? 'Running' : 'Standby copy'}
          </span>
          {live && state.latencyMs !== undefined && <span className="text-xs text-ink-3">{state.latencyMs} ms health check</span>}
        </div>
        <p className="mt-1 text-xs text-ink-2">
          {checking ? (
            seconds > 5 ? (
              <>This service sleeps when idle and can take up to a minute to wake. The portal waits, and switches to the standby copy if it does not answer within {config.coldStartTimeoutMs / 1000} s.</>
            ) : (
              <>Checking <span className="font-mono">{meta.healthPath}</span></>
            )
          ) : demo ? (
            'The practice season is on, so a standby copy in this browser answers for this service.'
          ) : live ? (
            state.localEndpoints.length ? `Standby copy answers for: ${state.localEndpoints.join(', ')}` : `Answering at ${config.baseUrl[id]}`
          ) : (
            <>{state.reason} A standby copy with the same rules is answering instead. Checked again every {config.reprobeMs / 1000} s.</>
          )}
        </p>
      </div>
      {!demo && (
        <Button
          size="sm"
          icon={<RotateCw className="size-3.5" />}
          loading={busy || checking}
          onClick={async () => {
            setBusy(true)
            await probe(id, true)
            setBusy(false)
          }}
        >
          Check again
        </Button>
      )}
    </div>
  )
}
