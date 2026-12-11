import { createBrowserRouter, Navigate } from 'react-router-dom'

import { GuestRoute, ProtectedRoute } from '@/auth/routeGuards'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/features/auth/LoginPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { DetailsTab, EventShell, OverviewTab, TicketsTab } from '@/features/events/EventShell'
import { EventPreviewPage } from '@/features/events/EventPreviewPage'
import { EventsListPage } from '@/features/events/EventsListPage'
import { SettingsTab } from '@/features/events/SettingsTab'
import { ParticipantsTab } from '@/features/participants/ParticipantsTab'
import { FormBuilderTab } from '@/features/form-builder/FormBuilderTab'
import { PageBuilderTab } from '@/features/page-builder/PageBuilderTab'
import { EventWizardPage } from '@/features/events/wizard/EventWizardPage'
import { CrashPage } from '@/components/common/CrashPage'
import { AdminLoginPage } from '@/features/admin/AdminLoginPage'
import { AdminPage } from '@/features/admin/AdminPage'
import { NotFoundPage } from '@/components/common/NotFoundPage'
import { ConfirmationPage } from '@/features/public-event/ConfirmationPage'
import { PublicEventPage } from '@/features/public-event/PublicEventPage'

export const router = createBrowserRouter([
  {
    // One crash screen for every route instead of a blank page.
    errorElement: <CrashPage />,
    children: [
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
              {
                path: 'events/:id',
                element: <EventShell />,
                children: [
                  { index: true, element: <OverviewTab /> },
                  { path: 'details', element: <DetailsTab /> },
                  { path: 'page', element: <PageBuilderTab /> },
                  { path: 'form', element: <FormBuilderTab /> },
                  { path: 'tickets', element: <TicketsTab /> },
                  { path: 'participants', element: <ParticipantsTab /> },
                  { path: 'settings', element: <SettingsTab /> },
                ],
              },
            ],
          },
          // Full-page preview without the app chrome, so it looks like the public page.
          { path: '/app/events/:id/preview', element: <EventPreviewPage /> },
        ],
      },
      // Platform owner (D66): separate login and token from organizations.
      { path: '/admin/login', element: <AdminLoginPage /> },
      { path: '/admin', element: <AdminPage /> },
      // Public: no account needed.
      { path: '/event/:slug', element: <PublicEventPage /> },
      { path: '/registration/:code', element: <ConfirmationPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
