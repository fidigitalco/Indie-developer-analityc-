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
import { formatNumber, formatPercent } from '@/lib/format'

export default function SubscriptionsPage() {
  const { data, error, loading, fetching, reload } = useAnalytics(api.subscriptions)
  const { money, moneyAxis, count, countAxis, currency } = useMoneyFormatters()
  const { apps } = useWorkspace()
  const theme = useChartTheme()
  const byId = new Map(apps?.map((a) => [String(a.id), a]))

  const header = (
    <PageHeader title="Subscriptions" description="Recurring revenue, growth and churn" filters fetching={fetching && !loading} />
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
        <NoDataState what="subscription data" />
      </>
    )

  return (
    <>
      {header}
      <div className="space-y-4">
        <KpiGrid kpis={data?.kpis} currency={currency} period={data?.period} loading={loading} count={7} />
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard
            title="Active subscriptions"
            description="End-of-interval active subscriptions"
            data={data?.series}
            series={[{ key: 'active', label: 'Active subscriptions', slot: 0 }]}
            kind="area"
            format={count}
            formatAxis={countAxis}
            loading={loading}
          />
          <ChartCard
            title="Monthly recurring revenue"
                showGranularity={false}
            description="End-of-interval MRR"
            data={data?.series}
            series={[{ key: 'mrr', label: 'MRR', slot: 1 }]}
            kind="area"
            format={money}
            formatAxis={moneyAxis}
            loading={loading}
          />
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          <ChartCard
            className="xl:col-span-2"
            title="New subscriptions vs. cancellations"
                showGranularity={false}
            data={data?.series}
            series={[
              { key: 'new', label: 'New subscriptions', slot: 0 },
              { key: 'cancellations', label: 'Cancellations', slot: 2 },
            ]}
            kind="bar"
            format={count}
            formatAxis={countAxis}
            loading={loading}
          />
          <Card>
            <CardHeader title="Active by store" description="Share of active subscriptions" />
            <div className="p-4">
              {loading ? <Skeleton className="h-28" /> : <BarList items={data!.breakdowns.stores} format={count} color={theme.series[1]} />}
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Subscriptions by application" description="End-of-period values; flows are totals for the period" />
          <div className="pt-2">
            {loading || !data ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : !data.breakdowns.applications.length ? (
              <p className="p-8 text-center text-xs text-subtle">No subscription apps in this selection.</p>
            ) : (
              <DataTable
                caption="Subscriptions by application"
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
                  { key: 'active', header: 'Active', align: 'right', cell: (r) => formatNumber(r.value) },
                  { key: 'mrr', header: 'MRR', align: 'right', cell: (r) => money(Number(r.extra.mrr ?? 0)) },
                  { key: 'new', header: 'New', align: 'right', hideBelow: 'sm', cell: (r) => <span className="text-muted">{formatNumber(Number(r.extra.new ?? 0))}</span> },
                  {
                    key: 'cancel',
                    header: 'Cancellations',
                    align: 'right',
                    hideBelow: 'sm',
                    cell: (r) => <span className="text-muted">{formatNumber(Number(r.extra.cancellations ?? 0))}</span>,
                  },
                  {
                    key: 'churn',
                    header: 'Churn (30d)',
                    align: 'right',
                    hideBelow: 'md',
                    cell: (r) => formatPercent(r.extra.churn_rate === null ? null : Number(r.extra.churn_rate)),
                  },
                  { key: 'change', header: 'Active Δ', align: 'right', cell: (r) => <ChangeCell value={r.previous ? (r.value - r.previous) / r.previous : null} /> },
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
