import { MessageSquare, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ProGate } from '@/components/audience/ProGate'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/Badge'
import { IconButton } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Field'
import { Segmented } from '@/components/ui/Segmented'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States'
import { useFilters } from '@/context/FiltersContext'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useApi } from '@/hooks/useApi'
import { useT } from '@/i18n/I18nProvider'
import { api } from '@/lib/api'
import { formatDateTime, formatNumber } from '@/lib/format'
import type { FeedbackItem, FeedbackStatus } from '@/lib/types'

const CATEGORIES = ['bug', 'idea', 'question', 'praise', 'other'] as const
const TONE = { bug: 'neg', idea: 'accent', question: 'info', praise: 'pos', other: 'neutral' } as const

export default function FeedbackPage() {
  const { t } = useT()
  return (
    <>
      <PageHeader title={t('feedback.title')} description={t('feedback.desc')} filters dateFilter={false} />
      <ProGate feature="feedback">
        <FeedbackContent />
      </ProGate>
    </>
  )
}

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex" aria-label={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={i <= n ? 'h-3 w-3 fill-warn text-warn' : 'h-3 w-3 text-subtle'} aria-hidden />
      ))}
    </span>
  )
}

function FeedbackContent() {
  const { appId } = useFilters()
  const { dataVersion } = useWorkspace()
  const toast = useToast()
  const { t } = useT()
  const [status, setStatus] = useState<FeedbackStatus | ''>('new')
  const [category, setCategory] = useState('')
  const [version, setVersion] = useState(0)
  const res = useApi(() => api.feedback({ appId, status, category }), [appId, status, category, dataVersion, version])
  const d = res.data

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn()
      toast(msg)
      setVersion((v) => v + 1)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        <Segmented
          label={t('feedback.status')}
          value={status || 'all'}
          onChange={(v) => setStatus(v === 'all' ? '' : (v as FeedbackStatus))}
          options={[
            { value: 'new', label: `${t('feedback.st.new')}${d ? ` · ${d.counts.new}` : ''}` },
            { value: 'in_progress', label: `${t('feedback.st.in_progress')}${d ? ` · ${d.counts.in_progress}` : ''}` },
            { value: 'resolved', label: `${t('feedback.st.resolved')}${d ? ` · ${d.counts.resolved}` : ''}` },
            { value: 'all', label: t('feedback.all') },
          ]}
        />
        <div className="w-40">
          <Select aria-label={t('feedback.category')} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t('feedback.allCategories')}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`feedback.cat.${c}`)}
              </option>
            ))}
          </Select>
        </div>
        {d?.average_rating != null && (
          <span className="ms-auto inline-flex items-center gap-1.5 text-xs text-subtle">
            <Stars n={Math.round(d.average_rating)} />
            {t('feedback.avgRating', { avg: d.average_rating.toFixed(1), n: formatNumber(d.ratings) })}
          </span>
        )}
      </div>
      {res.error && !d ? (
        <ErrorState error={res.error} onRetry={res.reload} />
      ) : !d ? (
        <div className="space-y-2 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : d.items.length === 0 ? (
        <EmptyState icon={<MessageSquare className="h-4 w-4" />} title={t('feedback.emptyTitle')} description={t('feedback.emptyBody')} className="py-14" />
      ) : (
        <ul className="divide-y divide-border">
          {d.items.map((f: FeedbackItem) => (
            <li key={f.id} className="flex gap-4 p-4">
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-2xs text-subtle">
                  <Badge tone={TONE[f.category]}>{t(`feedback.cat.${f.category}`)}</Badge>
                  {f.rating && <Stars n={f.rating} />}
                  <span className="font-medium text-muted">{f.user || f.email || t('feedback.anonymous')}</span>
                  <span>·</span>
                  <span>{f.application}</span>
                  {f.app_version && <span>· {f.platform} {f.app_version}</span>}
                  <span>· {formatDateTime(f.created_at)}</span>
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-fg">{f.message}</p>
                {f.email && (
                  <a href={`mailto:${f.email}`} className="mt-1 inline-block text-2xs text-accent hover:underline">
                    {f.email}
                  </a>
                )}
              </div>
              <div className="flex shrink-0 items-start gap-1.5">
                <Select
                  aria-label={t('feedback.status')}
                  value={f.status}
                  onChange={(e) => act(() => api.updateFeedback(f.id, e.target.value as FeedbackStatus), t('feedback.updated'))}
                  className="h-7 w-32 text-xs"
                >
                  <option value="new">{t('feedback.st.new')}</option>
                  <option value="in_progress">{t('feedback.st.in_progress')}</option>
                  <option value="resolved">{t('feedback.st.resolved')}</option>
                </Select>
                <IconButton label={t('feedback.delete')} onClick={() => act(() => api.deleteFeedback(f.id), t('feedback.deleted'))}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
