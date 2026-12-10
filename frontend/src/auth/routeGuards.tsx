import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '@/auth/AuthContext'
import { FullPageSpinner } from '@/components/common/Spinner'

/** Org-only pages. Sends guests to /login and back here after they sign in. */
export function ProtectedRoute() {
  const { org, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <FullPageSpinner />
  if (!org) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

/** Login/signup pages. A signed-in org goes straight to its dashboard. */
export function GuestRoute() {
  const { org, isLoading } = useAuth()
  if (isLoading) return <FullPageSpinner />
  if (org) return <Navigate to="/app/dashboard" replace />
  return <Outlet />
}
