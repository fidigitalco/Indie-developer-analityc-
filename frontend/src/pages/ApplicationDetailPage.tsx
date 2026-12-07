import { ArrowLeft, Pencil, Plug, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApplicationFormModal } from '@/components/ApplicationForm'
import { BarList } from '@/components/charts/BarList'
import { ChartCard } from '@/components/charts/ChartCard'
import { KpiGrid } from '@/components/charts/KpiCard'
import { SOURCE_SLOT, useChartTheme } from '@/components/charts/theme'
import { Waterfall } from '@/components/charts/Waterfall'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageHeader } from '@/components/layout/PageHeader'
import { PlatformTags } from '@/components/PlatformTags'
import { AppIcon } from '@/components/ui/AppIcon'
import { StatusBadge } from '@/components/ui/Badge'
import { Button, IconButton } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { useFilters } from '@/context/FiltersContext'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useApi } from '@/hooks/useApi'
import { useMoneyFormatters } from '@/hooks/useAnalytics'
import { api, ApiError } from '@/lib/api'
import { formatDate } from '@/lib/format'
import NotFoundPage from './NotFoundPage'

export default function ApplicationDetailPage() {
  const id = Number(useParams().id)
  const { query } = useFilters()
  const { dataVersion, invalidate } = useWorkspace()
  const toast = useToast()
  const navigate = useNavigate()
  const theme = useChartTheme()
  const { money, moneyAxis, count, countAxis, currency } = useMoneyFormatters()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const app = useApi(() => api.application(id), [id, dataVersion])
  const stats = useApi(
    () => api.applicationAnalytics(id, query),
    [id, query.preset, query.start, query.end, query.granularity, dataVersion],
  )

  if (!Number.isFinite(id) || (app.error instanceof ApiError && app.error.status === 404)) return <NotFoundPage what="application" />

  const a = app.data
  const back = (
    <IconButton label="Back to applications" onClick={() => navigate('/applications')} className="border border-border-strong">
      <ArrowLeft className="h-4 w-4" />
    </IconButton>
  )

  if (app.error && !a)
    return (
      <>
        <PageHeader title="Application" leading={back} />
        <Card>
          <ErrorState error={app.error} onRetry={app.reload} />
        </Card>
      </>
    )

  const s = stats.data
  return (
    <>
      <PageHeader
        leading={
          <>
            {back}
            {a ? <AppIcon icon={a.icon} color={a.color} size="lg" /> : <Skeleton className="h-11 w-11" />}
          </>
        }
        title={a?.name ?? <Skeleton className="h-5 w-32" />}
        description={a ? `${a.category} · ${a.platforms.length} platform${a.platforms.length > 1 ? 's' : ''}` : undefined}
        filters
        appFilter={false}
        fetching={stats.fetching && !stats.loading}
        actions={
          a && (
            <>
              <Button icon={<Pencil className="h-3.5 w-3.5" aria-hidden />} onClick={() => setEditOpen(true)}>
                Edit
              </Button>
              <Button variant="danger" icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />} onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            </>
          )
        }
      />

      <div className="space-y-4">
        {stats.error && !s ? (
          <Card>
            <ErrorState error={stats.error} onRetry={stats.reload} />
          </Card>
        ) : s && !s.status.has_data ? (
          <Card>
            <EmptyState
              icon={<Plug className="h-4 w-4" />}
              title="No data for this application yet"
              description={
                a?.is_demo
                  ? 'The integrations that report this demo app are disconnected, or nothing was reported in this period.'
                  : 'Apps you add are tracked once a live integration (App Store Connect, Google Play, Stripe…) reports for them. Live integrations are not available in this version.'
              }
              action={
                <Link to="/integrations" className="inline-flex h-8 items-center rounded-md border border-border-strong bg-surface-2 px-3 text-[13px] hover:bg-surface-3">
                  View integrations
                </Link>
              }
              className="py-14"
            />
          </Card>
        ) : (
          <>
            <KpiGrid kpis={s?.kpis} currency={currency} period={s?.period} loading={stats.loading} />
            <div className="grid gap-4 xl:grid-cols-3">
              <ChartCard
                className="xl:col-span-2"
                title="Revenue"
                description="Gross and net revenue"
                data={s?.series}
                series={[
                  { key: 'gross', label: 'Gross revenue', slot: 0 },
                  { key: 'net', label: 'Net revenue', slot: 1 },
                ]}
                kind="area"
                format={money}
                formatAxis={moneyAxis}
                loading={stats.loading}
              />
              <Card>
                <CardHeader title="Revenue sources" />
                <div className="p-4">
                  {stats.loading || !s ? (
                    <Skeleton className="h-28" />
                  ) : (
                    <BarList items={s.breakdowns.sources} format={money} colorFor={(i) => theme.series[SOURCE_SLOT[i.key] ?? 0]} />
                  )}
                </div>
                <div className="border-t border-border px-4 pb-4 pt-3.5">
                  <h3 className="mb-3 text-[13px] font-medium">Gross to net</h3>
                  {stats.loading || !s ? <Skeleton className="h-32" /> : <Waterfall items={s.breakdowns.waterfall ?? []} format={money} />}
                </div>
              </Card>
            </div>
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartCard
                title="Downloads"
                showGranularity={false}
                data={s?.series}
                series={[{ key: 'downloads', label: 'Downloads', slot: 1 }]}
                kind="bar"
                format={count}
                formatAxis={countAxis}
                loading={stats.loading}
                height={220}
              />
              <ChartCard
                title="Daily active users"
                showGranularity={false}
                description="Average per day within each interval"
                data={s?.series}
                series={[{ key: 'active_users', label: 'Daily active users', slot: 3 }]}
                kind="line"
                format={count}
                formatAxis={countAxis}
                loading={stats.loading}
                height={220}
              />
            </div>
          </>
        )}

        <Card>
          <CardHeader title="Details" />
          {a ? (
            <dl className="grid gap-x-6 gap-y-4 p-4 text-[13px] sm:grid-cols-2 lg:grid-cols-4">
              <Detail label="Connection">
                <StatusBadge status={a.connection_status} />
              </Detail>
              <Detail label="Platforms">
                <PlatformTags platforms={a.platforms} />
              </Detail>
              <Detail label="Bundle / package ID">
                <span className="font-mono text-xs">{a.bundle_id ?? '—'}</span>
              </Detail>
              <Detail label="Added">{formatDate(a.created_at.slice(0, 10), true)}</Detail>
            </dl>
          ) : (
            <Skeleton className="m-4 h-12" />
          )}
        </Card>
      </div>

      <ApplicationFormModal
        open={editOpen}
        app={a}
        onClose={() => setEditOpen(false)}
        onSaved={(saved) => {
          setEditOpen(false)
          invalidate()
          toast(`Saved ${saved.name}`)
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${a?.name ?? 'application'}?`}
        description="This removes the application and all of its stored records from this workspace."
        confirmLabel="Delete application"
        onConfirm={async () => {
          await api.deleteApplication(id)
          toast(`Deleted ${a?.name ?? 'application'}`)
          navigate('/applications', { replace: true })
          // Refresh shared data after this page unmounts so it doesn't refetch the deleted app.
          setTimeout(invalidate, 0)
        }}
      />
    </>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="mb-1 text-xs text-subtle">{label}</dt>
      <dd className="text-fg">{children}</dd>
    </div>
  )
}
