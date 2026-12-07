import { Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { IconButton } from '@/components/ui/Button'
import { Logo, SidebarContent } from './Sidebar'
import { Notifications } from './Notifications'

export function AppShell() {
  const [drawer, setDrawer] = useState(false)
  const location = useLocation()

  useEffect(() => setDrawer(false), [location.pathname])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-accent focus:px-3 focus:py-1.5 focus:text-accent-fg">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 border-r border-border bg-bg lg:block">
        <SidebarContent />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} aria-hidden />
          <aside className="absolute inset-y-0 left-0 w-64 animate-fade-in border-r border-border bg-bg">
            <IconButton label="Close navigation" onClick={() => setDrawer(false)} className="absolute right-2 top-3">
              <X className="h-4 w-4" />
            </IconButton>
            <SidebarContent onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-56">
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-border bg-bg/85 px-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <IconButton label="Open navigation" onClick={() => setDrawer(true)}>
              <Menu className="h-4 w-4" />
            </IconButton>
            <Logo />
          </div>
          <Notifications />
        </header>
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pt-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
