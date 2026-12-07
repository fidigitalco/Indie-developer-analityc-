import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Assumptions } from '@/components/Assumptions'
import { BarList } from '@/components/charts/BarList'
import { ChartCard } from '@/components/charts/ChartCard'
import { KpiGrid } from '@/components/charts/KpiCard'
import { SOURCE_LABEL, SOURCE_ORDER, SOURCE_SLOT, useChartTheme } from '@/components/charts/theme'
import type { SeriesDef } from '@/components/charts/TrendChart'
import { Waterfall } from '@/components/charts/Waterfall'
import { PageHeader } from '@/components/layout/PageHeader'
import { NoDataState } from '@/components/NoDataState'
import { AppIcon } from '@/components/ui/AppIcon'
import { Card, CardHeader } from '@/components/ui/Card'
import { Segmented } from '@/components/ui/Segmented'
import { ErrorState, Skeleton } from '@/components/ui/States'
import { ChangeCell, DataTable } from '@/components/ui/Table'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useAnalytics, useMoneyFormatters } from '@/hooks/useAnalytics'
import { api } from '@/lib/api'
import { formatPercent } from '@/lib/format'
import type { BreakdownItem } from '@/lib/types'

const HIST: SeriesDef[] = [
  { key: 'gross', label: 'Gross revenue', slot: 0 },
  { key: 'net', label: 'Net revenue', slot: 1 },
]
const DEDUCTIONS: SeriesDef[] = [
  { key: 'commissions', label: 'Commissions', slot: 1 },
  { key: 'refunds', label: 'Refunds', slot: 2 },
]
const BY_SOURCE: SeriesDef[] = SOURCE_ORDER.map((k) => ({ key: k, label: SOURCE_LABEL[k], slot: SOURCE_SLOT[k] }))

export default function RevenuePage() {
  const { data, error, loading, fetching, reload } = useAnalytics(api.revenue)
  const { money, moneyAxis, currency } = useMoneyFormatters()
  const theme = useChartTheme()
  const [view, setView] = useState<'history' | 'source' | 'deductions'>('history')

  const header = (
    <PageHeader title="Revenue" description="Gross, net, refunds and platform commissions" filters fetching={fetching && !loading} />
  )
  if (error && !data)
    return (
      <>
        {header}
        <Card>
          <ErrorState error={error} onRetry={reload} />
        </Card>
      </>
    )
  if (data && !data.status.has_data)
    return (
      <>
        {header}
        <NoDataState what="revenue" />
      </>
    )

  const chart = {
    history: { series: HIST, kind: 'area' as const, title: 'Historical revenue', desc: 'Gross and net revenue over time' },
    source: { series: BY_SOURCE, kind: 'stacked' as const, title: 'Revenue by source', desc: 'Gross revenue per platform' },
    deductions: { series: DEDUCTIONS, kind: 'stacked' as const, title: 'Deductions', desc: 'Platform commissions and refunds' },
  }[view]

  return (
    <>
      {header}
      <div className="space-y-4">
        <KpiGrid kpis={data?.kpis} currency={currency} period={data?.period} loading={loading} />
        <div className="grid gap-4 xl:grid-cols-3">
          <ChartCard
            className="xl:col-span-2"
            title={chart.title}
            description={chart.desc}
            data={data?.series}
            series={chart.series}
            kind={chart.kind}
            format={money}
            formatAxis={moneyAxis}
            loading={loading}
            height={300}
            actions={
              <Segmented
                label="Revenue view"
                options={[
                  { value: 'history', label: 'History' },
                  { value: 'source', label: 'Sources' },
                  { value: 'deductions', label: 'Deductions' },
                ]}
                value={view}
                onChange={setView}
              />
            }
          />
          <div className="space-y-4">
            <Card>
              <CardHeader title="Gross to net" description="Where the money goes" />
              <div className="p-4">{loading ? <Skeleton className="h-40" /> : <Waterfall items={data!.breakdowns.waterfall} format={money} />}</div>
            </Card>
            <Card>
              <CardHeader title="Revenue by type" />
              <div className="p-4">
                {loading ? <Skeleton className="h-24" /> : <BarList items={data!.breakdowns.types} format={money} color={theme.series[0]} />}
              </div>
            </Card>
          </div>
        </div>

        <BreakdownTable
          title="Revenue by application"
          items={data?.breakdowns.applications}
          loading={loading}
          linkApps
        />
        <BreakdownTable title="Revenue by source" items={data?.breakdowns.sources} loading={loading} />
        {data && <Assumptions items={data.assumptions} />}
      </div>
    </>
  )
}


function BreakdownTable({
  title,
  items,
  loading,
  linkApps,
}: {
  title: string
  items: BreakdownItem[] | undefined
  loading: boolean
  linkApps?: boolean
}) {
  const { money } = useMoneyFormatters()
  const { apps } = useWorkspace()
  const byId = new Map(apps?.map((a) => [String(a.id), a]))
  const n = (r: BreakdownItem, k: string) => Number(r.extra[k] ?? 0)
  return (
    <Card>
      <CardHeader title={title} description="Gross, deductions and net for the selected period" />
      <div className="pt-2">
        {loading || !items ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : !items.length ? (
          <p className="p-8 text-center text-xs text-subtle">No revenue in this period.</p>
        ) : (
          <DataTable
            caption={title}
            rows={items}
            rowKey={(r) => r.key}
            columns={[
              {
                key: 'label',
                header: linkApps ? 'Application' : 'Source',
                cell: (r) => {
                  const app = linkApps ? byId.get(r.key) : undefined
                  return linkApps ? (
                    <span className="flex items-center gap-2.5">
                      {app && <AppIcon icon={app.icon} color={app.color} size="sm" />}
                      <Link className="font-medium hover:underline" to={`/applications/${r.key}`}>
                        {r.label}
                      </Link>
                    </span>
                  ) : (
                    <span className="font-medium">{r.label}</span>
                  )
                },
              },
              { key: 'gross', header: 'Gross', align: 'right', cell: (r) => money(r.value) },
              { key: 'refunds', header: 'Refunds', align: 'right', hideBelow: 'md', cell: (r) => <span className="text-muted">{money(n(r, 'refunds'))}</span> },
              {
                key: 'commissions',
                header: 'Commissions',
                align: 'right',
                hideBelow: 'md',
                cell: (r) => <span className="text-muted">{money(n(r, 'commissions'))}</span>,
              },
              { key: 'net', header: 'Net', align: 'right', cell: (r) => <span className="font-medium">{money(n(r, 'net'))}</span> },
              { key: 'share', header: 'Share', align: 'right', hideBelow: 'sm', cell: (r) => <span className="text-muted">{formatPercent(r.share)}</span> },
              { key: 'growth', header: 'Growth', align: 'right', cell: (r) => <ChangeCell value={r.previous ? (r.value - r.previous) / r.previous : null} /> },
            ]}
          />
        )}
      </div>
    </Card>
  )
}
