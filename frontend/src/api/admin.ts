import axios, { AxiosError } from 'axios'

import type { AdminEvent, AdminOrg, PlatformStats } from '@/types/api'

// Separate key and client from the org session: an admin login never mixes with an org login.
const TOKEN_KEY = 'event-platform.admin-token'

export const adminTokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

const adminApi = axios.create({ baseURL: `${import.meta.env.VITE_API_BASE_URL}/admin` })

adminApi.interceptors.request.use((config) => {
  const token = adminTokenStorage.get()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

adminApi.interceptors.response.use(undefined, (error: AxiosError) => {
  // Expired or invalid admin token: back to the admin login (not on a failed login attempt).
  if (error.response?.status === 401 && !error.config?.url?.startsWith('/login')) {
    adminTokenStorage.clear()
    window.location.assign('/admin/login')
  }
  return Promise.reject(error)
})

export const adminLogin = (email: string, password: string) =>
  adminApi.post<{ access_token: string; email: string }>('/login', { email, password }).then((r) => r.data)

export const getPlatformStats = () => adminApi.get<PlatformStats>('/stats').then((r) => r.data)
export const listAdminOrgs = () => adminApi.get<AdminOrg[]>('/orgs').then((r) => r.data)
export const listAdminEvents = () => adminApi.get<AdminEvent[]>('/events').then((r) => r.data)
export const setOrgActive = (id: string, is_active: boolean) => adminApi.patch(`/orgs/${id}`, { is_active })
export const setEventTakenDown = (id: string, is_taken_down: boolean) =>
  adminApi.patch(`/events/${id}`, { is_taken_down })
