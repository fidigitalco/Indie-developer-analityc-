import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/States'
import { useT } from '@/i18n/I18nProvider'

export default function NotFoundPage({ what = 'page' }: { what?: 'page' | 'application' }) {
  const { t } = useT()
  return (
    <Card className="mt-6">
      <EmptyState
        icon={<Compass className="h-4 w-4" />}
        title={t(what === 'page' ? 'notfound.page' : 'notfound.application')}
        description={t('notfound.body')}
        action={
          <Link to="/" className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-accent-fg hover:bg-accent/90">
            {t('notfound.back')}
          </Link>
        }
        className="py-20"
      />
    </Card>
  )
}
