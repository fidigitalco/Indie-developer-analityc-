import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PeriodQuery } from '@/lib/api'
import { toIsoDate } from '@/lib/format'
import type { Granularity, Preset } from '@/lib/types'

interface FiltersState {
  preset: Preset
  start: string
  end: string
  granularity: Granularity
  appId: number | null
}

interface FiltersContextValue extends FiltersState {
  query: PeriodQuery
  setPreset: (p: Preset) => void
  setCustomRange: (start: string, end: string) => void
  setGranularity: (g: Granularity) => void
  setAppId: (id: number | null) => void
}

const STORAGE_KEY = 'devpulse.filters'
const Ctx = createContext<FiltersContextValue | null>(null)

function defaults(): FiltersState {
  const end = new Date()
  const start = new Date()
  start.setDate(end.getDate() - 29)
  return { preset: '30d', start: toIsoDate(start), end: toIsoDate(end), granularity: 'day', appId: null }
}

function load(): FiltersState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...defaults(), ...(JSON.parse(raw) as Partial<FiltersState>) }
  } catch {
    /* ignore corrupt storage */
  }
  return defaults()
}

/** Suggest a sensible chart granularity for a range length. */
function autoGranularity(preset: Preset, start: string, end: string): Granularity {
  if (preset !== 'custom') return 'day'
  const days = (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000 + 1
  if (days > 180) return 'month'
  if (days > 62) return 'week'
  return 'day'
}

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<FiltersState>(load)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const setPreset = useCallback(
    (preset: Preset) => setState((s) => ({ ...s, preset, granularity: preset === 'custom' ? s.granularity : 'day' })),
    [],
  )
  const setCustomRange = useCallback(
    (start: string, end: string) =>
      setState((s) => ({ ...s, preset: 'custom', start, end, granularity: autoGranularity('custom', start, end) })),
    [],
  )
  const setGranularity = useCallback((granularity: Granularity) => setState((s) => ({ ...s, granularity })), [])
  const setAppId = useCallback((appId: number | null) => setState((s) => ({ ...s, appId })), [])

  const value = useMemo<FiltersContextValue>(
    () => ({
      ...state,
      query: {
        preset: state.preset,
        start: state.start,
        end: state.end,
        granularity: state.granularity,
        appId: state.appId,
      },
      setPreset,
      setCustomRange,
      setGranularity,
      setAppId,
    }),
    [state, setPreset, setCustomRange, setGranularity, setAppId],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFilters() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useFilters must be used inside FiltersProvider')
  return v
}
