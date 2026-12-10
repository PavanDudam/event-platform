import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { fetchMe } from '@/api/auth'
import { setUnauthorizedHandler, tokenStorage } from '@/api/client'
import type { AuthResponse, Org } from '@/types/api'

interface AuthState {
  org: Org | null
  /** True while a stored token is being checked on first load. */
  isLoading: boolean
  signIn: (auth: AuthResponse) => void
  signOut: () => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [org, setOrg] = useState<Org | null>(null)
  const [isLoading, setIsLoading] = useState(() => tokenStorage.get() !== null)

  const signOut = useCallback(() => {
    tokenStorage.clear()
    setOrg(null)
    queryClient.clear() // never show one org's cached data to the next login
  }, [queryClient])

  const signIn = useCallback((auth: AuthResponse) => {
    tokenStorage.set(auth.access_token)
    setOrg(auth.org)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(signOut)
    return () => setUnauthorizedHandler(null)
  }, [signOut])

  // Restore the session from a stored token.
  useEffect(() => {
    if (!tokenStorage.get()) return
    fetchMe()
      .then(setOrg)
      .catch(signOut)
      .finally(() => setIsLoading(false))
  }, [signOut])

  const value = useMemo(() => ({ org, isLoading, signIn, signOut }), [org, isLoading, signIn, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
