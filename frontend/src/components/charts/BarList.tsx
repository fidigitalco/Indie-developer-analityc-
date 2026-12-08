import { clsx } from 'clsx'
import type { ReactNode } from 'react'
import { useT } from '@/i18n/I18nProvider'
import { formatChange, formatPercent } from '@/lib/format'
import type { BreakdownItem } from '@/lib/types'

/**
 * Ranked horizontal bars rendered in HTML: every row is labelled with its name, value and
 * share, so identity never depends on color alone.
 */
export function BarList({
  items,
  format,
  color,
  colorFor,
  renderLabel,
  showChange = true,
  emptyMessage,
  labelPrefix,
}: {
  items: BreakdownItem[]
  format: (v: number) => string
  color?: string
  colorFor?: (item: BreakdownItem) => string
  renderLabel?: (item: BreakdownItem) => ReactNode
  showChange?: boolean
  emptyMessage?: string
  /** Translate labels as `${labelPrefix}.${item.key}` (falls back to the API label). */
  labelPrefix?: string
}) {
  const { t, tx } = useT()
  if (!items.length) return <p className="py-6 text-center text-xs text-subtle">{emptyMessage ?? t('common.noData')}</p>
  const max = Math.max(...items.map((i) => i.value), 1)
  return (
    <ul className="space-y-2.5">
      {items.map((item) => {
        const change = item.previous ? (item.value - item.previous) / item.previous : null
        return (
          <li key={item.key}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-fg">{renderLabel ? renderLabel(item) : labelPrefix ? tx(`${labelPrefix}.${item.key}`, item.label) : item.label}</span>
              <span className="flex shrink-0 items-baseline gap-2 tabular">
                <span className="font-medium text-fg">{format(item.value)}</span>
                {item.share !== null && <span className="w-11 text-end text-subtle">{formatPercent(item.share)}</span>}
                {showChange && (
                  <span
                    className={clsx(
                      'w-14 text-end',
                      change === null ? 'text-subtle' : change >= 0 ? 'text-pos' : 'text-neg',
                    )}
                  >
                    {formatChange(change)}
                  </span>
                )}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(1.5, (item.value / max) * 100)}%`, backgroundColor: colorFor?.(item) ?? color }}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
