import { Check, CreditCard, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { UpgradeButton } from '@/components/audience/ProGate'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { useT } from '@/i18n/I18nProvider'
import { api } from '@/lib/api'
import { PRO_FEATURES } from '@/lib/audience'
import { formatDate } from '@/lib/format'
import type { SettingsPayload } from '@/lib/types'

export function PlanTab({ settings }: { settings: SettingsPayload }) {
  const { reloadSettings } = useWorkspace()
  const toast = useToast()
  const { t } = useT()
  const [params, setParams] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const plan = settings.plan
  const pro = plan.effective_plan === 'pro'

  // Back from Stripe Checkout: the webhook may land a moment later, so reload once more.
  useEffect(() => {
    const result = params.get('billing')
    if (!result) return
    if (result === 'success') {
      toast(t('plan.thanks'))
      void reloadSettings()
      const id = setTimeout(() => void reloadSettings(), 4000)
      setParams({ tab: 'plan' }, { replace: true })
      return () => clearTimeout(id)
    }
    setParams({ tab: 'plan' }, { replace: true })
  }, [params, reloadSettings, setParams, t, toast])

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title={t('plan.current')}
          actions={<Badge tone={pro ? 'accent' : 'neutral'}>{pro ? 'Pro' : 'Free'}</Badge>}
        />
        <div className="space-y-3 p-4 text-[13px]">
          <p className="text-muted">
            {plan.managed_by_server
              ? t('plan.managedByServer')
              : pro
                ? plan.plan_until
                  ? t('plan.proUntil', { date: formatDate(plan.plan_until.slice(0, 10), true) })
                  : t('plan.proActive')
                : t('plan.freeDesc')}
          </p>
          {!plan.managed_by_server && (
            <div className="flex flex-wrap gap-2">
              {!pro && plan.billing_configured && <UpgradeButton />}
              {plan.has_subscription && plan.billing_configured && (
                <Button
                  loading={busy}
                  icon={<CreditCard className="h-3.5 w-3.5" aria-hidden />}
                  onClick={async () => {
                    setBusy(true)
                    try {
                      window.location.href = (await api.billingPortal()).url
                    } catch (e) {
                      toast((e as Error).message, 'error')
                      setBusy(false)
                    }
                  }}
                >
                  {t('plan.manage')}
                </Button>
              )}
            </div>
          )}
          {!plan.billing_configured && !plan.managed_by_server && !pro && (
            <p className="rounded-md border border-border bg-surface-2 p-2.5 text-xs text-subtle">{t('plan.selfHostHint')}</p>
          )}
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className={!pro ? 'ring-1 ring-accent/30' : undefined}>
          <CardHeader title="Free" description={t('plan.freeTagline')} />
          <ul className="space-y-1.5 p-4 text-[13px] text-muted">
            {(['plan.f.analytics', 'plan.f.integrations', 'plan.f.insights', 'plan.f.sdk'] as const).map((k) => (
              <li key={k} className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
                {t(k)}
              </li>
            ))}
          </ul>
        </Card>
        <Card className={pro ? 'ring-1 ring-accent/30' : undefined}>
          <CardHeader
            title={
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden />
                Pro
              </span>
            }
            description={t('plan.proTagline')}
          />
          <ul className="space-y-1.5 p-4 text-[13px] text-muted">
            <li className="flex items-center gap-2">
              <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
              {t('plan.everythingFree')}
            </li>
            {PRO_FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
                {t(`pro.module.${f}`)}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
