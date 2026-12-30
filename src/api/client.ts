import type { AuthResponse, FairnessChainInfo, ProblemDetail, RoundPublic, UserProfile } from './types.ts'

const TOKEN_STORAGE_KEY = 'bustabit_auth_token'
const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/+$/, '') ?? ''

export class ApiError extends Error {
  readonly status: number
  readonly title: string

  constructor(status: number, title: string, detail: string) {
    super(detail || title)
    this.name = 'ApiError'
    this.status = status
    this.title = title
  }
}

export function loadStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function saveStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token)
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Ignore storage errors.
  }
}

async function requestJSON<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const resp = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (!resp.ok) {
    let title = `HTTP ${resp.status}`
    let detail = resp.statusText
    try {
      const problem = (await resp.json()) as Partial<ProblemDetail>
      if (problem.title) title = problem.title
      if (problem.detail) detail = problem.detail
    } catch {
      // Fallback to status text.
    }
    throw new ApiError(resp.status, title, detail)
  }
  return (await resp.json()) as T
}

export async function guestAuth(username?: string): Promise<AuthResponse> {
  const body = username && username.trim() ? { username: username.trim() } : {}
  return requestJSON<AuthResponse>('/api/v1/auth/guest', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export async function loginAuth(username: string): Promise<AuthResponse> {
  return requestJSON<AuthResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: username.trim() }),
  })
}

export async function getMe(token: string): Promise<UserProfile> {
  return requestJSON<UserProfile>('/api/v1/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function getFairnessChain(): Promise<FairnessChainInfo> {
  return requestJSON<FairnessChainInfo>('/api/v1/fairness/chain')
}

export async function getRounds(limit = 30): Promise<RoundPublic[]> {
  const res = await requestJSON<{ items: RoundPublic[] }>(`/api/v1/rounds?limit=${limit}`)
  return res.items
}
