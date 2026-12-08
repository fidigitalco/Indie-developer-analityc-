import { clsx } from 'clsx'
import { ExternalLink, Info, KeyRound, Link2Off, Lock, RefreshCw, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge, StatusBadge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { ErrorState, Skeleton } from '@/components/ui/States'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useApi } from '@/hooks/useApi'
import { useT } from '@/i18n/I18nProvider'
import { api } from '@/lib/api'
import { formatNumber, timeAgo } from '@/lib/format'
import type { Integration } from '@/lib/types'

// Neutral monograms: DevPulse does not use third-party trademarks or logos.
const MONOGRAM: Record<string, { text: string; color: string }> = {
  app_store_connect: { text: 'AS', color: '#3b82f6' },
  google_play_console: { text: 'GP', color: '#10b981' },
  admob: { text: 'AM', color: '#f59e0b' },
  revenuecat: { text: 'RC', color: '#ef4444' },
  stripe: { text: 'ST', color: '#8b5cf6' },
}

export default function IntegrationsPage() {
  const { dataVersion, invalidate } = useWorkspace()
  const { data, error, loading, reload } = useApi(api.integrations, [dataVersion])
  const [connecting, setConnecting] = useState<Integration | null>(null)
  const { t } = useT()

  return (
    <>
      <PageHeader title={t('int.title')} description={t('int.desc')} />

      <div className="mb-4 flex gap-3 rounded-lg border border-info/25 bg-info/5 p-3.5 text-xs leading-relaxed text-muted">
        <Info className="mt-px h-4 w-4 shrink-0 text-info" aria-hidden />
        <p>
          <span className="font-medium text-fg">{t('int.notice.title')}</span> {t('int.notice.body')}
        </p>
      </div>

      {error && !data ? (
        <Card>
          <ErrorState error={error} onRetry={reload} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {loading || !data
            ? [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-56 rounded-lg" />)
            : data.map((i) => (
                <IntegrationCard
                  key={i.provider}
                  integration={i}
                  onConnect={() => setConnecting(i)}
                  onChanged={() => {
                    reload()
                    invalidate()
                  }}
                />
              ))}
        </div>
      )}

      <ConnectModal
        integration={connecting}
        onClose={() => setConnecting(null)}
        onEnabled={() => {
          setConnecting(null)
          reload()
          invalidate()
        }}
      />
    </>
  )
}

function IntegrationCard({ integration: i, onConnect, onChanged }: { integration: Integration; onConnect: () => void; onChanged: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState<'sync' | 'disconnect' | null>(null)
  const { t, tx } = useT()
  const m = MONOGRAM[i.provider] ?? { text: i.display_name.slice(0, 2).toUpperCase(), color: '#71717a' }
  const active = i.status === 'demo' || i.status === 'connected'

  const run = async (kind: 'sync' | 'disconnect') => {
    setBusy(kind)
    try {
      const res = kind === 'sync' ? await api.sync(i.provider) : await api.disconnect(i.provider)
      if (kind === 'sync' && res.last_sync) {
        toast(
          t('int.syncResult', {
            name: i.display_name,
            inserted: formatNumber(res.last_sync.records_inserted),
            dupes: formatNumber(res.last_sync.duplicates_skipped),
          }),
        )
      } else toast(t('int.disconnected', { name: i.display_name }))
      onChanged()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className="flex flex-col">
      <div className="flex items-start gap-3 p-4">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tracking-wide"
          style={{ backgroundColor: `${m.color}1a`, borderColor: `${m.color}40`, color: m.color }}
          aria-hidden
        >
          {m.text}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium">{i.display_name}</h2>
            <StatusBadge status={i.status} />
          </div>
          <p className="mt-1 text-xs leading-relaxed text-subtle">{tx(`provider.${i.provider}.desc`, i.description)}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1 px-4">
        {i.capabilities.map((c) => (
          <Badge key={c}>{tx(`cap.${c}`, c)}</Badge>
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border px-4 py-3 text-xs">
        <div>
          <dt className="text-subtle">{t('int.lastSync')}</dt>
          <dd className="mt-0.5 text-fg">{active && i.last_synced_at ? timeAgo(i.last_synced_at) : t('common.never')}</dd>
        </div>
        <div>
          <dt className="text-subtle">{t('int.lastResult')}</dt>
          <dd className="mt-0.5 text-fg">
            {active && i.last_sync ? (
              <span title={t('int.received', { count: formatNumber(i.last_sync.records_received) })}>
                {t('int.newCount', { count: formatNumber(i.last_sync.records_inserted) })}
                {i.last_sync.duplicates_skipped > 0 && (
                  <span className="text-subtle"> · {t('int.dupSkipped', { count: formatNumber(i.last_sync.duplicates_skipped) })}</span>
                )}
              </span>
            ) : (
              '—'
            )}
          </dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
        {active ? (
          <>
            <Button size="sm" loading={busy === 'sync'} disabled={!!busy} icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />} onClick={() => run('sync')}>
              {t('int.syncNow')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={busy === 'disconnect'}
              disabled={!!busy}
              icon={<Link2Off className="h-3.5 w-3.5" aria-hidden />}
              onClick={() => run('disconnect')}
            >
              {t('int.disconnect')}
            </Button>
          </>
        ) : (
          <Button size="sm" variant="primary" onClick={onConnect}>
            {t('int.connect')}
          </Button>
        )}
        <a
          href={i.docs_url}
          target="_blank"
          rel="noreferrer noopener"
          className="ms-auto inline-flex items-center gap-1 text-xs text-subtle hover:text-fg"
        >
          {t('common.apiDocs')} <ExternalLink className="h-3 w-3" aria-hidden />
          <span className="sr-only">{t('common.opensNewTab')}</span>
        </a>
      </div>
    </Card>
  )
}

function ConnectModal({ integration: i, onClose, onEnabled }: { integration: Integration | null; onClose: () => void; onEnabled: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { t, tx } = useT()
  return (
    <Modal
      open={!!i}
      onClose={onClose}
      title={i ? t('int.connectTitle', { name: i.display_name }) : t('int.connect')}
      description={i ? tx(`provider.${i.provider}.desc`, i.description) : undefined}
      footer={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            loading={busy}
            data-autofocus
            onClick={async () => {
              if (!i) return
              setBusy(true)
              try {
                await api.enableDemo(i.provider)
                toast(t('int.demoEnabled', { name: i.display_name }))
                onEnabled()
              } catch (e) {
                toast((e as Error).message, 'error')
              } finally {
                setBusy(false)
              }
            }}
          >
            {t('int.useDemo')}
          </Button>
        </>
      }
    >
      {i && (
        <div className="space-y-4 text-xs leading-relaxed">
          <div className="flex gap-3 rounded-md border border-warn/25 bg-warn/5 p-3 text-muted">
            <Lock className="mt-px h-4 w-4 shrink-0 text-warn" aria-hidden />
            <p>
              <span className="font-medium text-fg">{t('int.liveLater')}</span> {t('int.liveLaterBody', { name: i.display_name })}
            </p>
          </div>
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-fg">
              <KeyRound className="h-3.5 w-3.5 text-subtle" aria-hidden /> {t('int.needs')}
            </h3>
            <ul className="divide-y divide-border rounded-md border border-border">
              {i.credential_fields.map((f) => (
                <li key={f.key} className="flex items-start justify-between gap-4 px-3 py-2">
                  <span>
                    <span className="block text-fg">{tx(`cred.${f.key}`, f.label)}</span>
                    <span className="block text-subtle">{tx(`cred.${f.key}.help`, f.help)}</span>
                  </span>
                  {f.secret && <Badge tone="neutral">{t('common.secret')}</Badge>}
                </li>
              ))}
            </ul>
          </div>
          <p className={clsx('flex gap-2 text-subtle')}>
            <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0 text-pos" aria-hidden />
            {t('int.secretsNote')}
          </p>
        </div>
      )}
    </Modal>
  )
}
