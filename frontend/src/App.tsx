import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { Skeleton } from '@/components/ui/States'
import { FiltersProvider } from '@/context/FiltersContext'
import { ToastProvider } from '@/context/ToastContext'
import { WorkspaceProvider } from '@/context/WorkspaceContext'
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
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading page">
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

export default function App() {
  return (
    <ToastProvider>
      <WorkspaceProvider>
        <FiltersProvider>
          <RouterProvider router={router} />
        </FiltersProvider>
      </WorkspaceProvider>
    </ToastProvider>
  )
}
