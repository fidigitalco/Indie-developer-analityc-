import { Plug } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/States'
import { useT } from '@/i18n/I18nProvider'
import type { MessageKey } from '@/i18n/locales/en'

export function NoDataState({ what = 'analytics' }: { what?: 'analytics' | 'revenue' | 'subscriptions' | 'advertising' }) {
  const { t } = useT()
  return (
    <Card>
      <EmptyState
        icon={<Plug className="h-4 w-4" />}
        title={t('empty.noAnalyticsTitle', { what: t(`empty.what.${what}` as MessageKey) })}
        description={t('empty.noAnalyticsBody')}
        action={
          <Link
            to="/integrations"
            className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-accent-fg hover:bg-accent/90"
          >
            {t('empty.goIntegrations')}
          </Link>
        }
        className="py-16"
      />
    </Card>
  )
}
