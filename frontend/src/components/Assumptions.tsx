import { BookOpen } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/Card'

export function Assumptions({ items, title = 'How these numbers are calculated' }: { items: string[]; title?: string }) {
  if (!items.length) return null
  return (
    <Card>
      <CardHeader title={<span className="inline-flex items-center gap-2"><BookOpen className="h-3.5 w-3.5 text-subtle" aria-hidden />{title}</span>} />
      <ul className="list-disc space-y-1.5 px-4 pb-4 pl-8 pt-3 text-xs leading-relaxed text-muted marker:text-subtle">
        {items.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </Card>
  )
}
