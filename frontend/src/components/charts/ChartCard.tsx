import { BarChart3, Table2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Card, CardHeader } from '@/components/ui/Card'
import { Segmented } from '@/components/ui/Segmented'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { useFilters } from '@/context/FiltersContext'
import { formatBucket } from '@/lib/format'
import type { Granularity, SeriesPoint } from '@/lib/types'
import { Legend, TrendChart, type ChartKind, type SeriesDef } from './TrendChart'

const GRANULARITY: { value: Granularity; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
]

interface Props {
  title: string
  description?: ReactNode
  data: SeriesPoint[] | undefined
  series: SeriesDef[]
  kind: ChartKind
  format: (v: number) => string
  formatAxis: (v: number) => string
  loading?: boolean
  empty?: boolean
  emptyMessage?: string
  height?: number
  showGranularity?: boolean
  className?: string
  actions?: ReactNode
}

export function ChartCard({
  title,
  description,
  data,
  series,
  kind,
  format,
  formatAxis,
  loading,
  empty,
  emptyMessage = 'No data for the selected period.',
  height = 260,
  showGranularity = true,
  className,
  actions,
}: Props) {
  const { granularity, setGranularity } = useFilters()
  const [view, setView] = useState<'chart' | 'table'>('chart')

  return (
    <Card className={className}>
      <CardHeader
        title={title}
        description={description}
        actions={
          <>
            {actions}
            {showGranularity && <Segmented label="Chart interval" options={GRANULARITY} value={granularity} onChange={setGranularity} />}
            <Segmented
              label="Display as"
              options={[
                { value: 'chart', label: 'Chart' },
                { value: 'table', label: 'Table' },
              ]}
              value={view}
              onChange={setView}
            />
          </>
        }
      />
      <div className="px-4 pb-4 pt-3">
        {loading ? (
          <div style={{ height }}>
            <Skeleton className="h-full w-full" />
          </div>
        ) : empty || !data?.length ? (
          <EmptyState icon={<BarChart3 className="h-4 w-4" />} title="Nothing to chart" description={emptyMessage} className="py-12" />
        ) : view === 'chart' ? (
          <>
            {series.length > 1 && (
              <div className="mb-3">
                <Legend series={series} />
              </div>
            )}
            <TrendChart
              data={data}
              series={series}
              kind={kind}
              granularity={granularity}
              format={format}
              formatAxis={formatAxis}
              height={height}
              ariaLabel={`${title} chart. Switch to table view for exact values.`}
            />
          </>
        ) : (
          <SeriesTable data={data} series={series} granularity={granularity} format={format} height={height} />
        )}
      </div>
    </Card>
  )
}

function SeriesTable({
  data,
  series,
  granularity,
  format,
  height,
}: {
  data: SeriesPoint[]
  series: SeriesDef[]
  granularity: Granularity
  format: (v: number) => string
  height: number
}) {
  return (
    <div className="scrollbar-thin overflow-auto rounded-md border border-border" style={{ maxHeight: height + 28 }}>
      <table className="w-full text-xs">
        <caption className="sr-only">Data table</caption>
        <thead className="sticky top-0 bg-surface-2 text-subtle">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Table2 className="h-3 w-3" aria-hidden /> Period
              </span>
            </th>
            {series.map((s) => (
              <th key={s.key} scope="col" className="px-3 py-2 text-right font-medium">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {[...data].reverse().map((p) => (
            <tr key={p.bucket} className="hover:bg-surface-2/60">
              <th scope="row" className="px-3 py-1.5 text-left font-normal text-muted">
                {formatBucket(p.bucket, granularity, true)}
              </th>
              {series.map((s) => (
                <td key={s.key} className="tabular px-3 py-1.5 text-right text-fg">
                  {format(p.values[s.key] ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
