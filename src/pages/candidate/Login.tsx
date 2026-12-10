import { ArrowRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useEngines } from '../../api/engines'
import { describeError } from '../../api/errors'
import { login, useSession } from '../../api/session'
import { Button, Field, Notice } from '../../components/ui'
import { config } from '../../config'
import { DEMO_STUDENT_PASSWORD } from '../../fallback/db'
import { demoStudents } from '../../fallback/e1'
import { fmt } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'

export function CandidateLogin() {
  const session = useSession('student')
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const samples = useAsync(() => demoStudents(), [local], { enabled: local })
  const next = params.get('next') ?? (location.state as { from?: string } | null)?.from ?? '/candidate'

  if (session) return <Navigate to={next.startsWith('/') ? next : '/candidate'} replace />

  async function signIn(address: string, secret: string, key: string) {
    setBusy(key)
    setError(null)
    try {
      await login('student', { academicYear: config.academicYear, email: address.trim(), password: secret })
      navigate(next.startsWith('/') ? next : '/candidate', { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const err = error ? describeError(error) : null

  return (
    <div className="mx-auto grid max-w-4xl gap-6 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="rounded-lg border border-ink/15 bg-paper p-6">
        <h1 className="text-xl font-bold">Candidate login</h1>
        <p className="mt-1 text-sm text-ink-2">Counselling for {fmt.year(config.academicYear)}. Use the email and password you registered with.</p>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            void signIn(email, password, 'form')
          }}
        >
          <Field label="Email">{(id) => <input id={id} type="email" autoComplete="username" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Field label="Password">{(id) => <input id={id} type="password" autoComplete="current-password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
          {err && <Notice tone="bad" title={err.title}>{err.detail}</Notice>}
          <Button type="submit" variant="primary" className="w-full" loading={busy === 'form'} disabled={!email || !password || busy !== null}>Sign in</Button>
        </form>
        <p className="mt-6 text-xs text-ink-3">Not registered? Registration and document verification close before counselling opens. See the <Link to="/faq" className="link">FAQ</Link>.</p>
      </section>

      {local ? (
        <section className="rounded-lg border border-ink/15 bg-pear p-6">
          <p className="text-2xs font-bold tracking-[0.12em] text-pear-ink uppercase">Practice season</p>
          <h2 className="mt-1 font-bold">Sign in as a sample candidate</h2>
          <p className="mt-1 text-sm text-pear-ink">Each one has a different rank and category, so you can see how far a rank goes. Their password is <span className="font-mono">{DEMO_STUDENT_PASSWORD}</span>.</p>
          <ul className="mt-4 divide-y divide-ink/10 rounded-md border border-ink/15 bg-paper/70">
            {(samples.data ?? []).map((s) => (
              <li key={s.email}>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void signIn(s.email, DEMO_STUDENT_PASSWORD, s.email)}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-paper disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{s.name}</span>
                    <span className="block text-xs text-ink-2">Rank {fmt.n(s.rank)} · {s.category === 'OPEN' ? 'General merit' : s.category} · {s.applicationNumber}</span>
                  </span>
                  {busy === s.email ? <span className="text-xs font-semibold">Signing in…</span> : <ArrowRight className="size-4 text-ink-2" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="rounded-lg border border-ink/15 bg-pear-50 p-6 text-sm text-pear-ink">
          <h2 className="font-bold text-ink">Before you sign in</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Keep your rank card and category certificate at hand.</li>
            <li>Choice filling is open only during the dates on the schedule.</li>
            <li>Never share your password. Counselling staff will never ask for it.</li>
          </ul>
        </section>
      )}
    </div>
  )
}
