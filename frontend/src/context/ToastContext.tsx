import { CheckCircle2, AlertCircle, X } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { useT } from '@/i18n/I18nProvider'

type ToastKind = 'success' | 'error'
interface Toast {
  id: number
  kind: ToastKind
  message: string
}

const Ctx = createContext<(message: string, kind?: ToastKind) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const i18n = useT()
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const push = useCallback(
    (message: string, kind: ToastKind = 'success') => {
      const id = Date.now() + Math.random()
      setToasts((t) => [...t.slice(-3), { id, kind, message }])
      setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500)
    },
    [dismiss],
  )
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 end-4 z-[60] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite" role="status">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex animate-fade-in items-start gap-2.5 rounded-lg border border-border-strong bg-surface-2 px-3 py-2.5 text-[13px] shadow-lg shadow-black/20"
          >
            {t.kind === 'success' ? (
              <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-pos" aria-hidden />
            ) : (
              <AlertCircle className="mt-px h-4 w-4 shrink-0 text-neg" aria-hidden />
            )}
            <span className="flex-1 text-fg">{t.message}</span>
            <button onClick={() => dismiss(t.id)} className="text-subtle hover:text-fg" aria-label={i18n.t('common.dismiss')}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(Ctx)
