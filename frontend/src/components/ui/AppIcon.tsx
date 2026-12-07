import { clsx } from 'clsx'
import {
  Box,
  BookOpen,
  Camera,
  CheckSquare,
  Clapperboard,
  Dumbbell,
  Gamepad2,
  Globe,
  Heart,
  Music,
  NotebookPen,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

// eslint-disable-next-line react-refresh/only-export-components
export const APP_ICONS: Record<string, LucideIcon> = {
  box: Box,
  'check-square': CheckSquare,
  clapperboard: Clapperboard,
  wallet: Wallet,
  'notebook-pen': NotebookPen,
  'gamepad-2': Gamepad2,
  camera: Camera,
  music: Music,
  dumbbell: Dumbbell,
  'book-open': BookOpen,
  heart: Heart,
  globe: Globe,
  sparkles: Sparkles,
}

// eslint-disable-next-line react-refresh/only-export-components
export const APP_COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#ec4899', '#06b6d4', '#84cc16']

export function AppIcon({ icon, color, size = 'md', className }: { icon: string; color: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const Icon = APP_ICONS[icon] ?? Box
  const dims = { sm: 'h-5 w-5 rounded', md: 'h-8 w-8 rounded-md', lg: 'h-11 w-11 rounded-lg' }[size]
  const iconDims = { sm: 'h-3 w-3', md: 'h-4 w-4', lg: 'h-5 w-5' }[size]
  return (
    <span
      className={clsx('inline-flex shrink-0 items-center justify-center border', dims, className)}
      style={{ backgroundColor: `${color}1f`, borderColor: `${color}40`, color }}
      aria-hidden
    >
      <Icon className={iconDims} strokeWidth={2} />
    </span>
  )
}
