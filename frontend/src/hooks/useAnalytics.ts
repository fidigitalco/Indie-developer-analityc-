import { useFilters } from '@/context/FiltersContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import type { PeriodQuery } from '@/lib/api'
import { formatMoney, formatNumber } from '@/lib/format'
import { useApi } from './useApi'

/** Fetch an analytics endpoint for the current global filters; refetches after data mutations. */
export function useAnalytics<T>(fetcher: (q: PeriodQuery) => Promise<T>, opts: { ignoreAppFilter?: boolean } = {}) {
  const { query } = useFilters()
  const { dataVersion } = useWorkspace()
  const q = opts.ignoreAppFilter ? { ...query, appId: null } : query
  return useApi(() => fetcher(q), [q.preset, q.start, q.end, q.granularity, q.appId, dataVersion])
}

export function useMoneyFormatters() {
  const { currency } = useWorkspace()
  return {
    currency,
    money: (v: number) => formatMoney(v, currency),
    moneyAxis: (v: number) => formatMoney(v, currency, { compact: true }),
    count: (v: number) => formatNumber(v),
    countAxis: (v: number) => formatNumber(v, { compact: true }),
  }
}
