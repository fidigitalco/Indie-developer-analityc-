import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, UNAUTHORIZED_EVENT } from '@/lib/api'
import type { AuthPayload } from '@/lib/types'

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out'; error?: Error }
  | { status: 'signed-in'; session: AuthPayload }

interface AuthContextValue {
  state: AuthState
  signIn: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Re-read the session, e.g. after the backend comes back online. */
  refresh: () => Promise<void>
}

const Ctx = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })

  const refresh = useCallback(async () => {
    try {
      setState({ status: 'signed-in', session: await api.auth.me() })
    } catch (e) {
      // 401 means "not signed in"; anything else (e.g. backend offline) is surfaced on the sign-in page.
      const err = e instanceof ApiError && e.status === 401 ? undefined : (e as Error)
      setState({ status: 'signed-out', error: err })
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Any API call answering 401 (expired or revoked session) signs the user out locally.
  useEffect(() => {
    const onUnauthorized = () => setState((s) => (s.status === 'signed-in' ? { status: 'signed-out' } : s))
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      refresh,
      signIn: async (email, password) => {
        setState({ status: 'signed-in', session: await api.auth.login(email, password) })
      },
      register: async (name, email, password) => {
        setState({ status: 'signed-in', session: await api.auth.register(name, email, password) })
      },
      signOut: async () => {
        try {
          await api.auth.logout()
        } catch {
          /* the session may already be gone; sign out locally either way */
        }
        setState({ status: 'signed-out' })
      },
    }),
    [state, refresh],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
