import { Apple, Globe, HelpCircle, Smartphone } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'

export function PlatformIcon({ platform }: { platform: string }) {
  const cls = 'h-3.5 w-3.5 text-subtle'
  if (platform === 'ios') return <Apple className={cls} aria-hidden />
  if (platform === 'android') return <Smartphone className={cls} aria-hidden />
  if (platform === 'web') return <Globe className={cls} aria-hidden />
  return <HelpCircle className={cls} aria-hidden />
}

export function PremiumBadge({ source, label }: { source: string; label: string }) {
  return <Badge tone={source === 'trial' ? 'info' : source === 'grant' ? 'warn' : 'accent'}>{label}</Badge>
}

