import { clsx } from 'clsx'
import { Bell, CheckCheck, Lightbulb, RefreshCw, Info } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Popover } from '@/components/ui/Popover'
import { Skeleton } from '@/components/ui/States'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useApi } from '@/hooks/useApi'
import { useT } from '@/i18n/I18nProvider'
import { useNotificationText } from '@/i18n/labels'
import { api } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import type { AppNotification } from '@/lib/types'

const ICONS = { sync: RefreshCw, insight: Lightbulb, system: Info } as const

export function Notifications() {
  const { dataVersion } = useWorkspace()
  const { data, error, loading, reload } = useApi(api.notifications, [dataVersion])
  const navigate = useNavigate()
  const toast = useToast()
  const unread = data?.filter((n) => !n.read_at).length ?? 0
  const { t } = useT()
  const textOf = useNotificationText()

  const open = async (n: AppNotification, close: () => void) => {
    close()
    if (!n.read_at) {
      try {
        await api.markRead(n.id)
        reload()
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    }
    if (n.link) navigate(n.link)
  }

  return (
    <Popover
      className="w-[min(360px,calc(100vw-1.5rem))]"
      trigger={({ open: isOpen, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-label={unread ? t('notif.unread', { count: unread }) : t('notif.title')}
          className="relative inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg"
        >
          <Bell className="h-4 w-4" aria-hidden />
          {unread > 0 && <span className="absolute end-1.5 top-1.5 h-2 w-2 rounded-full border-2 border-bg bg-accent" aria-hidden />}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
            <span className="text-[13px] font-medium">{t('notif.title')}</span>
            <button
              type="button"
              disabled={!unread}
              onClick={async () => {
                try {
                  await api.markAllRead()
                  reload()
                } catch (e) {
                  toast((e as Error).message, 'error')
                }
              }}
              className="inline-flex items-center gap-1 text-xs text-muted hover:text-fg disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden /> {t('notif.markAll')}
            </button>
          </div>
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            {loading ? (
              <div className="space-y-3 p-3">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : error ? (
              <p className="p-4 text-xs text-neg">{error.message}</p>
            ) : !data?.length ? (
              <p className="p-6 text-center text-xs text-subtle">{t('notif.empty')}</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.map((n) => {
                  const Icon = ICONS[n.kind as keyof typeof ICONS] ?? Info
                  const text = textOf(n)
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => open(n, close)}
                        className="flex w-full gap-3 px-3 py-2.5 text-start hover:bg-surface-2"
                      >
                        <Icon className={clsx('mt-0.5 h-3.5 w-3.5 shrink-0', n.read_at ? 'text-subtle' : 'text-accent')} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={clsx('block text-[13px]', n.read_at ? 'text-muted' : 'font-medium text-fg')}>{text.title}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-subtle">{text.body}</span>
                          <span className="mt-1 block text-2xs text-subtle">{timeAgo(n.created_at)}</span>
                        </span>
                        {!n.read_at && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-label={t('notif.unreadDot')} />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Popover>
  )
}
