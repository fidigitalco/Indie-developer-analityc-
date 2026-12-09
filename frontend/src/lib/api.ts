import type {
  AnalyticsResponse,
  AppNotification,
  Application,
  ApplicationInput,
  AuthPayload,
  Granularity,
  InsightsResponse,
  Integration,
  Preset,
  SettingsPayload,
  User,
  Workspace,
} from './types'

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? ''

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function messageFrom(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length) {
      return detail
        .map((d: { loc?: (string | number)[]; msg?: string }) => {
          const field = d.loc?.filter((l) => l !== 'body').join('.')
          return field ? `${field}: ${d.msg}` : d.msg
        })
        .join('; ')
    }
  }
  return fallback
}

export const UNREACHABLE = 'Cannot reach the DevPulse API. Start the backend (uvicorn) and try again.'

/** Dispatched on window when the API answers 401: the session is missing, expired or revoked. */
export const UNAUTHORIZED_EVENT = 'devpulse:unauthorized'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      // The session lives in an HttpOnly cookie; 'include' also sends it when the API is on another origin.
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    throw new ApiError(0, UNREACHABLE)
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  // The Vite dev proxy answers 500/502/503/504 with no JSON body when FastAPI isn't running.
  if (!res.ok && body === null && res.status >= 500) throw new ApiError(0, UNREACHABLE)
  if (res.status === 401 && !path.startsWith('/api/auth/login')) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  }
  if (!res.ok) throw new ApiError(res.status, messageFrom(body, `Request failed (${res.status})`))
  return body as T
}

export interface PeriodQuery {
  preset: Preset
  start?: string
  end?: string
  granularity?: Granularity
  appId?: number | null
}

function qs(q: PeriodQuery): string {
  const p = new URLSearchParams({ preset: q.preset })
  if (q.preset === 'custom') {
    if (q.start) p.set('start', q.start)
    if (q.end) p.set('end', q.end)
  }
  if (q.granularity) p.set('granularity', q.granularity)
  if (q.appId) p.set('app_id', String(q.appId))
  return p.toString()
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) })

export const api = {
  auth: {
    me: () => request<AuthPayload>('/api/auth/me'),
    login: (email: string, password: string) =>
      request<AuthPayload>('/api/auth/login', { method: 'POST', ...json({ email, password }) }),
    register: (name: string, email: string, password: string) =>
      request<AuthPayload>('/api/auth/register', { method: 'POST', ...json({ name, email, password }) }),
    logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  },
  settings: () => request<SettingsPayload>('/api/settings'),
  updateMe: (patch: Partial<Omit<User, 'id'>>) => request<User>('/api/me', { method: 'PATCH', ...json(patch) }),
  updateWorkspace: (patch: Partial<Omit<Workspace, 'id'>>) =>
    request<Workspace>('/api/workspace', { method: 'PATCH', ...json(patch) }),

  applications: () => request<Application[]>('/api/applications'),
  application: (id: number) => request<Application>(`/api/applications/${id}`),
  createApplication: (body: ApplicationInput) =>
    request<Application>('/api/applications', { method: 'POST', ...json(body) }),
  updateApplication: (id: number, body: Partial<ApplicationInput>) =>
    request<Application>(`/api/applications/${id}`, { method: 'PATCH', ...json(body) }),
  deleteApplication: (id: number) => request<void>(`/api/applications/${id}`, { method: 'DELETE' }),

  integrations: () => request<Integration[]>('/api/integrations'),
  enableDemo: (provider: string) =>
    request<Integration>(`/api/integrations/${provider}/demo`, { method: 'POST' }),
  disconnect: (provider: string) =>
    request<Integration>(`/api/integrations/${provider}/disconnect`, { method: 'POST' }),
  sync: (provider: string) => request<Integration>(`/api/integrations/${provider}/sync`, { method: 'POST' }),
  // Credentials go to the backend once; responses never contain secrets.
  connect: (provider: string, credentials: Record<string, string>) =>
    request<Integration>(`/api/integrations/${provider}/connect`, { method: 'POST', ...json({ credentials }) }),
  relink: (provider: string, linkId: number, applicationId: number) =>
    request<Integration>(`/api/integrations/${provider}/links/${linkId}`, {
      method: 'PATCH',
      ...json({ application_id: applicationId }),
    }),

  dashboard: (q: PeriodQuery) => request<AnalyticsResponse>(`/api/analytics/dashboard?${qs(q)}`),
  revenue: (q: PeriodQuery) => request<AnalyticsResponse>(`/api/analytics/revenue?${qs(q)}`),
  subscriptions: (q: PeriodQuery) => request<AnalyticsResponse>(`/api/analytics/subscriptions?${qs(q)}`),
  advertising: (q: PeriodQuery) => request<AnalyticsResponse>(`/api/analytics/advertising?${qs(q)}`),
  applicationAnalytics: (id: number, q: PeriodQuery) =>
    request<AnalyticsResponse>(`/api/analytics/applications/${id}?${qs({ ...q, appId: null })}`),
  insights: (q: PeriodQuery & { lang?: string }) =>
    request<InsightsResponse>(`/api/analytics/insights?${qs(q)}&lang=${encodeURIComponent(q.lang ?? 'en')}`),

  notifications: () => request<AppNotification[]>('/api/notifications'),
  markRead: (id: number) => request<AppNotification>(`/api/notifications/${id}/read`, { method: 'POST' }),
  markAllRead: () => request<void>('/api/notifications/read-all', { method: 'POST' }),
  testEmail: () => request<{ sent_to: string }>('/api/notifications/test-email', { method: 'POST' }),
  refreshFx: () => request<{ days: number; latest: string | null }>('/api/fx/refresh', { method: 'POST' }),

  resetDemo: () => request<void>('/api/demo/reset', { method: 'POST' }),
  clearDemo: () => request<void>('/api/demo/clear', { method: 'POST' }),
}
