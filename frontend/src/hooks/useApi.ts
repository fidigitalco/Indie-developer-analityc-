import { useCallback, useEffect, useState } from 'react'

export interface ApiState<T> {
  data: T | undefined
  error: Error | undefined
  /** True only while there is no data yet (initial load). */
  loading: boolean
  /** True while any request is in flight, including background refreshes. */
  fetching: boolean
  reload: () => void
}

/**
 * Minimal data-fetching hook. Keeps showing the previous data while a new request runs,
 * ignores responses from stale requests and never sets state after unmount.
 */
export function useApi<T>(fetcher: () => Promise<T>, deps: readonly unknown[]): ApiState<T> {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<Error>()
  const [fetching, setFetching] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancelled = false // set when deps change or the component unmounts
    setFetching(true)
    fetcher()
      .then((d) => {
        if (cancelled) return
        setData(d)
        setError(undefined)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)))
      })
      .finally(() => {
        if (!cancelled) setFetching(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, loading: fetching && data === undefined && !error, fetching, reload }
}
