import axios, { AxiosError } from 'axios'

import type { ApiErrorBody } from '@/types/api'

const TOKEN_KEY = 'event-platform.token'

export const tokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
})

api.interceptors.request.use((config) => {
  const token = tokenStorage.get()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// AuthContext registers this so a 401 anywhere (expired token) logs the user out.
let onUnauthorized: (() => void) | null = null
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler
}

api.interceptors.response.use(undefined, (error: AxiosError) => {
  const isLoginAttempt = error.config?.url?.startsWith('/auth/login')
  if (error.response?.status === 401 && !isLoginAttempt) onUnauthorized?.()
  return Promise.reject(error)
})

function errorBody(error: unknown): ApiErrorBody['error'] | undefined {
  if (error instanceof AxiosError) return (error.response?.data as ApiErrorBody | undefined)?.error
  return undefined
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof AxiosError && !error.response) {
    return 'Cannot reach the server. Check your connection and try again.'
  }
  return errorBody(error)?.message ?? 'Something went wrong. Please try again.'
}

export function getFieldErrors(error: unknown): Record<string, string> {
  return errorBody(error)?.fields ?? {}
}
