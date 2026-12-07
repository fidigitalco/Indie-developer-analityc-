import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/States'

export default function NotFoundPage({ what = 'page' }: { what?: string }) {
  return (
    <Card className="mt-6">
      <EmptyState
        icon={<Compass className="h-4 w-4" />}
        title={`This ${what} doesn't exist`}
        description="It may have been deleted, or the link is incorrect."
        action={
          <Link to="/" className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-[13px] font-medium text-accent-fg hover:bg-accent/90">
            Back to dashboard
          </Link>
        }
        className="py-20"
      />
    </Card>
  )
}
