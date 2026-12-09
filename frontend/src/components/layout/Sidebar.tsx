import { clsx } from 'clsx'
import {
  BadgeDollarSign,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Megaphone,
  Plug,
  Repeat,
  Settings,
  Smartphone,
  type LucideIcon,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { IconButton } from '@/components/ui/Button'
import { useAuth } from '@/context/AuthContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useT } from '@/i18n/I18nProvider'
import type { MessageKey } from '@/i18n/locales/en'

interface NavItem {
  to: string
  label: MessageKey
  icon: LucideIcon
  end?: boolean
}

const NAV: { title: MessageKey; items: NavItem[] }[] = [
  { title: 'nav.overview', items: [{ to: '/', label: 'nav.dashboard', icon: LayoutDashboard, end: true }] },
  {
    title: 'nav.analytics',
    items: [
      { to: '/revenue', label: 'nav.revenue', icon: BadgeDollarSign },
      { to: '/subscriptions', label: 'nav.subscriptions', icon: Repeat },
      { to: '/advertising', label: 'nav.advertising', icon: Megaphone },
      { to: '/insights', label: 'nav.insights', icon: Lightbulb },
    ],
  },
  {
    title: 'nav.workspace',
    items: [
      { to: '/applications', label: 'nav.applications', icon: Smartphone },
      { to: '/integrations', label: 'nav.integrations', icon: Plug },
      { to: '/settings', label: 'nav.settings', icon: Settings },
    ],
  },
]

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden>
        <rect width="32" height="32" rx="7" className="fill-surface-3" />
        <path d="M5 17h5l3-8 5 15 3-7h6" fill="none" stroke="rgb(var(--accent))" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight">DevPulse</span>
    </div>
  )
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { settings, demoMode, apps } = useWorkspace()
  const { signOut } = useAuth()
  const { t } = useT()
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center px-4">
        <Logo />
      </div>
      <nav aria-label={t('nav.main')} className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-2.5 py-2">
        {NAV.map((group) => (
          <div key={group.title}>
            <div className="mb-1 px-2 text-2xs font-medium uppercase tracking-wider text-subtle">{t(group.title)}</div>
            <ul className="space-y-px">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      clsx(
                        'group flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors',
                        isActive ? 'bg-surface-3 font-medium text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon className={clsx('h-4 w-4', isActive ? 'text-accent' : 'text-subtle group-hover:text-muted')} aria-hidden />
                        {t(item.label)}
                        {item.to === '/applications' && apps && (
                          <span className="ms-auto text-2xs tabular text-subtle">{apps.length}</span>
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-border p-3">
        {demoMode && (
          <div className="mb-3 rounded-md border border-warn/25 bg-warn/5 px-2.5 py-2 text-2xs leading-relaxed text-muted">
            <span className="font-medium text-warn">{t('demo.sidebarTitle')}</span> {t('demo.sidebarBody')}
          </div>
        )}
        <div className="flex items-center gap-2.5 px-1">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-3 text-2xs font-semibold text-muted" aria-hidden>
            {settings?.user.name
              .split(' ')
              .map((p) => p[0])
              .slice(0, 2)
              .join('') ?? '··'}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-medium text-fg">{settings?.workspace.name ?? t('nav.loading')}</div>
            <div className="truncate text-2xs text-subtle">{settings?.user.email ?? ''}</div>
          </div>
          <IconButton label={t('auth.signOut')} title={t('auth.signOut')} onClick={() => void signOut()}>
            <LogOut className="h-3.5 w-3.5" aria-hidden />
          </IconButton>
        </div>
      </div>
    </div>
  )
}
