import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { BarList } from '@/components/charts/BarList'
import { ChartCard } from '@/components/charts/ChartCard'
import { KpiGrid } from '@/components/charts/KpiCard'
import { SOURCE_LABEL, SOURCE_ORDER, SOURCE_SLOT, useChartTheme } from '@/components/charts/theme'
import type { SeriesDef } from '@/components/charts/TrendChart'
import { Waterfall } from '@/components/charts/Waterfall'
import { InsightCard } from '@/components/InsightCard'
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
import { formatPercent, formatRange } from '@/lib/format'
import type { BreakdownItem } from '@/lib/types'

const TOTAL_SERIES: SeriesDef[] = [
  { key: 'gross', label: 'Gross revenue', slot: 0 },
  { key: 'net', label: 'Net revenue', slot: 1 },
]
const SOURCE_SERIES: SeriesDef[] = SOURCE_ORDER.map((k) => ({ key: k, label: SOURCE_LABEL[k], slot: SOURCE_SLOT[k] }))

export default function DashboardPage() {
  const { data, error, loading, fetching, reload } = useAnalytics(api.dashboard)
  const insights = useAnalytics(api.insights)
  const { money, moneyAxis, currency } = useMoneyFormatters()
  const theme = useChartTheme()
  const [mode, setMode] = useState<'total' | 'source'>('total')

  const header = (
    <PageHeader
      title="Dashboard"
      description={data ? `Performance for ${formatRange(data.period.start, data.period.end)}` : 'Revenue and growth across all your apps'}
      filters
      fetching={fetching && !loading}
    />
  )

  if (error && !data) {
    return (
      <>
        {header}
        <Card>
          <ErrorState error={error} onRetry={reload} />
        </Card>
      </>
    )
  }

  if (data && !data.status.has_data) {
    return (
      <>
        {header}
        <NoDataState />
      </>
    )
  }

  const sources = data?.breakdowns.sources ?? []
  return (
    <>
      {header}
      <div className="space-y-4">
        <KpiGrid kpis={data?.kpis} currency={currency} period={data?.period} loading={loading} />

        <div className="grid gap-4 xl:grid-cols-3">
          <ChartCard
            className="xl:col-span-2"
            title="Revenue"
            description={mode === 'total' ? 'Gross vs. net after refunds and commissions' : 'Gross revenue by source'}
            data={data?.series}
            series={mode === 'total' ? TOTAL_SERIES : SOURCE_SERIES}
            kind={mode === 'total' ? 'area' : 'stacked'}
            format={money}
            formatAxis={moneyAxis}
            loading={loading}
            height={280}
            actions={
              <Segmented
                label="Revenue chart mode"
                options={[
                  { value: 'total', label: 'Total' },
                  { value: 'source', label: 'By source' },
                ]}
                value={mode}
                onChange={setMode}
              />
            }
          />
          <Card>
            <CardHeader title="Revenue sources" description="Share of gross revenue · change vs. previous period" />
            <div className="px-4 pb-4 pt-4">
              {loading ? (
                <SkeletonList />
              ) : (
                <BarList
                  items={sources}
                  format={money}
                  colorFor={(i) => theme.series[SOURCE_SLOT[i.key] ?? 0]}
                />
              )}
            </div>
            <div className="border-t border-border px-4 pb-4 pt-3.5">
              <h3 className="mb-3 text-[13px] font-medium">Gross to net</h3>
              {loading || !data ? <Skeleton className="h-32" /> : <Waterfall items={data.breakdowns.waterfall ?? []} format={money} />}
            </div>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-5">
          <Card className="xl:col-span-2">
            <CardHeader title="Platform comparison" description="Gross revenue, this period vs. previous period" />
            <div className="px-2 pb-4 pt-3">
              {loading ? <Skeleton className="mx-2 h-[240px]" /> : <PlatformComparison items={sources} format={money} axis={moneyAxis} />}
            </div>
          </Card>
          <TopApps items={data?.breakdowns.applications} loading={loading} />
        </div>

        <Card>
          <CardHeader
            title="Insights"
            description="Deterministic observations from the selected period"
            actions={
              <Link to="/insights" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                All insights <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            }
          />
          <div className="grid gap-3 p-4 md:grid-cols-3">
            {insights.loading ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)
            ) : insights.error ? (
              <p className="text-xs text-neg md:col-span-3">{insights.error.message}</p>
            ) : insights.data?.insights.length ? (
              insights.data.insights.slice(0, 3).map((i) => <InsightCard key={i.id} insight={i} compact />)
            ) : (
              <p className="text-xs text-subtle md:col-span-3">No notable changes in this period.</p>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}

function SkeletonList() {
  return (
    <div className="space-y-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <Skeleton className="h-3 w-full" />
          <Skeleton className="mt-2 h-1.5 w-full" />
        </div>
      ))}
    </div>
  )
}

function PlatformComparison({ items, format, axis }: { items: BreakdownItem[]; format: (v: number) => string; axis: (v: number) => string }) {
  const theme = useChartTheme()
  const rows = SOURCE_ORDER.map((k) => items.find((i) => i.key === k))
    .filter((i): i is BreakdownItem => !!i)
    .map((i) => ({ name: i.label, current: i.value, previous: i.previous ?? 0 }))
  if (!rows.length) return <p className="py-10 text-center text-xs text-subtle">No platform revenue in this period.</p>
  return (
    <>
      <ul className="mb-2 flex gap-4 px-2 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ background: theme.series[0] }} aria-hidden /> This period
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ background: theme.axis }} aria-hidden /> Previous period
        </li>
      </ul>
      <div className="h-[240px]" role="img" aria-label="Bar chart comparing gross revenue per platform with the previous period. Values are listed in Revenue sources.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={theme.grid} />
            <XAxis dataKey="name" tick={{ fill: theme.axis, fontSize: 11 }} tickLine={false} axisLine={{ stroke: theme.grid }} />
            <YAxis tickFormatter={axis} tick={{ fill: theme.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={56} />
            <Tooltip
              cursor={{ fill: theme.grid, opacity: 0.6 }}
              isAnimationActive={false}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="rounded-md border border-border-strong bg-surface-2/95 px-3 py-2 text-xs shadow-xl">
                    <div className="mb-1 font-medium">{label}</div>
                    {payload.map((p) => (
                      <div key={String(p.dataKey)} className="flex justify-between gap-6 text-muted">
                        <span>{p.dataKey === 'current' ? 'This period' : 'Previous period'}</span>
                        <span className="tabular font-medium text-fg">{format(Number(p.value))}</span>
                      </div>
                    ))}
                  </div>
                ) : null
              }
            />
            <Bar dataKey="previous" fill={theme.axis} fillOpacity={0.45} radius={[3, 3, 0, 0]} maxBarSize={28} />
            <Bar dataKey="current" fill={theme.series[0]} radius={[3, 3, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

function TopApps({ items, loading }: { items: BreakdownItem[] | undefined; loading: boolean }) {
  const { apps } = useWorkspace()
  const { money } = useMoneyFormatters()
  const navigate = useNavigate()
  const byId = new Map(apps?.map((a) => [String(a.id), a]))
  return (
    <Card className="xl:col-span-3">
      <CardHeader
        title="Top applications"
        description="Ranked by gross revenue in the selected period"
        actions={
          <Link to="/applications" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            Manage <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        }
      />
      <div className="pt-2">
        {loading || !items ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-8" />
            ))}
          </div>
        ) : !items.length ? (
          <p className="p-8 text-center text-xs text-subtle">No application revenue in this period.</p>
        ) : (
          <DataTable
            caption="Top applications by revenue"
            rows={items}
            rowKey={(r) => r.key}
            onRowClick={(r) => navigate(`/applications/${r.key}`)}
            columns={[
              {
                key: 'name',
                header: 'Application',
                cell: (r) => {
                  const app = byId.get(r.key)
                  return (
                    <span className="flex items-center gap-2.5">
                      {app && <AppIcon icon={app.icon} color={app.color} size="sm" />}
                      <Link to={`/applications/${r.key}`} className="font-medium text-fg hover:underline" onClick={(e) => e.stopPropagation()}>
                        {r.label}
                      </Link>
                    </span>
                  )
                },
              },
              { key: 'gross', header: 'Gross', align: 'right', cell: (r) => money(r.value) },
              { key: 'net', header: 'Net', align: 'right', hideBelow: 'sm', cell: (r) => money(Number(r.extra.net ?? 0)) },
              { key: 'share', header: 'Share', align: 'right', hideBelow: 'md', cell: (r) => <span className="text-muted">{formatPercent(r.share)}</span> },
              {
                key: 'subs',
                header: 'Active subs',
                align: 'right',
                hideBelow: 'lg',
                cell: (r) => <span className="text-muted">{Number(r.extra.active_subscriptions ?? 0).toLocaleString('en-US')}</span>,
              },
              {
                key: 'change',
                header: 'Change',
                align: 'right',
                cell: (r) => <ChangeCell value={r.previous ? (r.value - r.previous) / r.previous : null} />,
              },
            ]}
          />
        )}
      </div>
    </Card>
  )
}
