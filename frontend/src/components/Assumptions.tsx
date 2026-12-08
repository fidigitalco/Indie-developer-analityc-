import { BookOpen } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/Card'
import { useT } from '@/i18n/I18nProvider'
import en from '@/i18n/locales/en'

// The API sends English assumption sentences; map them back to their translation keys.
const KEY_BY_TEXT = new Map(Object.entries(en).filter(([k]) => k.startsWith('assume.')).map(([k, v]) => [v, k]))

export function Assumptions({ items, title }: { items: string[]; title?: string }) {
  const { t, tx } = useT()
  if (!items.length) return null
  return (
    <Card>
      <CardHeader title={<span className="inline-flex items-center gap-2"><BookOpen className="h-3.5 w-3.5 text-subtle" aria-hidden />{title ?? t('assume.title')}</span>} />
      <ul className="list-disc space-y-1.5 pb-4 pe-4 ps-8 pt-3 text-xs leading-relaxed text-muted marker:text-subtle">
        {items.map((a) => (
          <li key={a}>{KEY_BY_TEXT.has(a) ? tx(KEY_BY_TEXT.get(a)!, a) : a}</li>
        ))}
      </ul>
    </Card>
  )
}
