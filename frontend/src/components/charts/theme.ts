import { useEffect, useState } from 'react'

export interface ChartTheme {
  series: [string, string, string, string, string]
  grid: string
  axis: string
  surface: string
}

function read(): ChartTheme {
  const s = getComputedStyle(document.documentElement)
  const v = (n: string) => s.getPropertyValue(n).trim()
  return {
    series: [v('--chart-1'), v('--chart-2'), v('--chart-3'), v('--chart-4'), v('--chart-5')],
    grid: v('--chart-grid'),
    axis: v('--chart-axis'),
    surface: v('--chart-surface'),
  }
}

/**
 * SVG presentation attributes can't reliably resolve CSS variables, so chart colors are
 * read from the active theme and refreshed when the <html> class (dark/light) changes.
 */
export function useChartTheme(): ChartTheme {
  const [theme, setTheme] = useState(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return theme
}

/** Fixed color slot per revenue source: color follows the entity, never its rank. */
export const SOURCE_SLOT: Record<string, number> = { google_play: 0, app_store: 1, admob: 2, stripe: 3 }
export const SOURCE_LABEL: Record<string, string> = {
  app_store: 'App Store',
  google_play: 'Google Play',
  admob: 'AdMob',
  stripe: 'Stripe',
}
// Stack order chosen so every adjacent pair passes the CVD separation check.
export const SOURCE_ORDER = ['google_play', 'app_store', 'admob', 'stripe'] as const
