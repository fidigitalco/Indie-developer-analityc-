import { LayoutGrid } from 'lucide-react'
import { useEffect } from 'react'
import { useFilters } from '@/context/FiltersContext'
import { useWorkspace } from '@/context/WorkspaceContext'

export function AppFilter() {
  const { apps } = useWorkspace()
  const { appId, setAppId } = useFilters()

  // Drop a persisted filter that points at a deleted application.
  useEffect(() => {
    if (apps && appId !== null && !apps.some((a) => a.id === appId)) setAppId(null)
  }, [apps, appId, setAppId])

  return (
    <div className="relative">
      <LayoutGrid className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" aria-hidden />
      <select
        aria-label="Filter by application"
        value={appId ?? ''}
        onChange={(e) => setAppId(e.target.value ? Number(e.target.value) : null)}
        className="h-8 max-w-[11rem] appearance-none truncate rounded-md border border-border-strong bg-surface-2 pl-8 pr-7 text-[13px] font-medium text-fg hover:bg-surface-3 focus:outline-none focus:ring-2 focus:ring-accent/30"
      >
        <option value="">All applications</option>
        {apps?.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-subtle" viewBox="0 0 12 12" aria-hidden>
        <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  )
}
