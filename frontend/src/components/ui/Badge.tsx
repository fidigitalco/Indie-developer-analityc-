import { clsx } from 'clsx'
import type { ReactNode } from 'react'
import { useT } from '@/i18n/I18nProvider'
import type { MessageKey } from '@/i18n/locales/en'
import type { ConnectionStatus } from '@/lib/types'

type Tone = 'neutral' | 'accent' | 'pos' | 'neg' | 'warn' | 'info'

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-3 text-muted border-border-strong',
  accent: 'bg-accent/10 text-accent border-accent/25',
  pos: 'bg-pos/10 text-pos border-pos/25',
  neg: 'bg-neg/10 text-neg border-neg/25',
  warn: 'bg-warn/10 text-warn border-warn/25',
  info: 'bg-info/10 text-info border-info/25',
}

export function Badge({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded border px-1.5 text-2xs font-medium',
        tones[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  )
}

const STATUS: Record<ConnectionStatus, { tone: Tone; label: MessageKey }> = {
  demo: { tone: 'warn', label: 'status.demo' },
  connected: { tone: 'pos', label: 'status.connected' },
  not_connected: { tone: 'neutral', label: 'status.not_connected' },
  error: { tone: 'neg', label: 'status.error' },
}

export function StatusBadge({ status }: { status: ConnectionStatus }) {
  const s = STATUS[status]
  const { t } = useT()
  return (
    <Badge tone={s.tone} dot>
      {t(s.label)}
    </Badge>
  )
}
