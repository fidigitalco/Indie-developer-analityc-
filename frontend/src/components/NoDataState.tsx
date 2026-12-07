import { Plug } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/States'

export function NoDataState({ what = 'analytics' }: { what?: string }) {
  return (
    <Card>
      <EmptyState
        icon={<Plug className="h-4 w-4" />}
        title={`No ${what} for this selection`}
        description="Nothing was reported for the selected period and filters. Connect an integration, enable its demo data, or widen the date range."
        action={
          <Link
            to="/integrations"
            className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-accent-fg hover:bg-accent/90"
          >
            Go to Integrations
          </Link>
        }
        className="py-16"
      />
    </Card>
  )
}
