import { Link } from 'react-router-dom'
import { Assumptions } from '@/components/Assumptions'
import { BarList } from '@/components/charts/BarList'
import { ChartCard } from '@/components/charts/ChartCard'
import { KpiGrid } from '@/components/charts/KpiCard'
import { useChartTheme } from '@/components/charts/theme'
import { PageHeader } from '@/components/layout/PageHeader'
import { NoDataState } from '@/components/NoDataState'
import { AppIcon } from '@/components/ui/AppIcon'
import { Card, CardHeader } from '@/components/ui/Card'
import { ErrorState, Skeleton } from '@/components/ui/States'
import { ChangeCell, DataTable } from '@/components/ui/Table'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useAnalytics, useMoneyFormatters } from '@/hooks/useAnalytics'
import { api } from '@/lib/api'
import { formatMoney, formatNumber, formatPercent } from '@/lib/format'

export default function AdvertisingPage() {
  const { data, error, loading, fetching, reload } = useAnalytics(api.advertising)
  const { money, moneyAxis, count, countAxis, currency } = useMoneyFormatters()
  const { apps } = useWorkspace()
  const theme = useChartTheme()
  const byId = new Map(apps?.map((a) => [String(a.id), a]))
  const precise = (v: number) => formatMoney(v, currency, { precise: true })

  const header = (
    <PageHeader title="Advertising" description="AdMob impressions, engagement and estimated earnings" filters fetching={fetching && !loading} />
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
        <NoDataState what="advertising data" />
      </>
    )

  return (
    <>
      {header}
      <div className="space-y-4">
        <KpiGrid kpis={data?.kpis} currency={currency} period={data?.period} loading={loading} count={5} />
        <div className="grid gap-4 xl:grid-cols-3">
          <ChartCard
            className="xl:col-span-2"
            title="Estimated earnings"
            data={data?.series}
            series={[{ key: 'earnings', label: 'Estimated earnings', slot: 2 }]}
            kind="bar"
            format={money}
            formatAxis={moneyAxis}
            loading={loading}
          />
          <Card>
            <CardHeader title="Earnings by application" description="Share · change vs. previous period" />
            <div className="p-4">
              {loading ? <Skeleton className="h-32" /> : <BarList items={data!.breakdowns.applications} format={money} color={theme.series[2]} />}
            </div>
          </Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <ChartCard
            title="Impressions"
            data={data?.series}
            series={[{ key: 'impressions', label: 'Impressions', slot: 1 }]}
            kind="area"
            format={count}
            formatAxis={countAxis}
            loading={loading}
            height={200}
            showGranularity={false}
          />
          <ChartCard
            title="eCPM"
            data={data?.series}
            series={[{ key: 'ecpm', label: 'eCPM', slot: 3 }]}
            kind="line"
            format={precise}
            formatAxis={precise}
            loading={loading}
            height={200}
            showGranularity={false}
          />
          <ChartCard
            title="Click-through rate"
            data={data?.series}
            series={[{ key: 'ctr', label: 'CTR', slot: 0 }]}
            kind="line"
            format={(v) => formatPercent(v, 2)}
            formatAxis={(v) => formatPercent(v, 1)}
            loading={loading}
            height={200}
            showGranularity={false}
          />
        </div>
        <Card>
          <CardHeader title="Performance by application" />
          <div className="pt-2">
            {loading || !data ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : !data.breakdowns.applications.length ? (
              <p className="p-8 text-center text-xs text-subtle">No ad-supported apps in this selection.</p>
            ) : (
              <DataTable
                caption="Advertising performance by application"
                rows={data.breakdowns.applications}
                rowKey={(r) => r.key}
                columns={[
                  {
                    key: 'app',
                    header: 'Application',
                    cell: (r) => {
                      const a = byId.get(r.key)
                      return (
                        <span className="flex items-center gap-2.5">
                          {a && <AppIcon icon={a.icon} color={a.color} size="sm" />}
                          <Link to={`/applications/${r.key}`} className="font-medium hover:underline">
                            {r.label}
                          </Link>
                        </span>
                      )
                    },
                  },
                  { key: 'imp', header: 'Impressions', align: 'right', hideBelow: 'sm', cell: (r) => formatNumber(Number(r.extra.impressions ?? 0)) },
                  { key: 'clk', header: 'Clicks', align: 'right', hideBelow: 'md', cell: (r) => formatNumber(Number(r.extra.clicks ?? 0)) },
                  { key: 'ctr', header: 'CTR', align: 'right', hideBelow: 'md', cell: (r) => formatPercent(r.extra.ctr === null ? null : Number(r.extra.ctr), 2) },
                  { key: 'ecpm', header: 'eCPM', align: 'right', cell: (r) => (r.extra.ecpm === null ? '—' : precise(Number(r.extra.ecpm))) },
                  { key: 'earn', header: 'Earnings', align: 'right', cell: (r) => <span className="font-medium">{money(r.value)}</span> },
                  { key: 'ch', header: 'Change', align: 'right', cell: (r) => <ChangeCell value={r.previous ? (r.value - r.previous) / r.previous : null} /> },
                ]}
              />
            )}
          </div>
        </Card>
        {data && <Assumptions items={data.assumptions} />}
      </div>
    </>
  )
}
