import { clsx } from 'clsx'
import type { ReactNode } from 'react'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/States'

export function StatTile({
  label,
  value,
  hint,
  tone,
  loading,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'pos' | 'neg' | 'warn' | 'accent'
  loading?: boolean
}) {
  return (
    <Card className="p-4">
      <div className="text-xs text-subtle">{label}</div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-20" />
      ) : (
        <div
          className={clsx(
            'mt-1 text-2xl font-semibold tabular tracking-tight',
            tone === 'pos' && 'text-pos',
            tone === 'neg' && 'text-neg',
            tone === 'warn' && 'text-warn',
            tone === 'accent' && 'text-accent',
          )}
        >
          {value}
        </div>
      )}
      {hint && <div className="mt-1 text-2xs text-subtle">{hint}</div>}
    </Card>
  )
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{children}</div>
}
