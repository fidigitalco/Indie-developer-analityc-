import { clsx } from 'clsx'
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/i18n/I18nProvider'
import { ApiError } from '@/lib/api'
import { Button } from './Button'

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('animate-pulse rounded bg-surface-3/70', className)} aria-hidden />
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-border-strong bg-surface-2 text-subtle">
        {icon ?? <Inbox className="h-4 w-4" aria-hidden />}
      </div>
      <h3 className="text-[13px] font-medium text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-subtle">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry, className }: { error: Error; onRetry?: () => void; className?: string }) {
  const { t } = useT()
  const message = error instanceof ApiError && error.status === 0 ? t('common.unreachable') : error.message
  return (
    <div role="alert" className={clsx('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-neg/30 bg-neg/10 text-neg">
        <AlertTriangle className="h-4 w-4" aria-hidden />
      </div>
      <h3 className="text-[13px] font-medium text-fg">{t('common.error')}</h3>
      <p className="mt-1 max-w-sm text-xs text-subtle">{message}</p>
      {onRetry && (
        <Button className="mt-4" size="sm" onClick={onRetry} icon={<RotateCw className="h-3.5 w-3.5" aria-hidden />}>
          {t('common.tryAgain')}
        </Button>
      )}
    </div>
  )
}

/** Thin indeterminate bar shown while data refreshes in the background. */
export function RefreshBar({ active }: { active: boolean }) {
  return (
    <div className={clsx('pointer-events-none h-px overflow-hidden', active ? 'opacity-100' : 'opacity-0')} aria-hidden>
      <div className="h-px w-1/3 animate-progress bg-accent" />
    </div>
  )
}
