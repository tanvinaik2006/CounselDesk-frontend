import { useCallback, useEffect, useRef, useState } from 'react'

export interface AsyncState<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
  setData: (value: T | ((prev: T | undefined) => T)) => void
}

/** Load data, keeping the previous value while a reload runs. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], options: { enabled?: boolean; pollMs?: number } = {}): AsyncState<T> {
  const { enabled = true, pollMs } = options
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<unknown>(undefined)
  const [loading, setLoading] = useState(enabled)
  const [tick, setTick] = useState(0)
  const generation = useRef(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }
    const mine = ++generation.current
    setLoading(true)
    loadRef
      .current()
      .then((value) => {
        if (generation.current !== mine) return
        setData(value)
        setError(undefined)
      })
      .catch((err) => {
        if (generation.current === mine) setError(err)
      })
      .finally(() => {
        if (generation.current === mine) setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled])

  useEffect(() => {
    if (!pollMs || !enabled) return
    const id = setInterval(() => setTick((t) => t + 1), pollMs)
    return () => clearInterval(id)
  }, [pollMs, enabled])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, loading, reload, setData: setData as AsyncState<T>['setData'] }
}
