import { useEngines } from '../../api/engines'
import { DemoModeSwitch, EngineBoard } from '../../components/engines'
import { Button, PageHeader } from '../../components/ui'
import { restartSeason } from '../../fallback/season'

export function Status() {
  const { demoMode, engines } = useEngines()
  const local = demoMode || engines.e1.mode === 'fallback'
  return (
    <>
      <PageHeader
        title="Service status"
        description="The portal runs on three services. If one cannot be reached, the portal switches to a standby copy that follows the same rules, and switches back when the service returns."
      />
      <EngineBoard />
      <div className="mt-4 max-w-md rounded-lg border border-rule bg-paper p-4"><DemoModeSwitch /></div>
      {local && (
        <section className="mt-8 rounded-lg border border-rule bg-paper p-5">
          <h2 className="font-bold">Practice season</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            While the records service is on standby, the portal runs a practice season in this browser: sample candidates, real participating colleges with illustrative seats, and a compressed calendar that moves by itself. Sample candidates are offered on the sign-in page.
          </p>
          <Button className="mt-4" onClick={() => void restartSeason()}>Start a new practice season</Button>
        </section>
      )}
    </>
  )
}
