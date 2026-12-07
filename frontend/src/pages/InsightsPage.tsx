import { Cpu, Lightbulb } from 'lucide-react'
import { useState } from 'react'
import { InsightCard } from '@/components/InsightCard'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/Badge'
import { Card, CardHeader } from '@/components/ui/Card'
import { Segmented } from '@/components/ui/Segmented'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { useAnalytics } from '@/hooks/useAnalytics'
import { api } from '@/lib/api'
import { formatRange } from '@/lib/format'
import type { Insight } from '@/lib/types'

type Filter = 'all' | Insight['category']

export default function InsightsPage() {
  const { data, error, loading, fetching, reload } = useAnalytics(api.insights)
  const [filter, setFilter] = useState<Filter>('all')
  const items = data?.insights.filter((i) => filter === 'all' || i.category === filter) ?? []

  return (
    <>
      <PageHeader
        title="Insights"
        description="Automatic observations comparing the selected period with the previous one"
        filters
        fetching={fetching && !loading}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label="Insight category"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'revenue', label: 'Revenue' },
                { value: 'subscriptions', label: 'Subscriptions' },
                { value: 'advertising', label: 'Advertising' },
                { value: 'applications', label: 'Apps' },
              ]}
            />
            {data && (
              <span className="text-xs text-subtle">
                {formatRange(data.period.start, data.period.end)} vs. {formatRange(data.period.previous_start, data.period.previous_end)}
              </span>
            )}
          </div>
          {loading ? (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)
          ) : error && !data ? (
            <Card>
              <ErrorState error={error} onRetry={reload} />
            </Card>
          ) : items.length ? (
            items.map((i) => <InsightCard key={i.id} insight={i} />)
          ) : (
            <Card>
              <EmptyState
                icon={<Lightbulb className="h-4 w-4" />}
                title={data?.insights.length ? 'No insights in this category' : 'No insights for this period'}
                description={
                  data?.insights.length
                    ? 'Try another category.'
                    : 'Insights appear when there is enough data to compare with the previous period, and something changed meaningfully.'
                }
              />
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title={<span className="inline-flex items-center gap-2"><Cpu className="h-3.5 w-3.5 text-subtle" aria-hidden />Insight engine</span>} />
            <div className="space-y-3 p-4 text-xs leading-relaxed text-muted">
              <div className="flex items-center justify-between">
                <span>Generator</span>
                <Badge tone="info">{data?.generator ?? 'rules-v1'}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span>AI provider</span>
                <Badge>Not configured</Badge>
              </div>
              <p>
                {data?.generator_description ??
                  'Deterministic rules comparing the selected period with the previous period of equal length.'}
              </p>
              <p>
                Insights are generated from aggregated metrics only. The backend exposes an <code className="rounded bg-surface-3 px-1 py-px text-2xs">InsightProvider</code> interface so an AI
                model can be added later without changing this page; the rules engine stays as a fallback.
              </p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Rules evaluated" />
            <ul className="list-disc space-y-1 px-4 pb-4 pl-8 pt-3 text-xs text-muted marker:text-subtle">
              <li>Gross revenue change ≥ 2%</li>
              <li>One app ≥ 40% of revenue</li>
              <li>Cancellations change ≥ 10%</li>
              <li>Ad earnings change ≥ 5% (with eCPM / impressions driver)</li>
              <li>Refunds ≥ 3% of store sales</li>
              <li>MRR change ≥ 1%</li>
              <li>Fastest-growing app (≥ 5%)</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  )
}
