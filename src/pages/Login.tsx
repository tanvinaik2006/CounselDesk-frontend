import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useEngines } from '../api/engines'
import { describeError } from '../api/errors'
import { login, useSession, type Portal } from '../api/session'
import { DemoModeSwitch, EngineStrip } from '../components/engines'
import { Wordmark } from '../components/layout'
import { Button, Field, Notice } from '../components/ui'
import { config } from '../config'
import { DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD, DEMO_STUDENT_PASSWORD } from '../fallback/db'
import { demoStudents } from '../fallback/e1'
import { cn, fmt } from '../lib/format'
import { useAsync } from '../lib/useAsync'

export function Login({ portal }: { portal: Portal }) {
  const session = useSession(portal)
  const navigate = useNavigate()
  const location = useLocation()
  const { demoMode, engines } = useEngines()
  const e1Local = demoMode || engines.e1.mode === 'fallback'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [year, setYear] = useState(config.academicYear)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const personas = useAsync(() => demoStudents(5), [], { enabled: portal === 'student' && e1Local })
  const from = (location.state as { from?: string } | null)?.from ?? `/${portal}`

  if (session) return <Navigate to={from} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(portal, portal === 'student' ? { academicYear: year, email: email.trim(), password } : { email: email.trim(), password })
      navigate(from, { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const student = portal === 'student'
  const err = error ? describeError(error) : null

  return (
    <div className={cn('grid min-h-dvh lg:grid-cols-[1fr_28rem]', student ? 'bg-pear' : 'bg-mist')}>
      <div className="hidden flex-col justify-between p-10 lg:flex">
        <Wordmark />
        <div className="max-w-md">
          <p className={cn('text-2xs font-bold tracking-[0.12em] uppercase', student ? 'text-pear-ink' : 'text-mist-ink')}>{student ? 'Student copy' : 'Office copy'}</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.015em]">
            {student ? 'Rank your choices, lock them, and decide on your seat.' : 'Run the rounds, watch allocation happen in merit order, and audit every seat.'}
          </h1>
          <p className={cn('mt-3 text-base', student ? 'text-pear-ink' : 'text-mist-ink')}>
            {student
              ? 'Your list is saved with a version number, so two tabs can never overwrite each other. Locking is final for the round.'
              : 'Round transitions, students, rules and seat pools live in E1. Allocation runs on E2; E3 previews outcomes.'}
          </p>
        </div>
        <EngineStrip className="w-fit rounded-md border border-ink/15 bg-paper/50 p-3" />
      </div>
      <div className="flex flex-col justify-center bg-canvas px-6 py-10 sm:px-10">
        <div className="mb-8 lg:hidden"><Wordmark /></div>
        <h2 className="text-xl font-bold">{student ? 'Student sign in' : 'Counselling office sign in'}</h2>
        <p className="mt-1 text-sm text-ink-2">
          {student ? 'Use the email your counselling office registered.' : 'Super admins and counselling admins only.'}
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          {student && (
            <Field label="Academic year" hint={`Starting year, e.g. ${config.academicYear} for ${fmt.year(config.academicYear)}`}>
              {(id) => <input id={id} className="field" type="number" min={2000} max={2200} value={year} onChange={(e) => setYear(Number(e.target.value))} required />}
            </Field>
          )}
          <Field label="Email">
            {(id) => <input id={id} className="field" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required aria-invalid={!!err || undefined} />}
          </Field>
          <Field label="Password">
            {(id) => <input id={id} className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required aria-invalid={!!err || undefined} />}
          </Field>
          {err && (
            <Notice tone="bad" title={err.code === 'UNAUTHORIZED' ? 'That email and password do not match an account.' : err.title}>
              {err.code === 'UNAUTHORIZED' ? (student ? 'Check the academic year too: accounts belong to one year.' : 'Only ACTIVE administrators can sign in.') : err.detail}
            </Notice>
          )}
          <Button type="submit" variant="primary" loading={busy} className="w-full" disabled={!email || !password}>
            Sign in
          </Button>
        </form>

        {e1Local && (
          <div className="mt-8 rounded-md border border-dashed border-rule-strong bg-paper p-4">
            <p className="text-sm font-semibold">Synthetic demo accounts</p>
            <p className="mt-0.5 text-xs text-ink-3">E1 is running on the local replica, which has these personas. They do not exist on the live engine.</p>
            {student ? (
              <ul className="mt-3 divide-y divide-rule text-sm">
                {(personas.data ?? []).map((p) => (
                  <li key={p.email}>
                    <button type="button" className="flex w-full items-center justify-between gap-3 py-2 text-left hover:text-cornflower-ink" onClick={() => { setEmail(p.email); setPassword(DEMO_STUDENT_PASSWORD); setYear(p.academicYear) }}>
                      <span><span className="font-semibold">{p.name}</span> <span className="text-ink-3">rank {p.rank} · {p.category}</span></span>
                      <span className="text-xs font-semibold">Use</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <button type="button" className="link mt-3 text-sm" onClick={() => { setEmail(DEMO_ADMIN_EMAIL); setPassword(DEMO_ADMIN_PASSWORD) }}>
                Use the synthetic counselling administrator
              </button>
            )}
            <p className="mt-3 text-xs text-ink-3">
              Password: <span className="font-mono">{student ? DEMO_STUDENT_PASSWORD : DEMO_ADMIN_PASSWORD}</span>
            </p>
          </div>
        )}
        <div className="mt-6 rounded-md border border-rule bg-paper p-3"><DemoModeSwitch /></div>
        <p className="mt-6 text-sm text-ink-3">
          {student ? <>Counselling staff? <Link className="link" to="/admin/login">Office sign in</Link></> : <>Student? <Link className="link" to="/student/login">Student sign in</Link></>}
          {' · '}
          <Link className="link" to="/">Public catalogue</Link>
        </p>
      </div>
    </div>
  )
}
