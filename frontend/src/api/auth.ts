import { api } from '@/api/client'
import type { AuthResponse, Org } from '@/types/api'

export interface SignupInput {
  name: string
  email: string
  phone: string
  password: string
  description?: string
  logo?: File | null
}

export async function signup(input: SignupInput): Promise<AuthResponse> {
  const form = new FormData()
  form.append('name', input.name)
  form.append('email', input.email)
  form.append('phone', input.phone)
  form.append('password', input.password)
  if (input.description) form.append('description', input.description)
  if (input.logo) form.append('logo', input.logo)
  const { data } = await api.post<AuthResponse>('/auth/register', form)
  return data
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/login', { email, password })
  return data
}

export async function fetchMe(): Promise<Org> {
  const { data } = await api.get<Org>('/auth/me')
  return data
}
