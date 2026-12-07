import { BarChart3, Filter, MoreHorizontal, Pencil, Plus, Search, Smartphone, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApplicationFormModal } from '@/components/ApplicationForm'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageHeader } from '@/components/layout/PageHeader'
import { PlatformTags } from '@/components/PlatformTags'
import { AppIcon } from '@/components/ui/AppIcon'
import { Badge, StatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Input, Select } from '@/components/ui/Field'
import { Popover } from '@/components/ui/Popover'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { DataTable } from '@/components/ui/Table'
import { useFilters } from '@/context/FiltersContext'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { api } from '@/lib/api'
import { PLATFORMS } from '@/lib/catalog'
import { formatMoney, formatNumber } from '@/lib/format'
import type { Application } from '@/lib/types'

export default function ApplicationsPage() {
  const { apps, appsError, invalidate } = useWorkspace()
  const { setAppId } = useFilters()
  const toast = useToast()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [platform, setPlatform] = useState('')
  const [editing, setEditing] = useState<Application | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [deleting, setDeleting] = useState<Application | null>(null)

  const filtered =
    apps?.filter(
      (a) =>
        (!query || a.name.toLowerCase().includes(query.toLowerCase()) || a.category.toLowerCase().includes(query.toLowerCase())) &&
        (!platform || a.platforms.includes(platform as Application['platforms'][number])),
    ) ?? []

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  return (
    <>
      <PageHeader
        title="Applications"
        description="Manage the apps whose revenue and analytics DevPulse tracks"
        actions={
          <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" aria-hidden />} onClick={openCreate}>
            Add application
          </Button>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" aria-hidden />
            <Input
              type="search"
              placeholder="Search by name or category"
              aria-label="Search applications"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-8"
            />
          </div>
          <div className="w-40">
            <Select aria-label="Filter by platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
              <option value="">All platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
          {apps && (
            <span className="ml-auto text-xs text-subtle">
              {filtered.length} of {apps.length}
            </span>
          )}
        </div>

        {appsError && !apps ? (
          <ErrorState error={appsError} onRetry={invalidate} />
        ) : !apps ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : apps.length === 0 ? (
          <EmptyState
            icon={<Smartphone className="h-4 w-4" />}
            title="No applications yet"
            description="Add your first app to start organising revenue and analytics by product."
            action={
              <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" aria-hidden />} onClick={openCreate}>
                Add application
              </Button>
            }
            className="py-16"
          />
        ) : filtered.length === 0 ? (
          <EmptyState title="No matching applications" description="Try a different search term or platform." />
        ) : (
          <DataTable
            caption="Applications"
            rows={filtered}
            rowKey={(a) => a.id}
            onRowClick={(a) => navigate(`/applications/${a.id}`)}
            columns={[
              {
                key: 'name',
                header: 'Application',
                cell: (a) => (
                  <span className="flex items-center gap-3">
                    <AppIcon icon={a.icon} color={a.color} />
                    <span className="min-w-0">
                      <Link
                        to={`/applications/${a.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="block truncate font-medium text-fg hover:underline"
                      >
                        {a.name}
                      </Link>
                      <span className="block truncate text-xs text-subtle">{a.bundle_id ?? a.category}</span>
                    </span>
                  </span>
                ),
              },
              { key: 'platform', header: 'Platforms', hideBelow: 'md', cell: (a) => <PlatformTags platforms={a.platforms} /> },
              { key: 'category', header: 'Category', hideBelow: 'lg', cell: (a) => <span className="text-muted">{a.category}</span> },
              {
                key: 'status',
                header: 'Connection',
                hideBelow: 'sm',
                cell: (a) => (
                  <span className="flex items-center gap-1.5">
                    <StatusBadge status={a.connection_status} />
                    {!a.is_demo && <Badge>User added</Badge>}
                  </span>
                ),
              },
              {
                key: 'revenue',
                header: 'Revenue (30d)',
                align: 'right',
                cell: (a) => (a.connection_status === 'not_connected' ? <span className="text-subtle">—</span> : formatMoney(a.revenue_30d_minor, a.currency)),
              },
              {
                key: 'subs',
                header: 'Active subs',
                align: 'right',
                hideBelow: 'sm',
                cell: (a) => (a.connection_status === 'not_connected' ? <span className="text-subtle">—</span> : formatNumber(a.active_subscriptions)),
              },
              {
                key: 'actions',
                header: <span className="sr-only">Actions</span>,
                align: 'right',
                className: 'w-10',
                cell: (a) => (
                  <div onClick={(e) => e.stopPropagation()}>
                    <Popover
                      className="w-44 p-1"
                      trigger={({ toggle, open }) => (
                        <button
                          type="button"
                          onClick={toggle}
                          aria-expanded={open}
                          aria-label={`Actions for ${a.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-subtle hover:bg-surface-3 hover:text-fg"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      )}
                    >
                      {(close) => (
                        <div role="menu" className="text-[13px]">
                          <MenuItem
                            icon={<BarChart3 className="h-3.5 w-3.5" />}
                            onClick={() => {
                              close()
                              navigate(`/applications/${a.id}`)
                            }}
                          >
                            View analytics
                          </MenuItem>
                          <MenuItem
                            icon={<Filter className="h-3.5 w-3.5" />}
                            onClick={() => {
                              close()
                              setAppId(a.id)
                              navigate('/')
                            }}
                          >
                            Filter dashboard
                          </MenuItem>
                          <MenuItem
                            icon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => {
                              close()
                              setEditing(a)
                              setFormOpen(true)
                            }}
                          >
                            Edit details
                          </MenuItem>
                          <MenuItem
                            danger
                            icon={<Trash2 className="h-3.5 w-3.5" />}
                            onClick={() => {
                              close()
                              setDeleting(a)
                            }}
                          >
                            Delete
                          </MenuItem>
                        </div>
                      )}
                    </Popover>
                  </div>
                ),
              },
            ]}
          />
        )}
      </Card>

      <ApplicationFormModal
        open={formOpen}
        app={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(a) => {
          setFormOpen(false)
          invalidate()
          toast(editing ? `Saved ${a.name}` : `Added ${a.name}`)
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'application'}?`}
        description={
          <>
            This removes the application and all of its stored revenue, subscription, advertising and analytics records from this
            workspace.
            {deleting?.is_demo && ' Demo apps can be restored from Settings → Account → Reset demo workspace.'}
          </>
        }
        confirmLabel="Delete application"
        onConfirm={async () => {
          if (!deleting) return
          await api.deleteApplication(deleting.id)
          invalidate()
          toast(`Deleted ${deleting.name}`)
        }}
      />
    </>
  )
}

function MenuItem({ icon, children, onClick, danger }: { icon: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-surface-2 ${danger ? 'text-neg' : 'text-muted hover:text-fg'}`}
    >
      <span aria-hidden>{icon}</span>
      {children}
    </button>
  )
}
