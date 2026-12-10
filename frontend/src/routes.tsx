import { createBrowserRouter, Navigate } from 'react-router-dom'

import { GuestRoute, ProtectedRoute } from '@/auth/routeGuards'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { EventsListPage } from '@/features/events/EventsListPage'
import { EventWizardPage } from '@/features/events/wizard/EventWizardPage'
import { NotFoundPage } from '@/components/common/NotFoundPage'

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/app/dashboard" replace /> },
  {
    element: <GuestRoute />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        path: '/app',
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'events', element: <EventsListPage /> },
          { path: 'events/new', element: <EventWizardPage /> },
          { path: 'events/:id/setup', element: <EventWizardPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
