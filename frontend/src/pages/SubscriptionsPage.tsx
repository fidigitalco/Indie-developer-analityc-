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
import { useT } from '@/i18n/I18nProvider'
import { api } from '@/lib/api'
import { formatNumber, formatPercent } from '@/lib/format'

export default function SubscriptionsPage() {
  const { data, error, loading, fetching, reload } = useAnalytics(api.subscriptions)
  const { money, moneyAxis, count, countAxis, currency } = useMoneyFormatters()
  const { apps } = useWorkspace()
  const theme = useChartTheme()
  const { t } = useT()
  const byId = new Map(apps?.map((a) => [String(a.id), a]))

  const header = (
    <PageHeader title={t('subs.title')} description={t('subs.desc')} filters fetching={fetching && !loading} />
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
        <NoDataState what="subscriptions" />
      </>
    )

  return (
    <>
      {header}
      <div className="space-y-4">
        <KpiGrid kpis={data?.kpis} currency={currency} period={data?.period} loading={loading} count={7} />
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard
            title={t('subs.active')}
            description={t('subs.activeDesc')}
            data={data?.series}
            series={[{ key: 'active', label: t('series.active'), slot: 0 }]}
            kind="area"
            format={count}
            formatAxis={countAxis}
            loading={loading}
          />
          <ChartCard
            title={t('subs.mrr')}
            showGranularity={false}
            description={t('subs.mrrDesc')}
            data={data?.series}
            series={[{ key: 'mrr', label: t('series.mrr'), slot: 1 }]}
            kind="area"
            format={money}
            formatAxis={moneyAxis}
            loading={loading}
          />
        </div>
        <div className="grid gap-4 xl:grid-cols-3">
          <ChartCard
            className="xl:col-span-2"
            title={t('subs.newVsCancel')}
            showGranularity={false}
            data={data?.series}
            series={[
              { key: 'new', label: t('series.new'), slot: 0 },
              { key: 'cancellations', label: t('series.cancellations'), slot: 2 },
            ]}
            kind="bar"
            format={count}
            formatAxis={countAxis}
            loading={loading}
          />
          <Card>
            <CardHeader title={t('subs.byStore')} description={t('subs.byStoreDesc')} />
            <div className="p-4">
              {loading ? <Skeleton className="h-28" /> : <BarList items={data!.breakdowns.stores} format={count} color={theme.series[1]} labelPrefix="store" />}
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title={t('subs.byApp')} description={t('subs.byAppDesc')} />
          <div className="pt-2">
            {loading || !data ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-8" />
                ))}
              </div>
            ) : !data.breakdowns.applications.length ? (
              <p className="p-8 text-center text-xs text-subtle">{t('subs.noApps')}</p>
            ) : (
              <DataTable
                caption={t('subs.byApp')}
                rows={data.breakdowns.applications}
                rowKey={(r) => r.key}
                columns={[
                  {
                    key: 'app',
                    header: t('col.application'),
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
                  { key: 'active', header: t('col.active'), align: 'right', cell: (r) => formatNumber(r.value) },
                  { key: 'mrr', header: t('col.mrr'), align: 'right', cell: (r) => money(Number(r.extra.mrr ?? 0)) },
                  { key: 'new', header: t('col.new'), align: 'right', hideBelow: 'sm', cell: (r) => <span className="text-muted">{formatNumber(Number(r.extra.new ?? 0))}</span> },
                  {
                    key: 'cancel',
                    header: t('col.cancellations'),
                    align: 'right',
                    hideBelow: 'sm',
                    cell: (r) => <span className="text-muted">{formatNumber(Number(r.extra.cancellations ?? 0))}</span>,
                  },
                  {
                    key: 'churn',
                    header: t('col.churn'),
                    align: 'right',
                    hideBelow: 'md',
                    cell: (r) => formatPercent(r.extra.churn_rate === null ? null : Number(r.extra.churn_rate)),
                  },
                  { key: 'change', header: t('col.activeDelta'), align: 'right', cell: (r) => <ChangeCell value={r.previous ? (r.value - r.previous) / r.previous : null} /> },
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
