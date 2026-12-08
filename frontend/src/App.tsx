import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { Skeleton } from '@/components/ui/States'
import { FiltersProvider } from '@/context/FiltersContext'
import { ToastProvider } from '@/context/ToastContext'
import { WorkspaceProvider } from '@/context/WorkspaceContext'
import { I18nProvider, useT } from '@/i18n/I18nProvider'
import NotFoundPage from '@/pages/NotFoundPage'

const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const RevenuePage = lazy(() => import('@/pages/RevenuePage'))
const SubscriptionsPage = lazy(() => import('@/pages/SubscriptionsPage'))
const AdvertisingPage = lazy(() => import('@/pages/AdvertisingPage'))
const InsightsPage = lazy(() => import('@/pages/InsightsPage'))
const ApplicationsPage = lazy(() => import('@/pages/ApplicationsPage'))
const ApplicationDetailPage = lazy(() => import('@/pages/ApplicationDetailPage'))
const IntegrationsPage = lazy(() => import('@/pages/IntegrationsPage'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))

function PageFallback() {
  const { t } = useT()
  return (
    <div className="space-y-4" aria-busy="true" aria-label={t('nav.loadingPage')}>
      <Skeleton className="h-7 w-48" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-lg" />
    </div>
  )
}

const page = (el: ReactNode) => <Suspense fallback={<PageFallback />}>{el}</Suspense>

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: page(<DashboardPage />) },
      { path: 'revenue', element: page(<RevenuePage />) },
      { path: 'subscriptions', element: page(<SubscriptionsPage />) },
      { path: 'advertising', element: page(<AdvertisingPage />) },
      { path: 'insights', element: page(<InsightsPage />) },
      { path: 'applications', element: page(<ApplicationsPage />) },
      { path: 'applications/:id', element: page(<ApplicationDetailPage />) },
      { path: 'integrations', element: page(<IntegrationsPage />) },
      { path: 'settings', element: page(<SettingsPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

function Routes() {
  // Remount pages when the language changes so every locale-formatted value refreshes.
  const { lang } = useT()
  return <RouterProvider key={lang.code} router={router} />
}

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <WorkspaceProvider>
          <FiltersProvider>
            <Routes />
          </FiltersProvider>
        </WorkspaceProvider>
      </ToastProvider>
    </I18nProvider>
  )
}
