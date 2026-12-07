import { clsx } from 'clsx'
import { AlertTriangle, ArrowRight, Info, TrendingDown, TrendingUp } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Insight } from '@/lib/types'

const META = {
  positive: { icon: TrendingUp, cls: 'text-pos bg-pos/10 border-pos/25', label: 'Positive' },
  negative: { icon: TrendingDown, cls: 'text-neg bg-neg/10 border-neg/25', label: 'Needs attention' },
  warning: { icon: AlertTriangle, cls: 'text-warn bg-warn/10 border-warn/25', label: 'Warning' },
  neutral: { icon: Info, cls: 'text-info bg-info/10 border-info/25', label: 'Information' },
} as const

export function InsightCard({ insight, compact = false }: { insight: Insight; compact?: boolean }) {
  const m = META[insight.severity]
  return (
    <article className={clsx('flex gap-3 rounded-lg border border-border bg-surface', compact ? 'p-3' : 'p-4')}>
      <div className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-md border', m.cls)}>
        <m.icon className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only">{m.label}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[13px] font-medium leading-snug text-fg">{insight.title}</h3>
          {insight.metric_value && (
            <span className="shrink-0 text-right">
              <span className="block text-[13px] font-semibold tabular text-fg">{insight.metric_value}</span>
              {!compact && <span className="block text-2xs text-subtle">{insight.metric_label}</span>}
            </span>
          )}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-subtle">{insight.body}</p>
        {insight.link && !compact && (
          <Link to={insight.link} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            View details <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        )}
      </div>
    </article>
  )
}
