import { clsx } from 'clsx'
import { Bell, Building2, Monitor, Moon, Palette, RotateCcw, Sun, Trash2, User as UserIcon, UserCog } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Field, Input, Select, Toggle } from '@/components/ui/Field'
import { ErrorState, Skeleton } from '@/components/ui/States'
import { useToast } from '@/context/ToastContext'
import { useWorkspace } from '@/context/WorkspaceContext'
import { api } from '@/lib/api'
import { applyTheme } from '@/lib/theme'
import type { NotificationPrefs, SettingsPayload, Theme } from '@/lib/types'

const TABS = [
  { id: 'profile', label: 'Profile', icon: UserIcon },
  { id: 'workspace', label: 'Workspace', icon: Building2 },
  { id: 'preferences', label: 'Preferences', icon: Palette },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'account', label: 'Account', icon: UserCog },
] as const
type TabId = (typeof TABS)[number]['id']

export default function SettingsPage() {
  const { settings, settingsError, reloadSettings } = useWorkspace()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'profile') as TabId

  return (
    <>
      <PageHeader title="Settings" description="Your profile, workspace and preferences" />
      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        <nav aria-label="Settings sections" className="scrollbar-thin -mx-1 flex gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:px-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setParams({ tab: t.id }, { replace: true })}
              aria-current={tab === t.id ? 'page' : undefined}
              className={clsx(
                'flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-[13px] transition-colors',
                tab === t.id ? 'bg-surface-3 font-medium text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              <t.icon className={clsx('h-4 w-4', tab === t.id ? 'text-accent' : 'text-subtle')} aria-hidden />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-2xl">
          {settingsError && !settings ? (
            <Card>
              <ErrorState error={settingsError} onRetry={() => void reloadSettings()} />
            </Card>
          ) : !settings ? (
            <Skeleton className="h-64 rounded-lg" />
          ) : (
            <>
              {tab === 'profile' && <ProfileTab key={settings.user.id} settings={settings} />}
              {tab === 'workspace' && <WorkspaceTab settings={settings} />}
              {tab === 'preferences' && <PreferencesTab settings={settings} />}
              {tab === 'notifications' && <NotificationsTab settings={settings} />}
              {tab === 'account' && <AccountTab />}
            </>
          )}
        </div>
      </div>
    </>
  )
}

function Section({ title, description, children, footer }: { title: string; description?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} description={description} />
      <div className="p-4">{children}</div>
      {footer && <div className="flex items-center justify-end gap-3 border-t border-border px-4 py-3">{footer}</div>}
    </Card>
  )
}

function ProfileTab({ settings }: { settings: SettingsPayload }) {
  const { setUser } = useWorkspace()
  const toast = useToast()
  const [name, setName] = useState(settings.user.name)
  const [email, setEmail] = useState(settings.user.email)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = name !== settings.user.name || email !== settings.user.email
  const nameError = !name.trim() ? 'Name is required.' : null
  const emailError = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter a valid email address.' : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (nameError || emailError) return
    setSaving(true)
    setError(null)
    try {
      setUser(await api.updateMe({ name: name.trim(), email: email.trim() }))
      toast('Profile saved')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Section
        title="Profile"
        description="How you appear in this workspace."
        footer={
          <>
            {error && <span className="mr-auto text-xs text-neg">{error}</span>}
            <Button type="submit" variant="primary" loading={saving} disabled={!dirty || !!nameError || !!emailError}>
              Save profile
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="name" error={nameError}>
            <Input id="name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email" htmlFor="email" error={email ? emailError : null}>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </div>
      </Section>
    </form>
  )
}

const TIMEZONES = ['UTC', 'Europe/London', 'Europe/Berlin', 'Europe/Istanbul', 'Asia/Baku', 'Asia/Dubai', 'Asia/Tokyo', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney']

function WorkspaceTab({ settings }: { settings: SettingsPayload }) {
  const { setWorkspace } = useWorkspace()
  const toast = useToast()
  const ws = settings.workspace
  const [name, setName] = useState(ws.name)
  const [timezone, setTimezone] = useState(ws.timezone)
  const [weekStart, setWeekStart] = useState(ws.week_starts_on)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = name !== ws.name || timezone !== ws.timezone || weekStart !== ws.week_starts_on

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    setError(null)
    try {
      setWorkspace(await api.updateWorkspace({ name: name.trim(), timezone, week_starts_on: weekStart }))
      toast('Workspace saved')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <Section
        title="Workspace"
        description="Settings shared by everyone in this workspace."
        footer={
          <>
            {error && <span className="mr-auto text-xs text-neg">{error}</span>}
            <Button type="submit" variant="primary" loading={saving} disabled={!dirty || !name.trim()}>
              Save workspace
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Workspace name" htmlFor="ws-name" error={!name.trim() ? 'Name is required.' : null} className="sm:col-span-2">
            <Input id="ws-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Reporting timezone" htmlFor="tz" hint="Stored for upcoming live integrations; demo data is generated per calendar day.">
            <Select id="tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {[...new Set([...TIMEZONES, timezone])].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Week starts on" htmlFor="week" hint="Weekly charts currently use ISO weeks (Monday).">
            <Select id="week" value={weekStart} onChange={(e) => setWeekStart(e.target.value as 'monday' | 'sunday')}>
              <option value="monday">Monday</option>
              <option value="sunday">Sunday</option>
            </Select>
          </Field>
        </div>
      </Section>
    </form>
  )
}

function PreferencesTab({ settings }: { settings: SettingsPayload }) {
  const { setUser, setWorkspace } = useWorkspace()
  const toast = useToast()
  const [savingTheme, setSavingTheme] = useState<Theme | null>(null)

  const setTheme = async (theme: Theme) => {
    const previous = settings.user.theme
    applyTheme(theme)
    setSavingTheme(theme)
    try {
      setUser(await api.updateMe({ theme }))
    } catch (e) {
      applyTheme(previous)
      toast((e as Error).message, 'error')
    } finally {
      setSavingTheme(null)
    }
  }

  const setCurrency = async (currency: string) => {
    try {
      setWorkspace(await api.updateWorkspace({ currency }))
      toast(`Reporting currency set to ${currency}`)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  const themes: { id: Theme; label: string; icon: typeof Sun }[] = [
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'system', label: 'System', icon: Monitor },
  ]

  return (
    <div className="space-y-4">
      <Section title="Theme" description="Dark is the default. System follows your operating system.">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
          {themes.map((t) => {
            const active = settings.user.theme === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!!savingTheme}
                onClick={() => setTheme(t.id)}
                className={clsx(
                  'flex flex-col items-center gap-2 rounded-md border px-3 py-3 text-[13px] transition-colors disabled:opacity-60',
                  active ? 'border-accent/60 bg-accent/5 text-fg' : 'border-border-strong text-muted hover:text-fg',
                )}
              >
                <t.icon className={clsx('h-4 w-4', active && 'text-accent')} aria-hidden />
                {t.label}
              </button>
            )
          })}
        </div>
      </Section>
      <Section title="Currency" description="All amounts are reported in this currency.">
        <Field label="Reporting currency" htmlFor="currency" hint="Additional currencies require exchange-rate conversion during ingestion and are coming later.">
          <Select id="currency" value={settings.workspace.currency} onChange={(e) => setCurrency(e.target.value)}>
            {settings.currencies.map((c) => (
              <option key={c.code} value={c.code} disabled={!c.supported}>
                {c.code} — {c.name}
                {c.supported ? '' : ' (coming soon)'}
              </option>
            ))}
          </Select>
        </Field>
      </Section>
    </div>
  )
}

const NOTIF: { key: keyof NotificationPrefs; label: string; description: string }[] = [
  { key: 'weekly_digest', label: 'Weekly digest', description: 'A Monday summary of revenue, subscriptions and insights.' },
  { key: 'revenue_anomalies', label: 'Revenue anomalies', description: 'When revenue or ad earnings change sharply.' },
  { key: 'integration_errors', label: 'Integration problems', description: 'When a sync fails or credentials expire.' },
  { key: 'product_updates', label: 'Product updates', description: 'New features and integrations.' },
]

function NotificationsTab({ settings }: { settings: SettingsPayload }) {
  const { setUser } = useWorkspace()
  const toast = useToast()
  const [pending, setPending] = useState<string | null>(null)
  const prefs = settings.user.notification_prefs

  const toggle = async (key: keyof NotificationPrefs, value: boolean) => {
    setPending(key)
    try {
      setUser(await api.updateMe({ notification_prefs: { ...prefs, [key]: value } }))
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setPending(null)
    }
  }

  return (
    <Section title="Email notifications" description="Preferences are saved. Email delivery is not active in this version; alerts appear in the in-app notification center.">
      <div className="divide-y divide-border">
        {NOTIF.map((n) => (
          <Toggle
            key={n.key}
            label={n.label}
            description={n.description}
            checked={prefs[n.key]}
            disabled={pending === n.key}
            onChange={(v) => toggle(n.key, v)}
          />
        ))}
      </div>
    </Section>
  )
}

function AccountTab() {
  const { invalidate, reloadSettings } = useWorkspace()
  const toast = useToast()
  const [confirm, setConfirm] = useState<'reset' | 'clear' | null>(null)

  return (
    <div className="space-y-4">
      <Section title="Authentication" description="Sign-in, password and team members.">
        <div className="flex items-start justify-between gap-4 text-xs text-muted">
          <p>This MVP runs as a single local workspace without authentication. User accounts and team invitations are planned for the next stage.</p>
          <Badge>Single-user</Badge>
        </div>
      </Section>
      <Section title="Demo data" description="Control the generated sample data used to explore DevPulse.">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <div className="text-[13px] font-medium text-fg">Reset demo workspace</div>
              <p className="mt-0.5 text-subtle">Restores demo apps, integrations and notifications. Apps you added are removed.</p>
            </div>
            <Button icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />} onClick={() => setConfirm('reset')}>
              Reset
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="text-xs">
              <div className="text-[13px] font-medium text-fg">Remove all demo data</div>
              <p className="mt-0.5 text-subtle">Deletes demo apps and disconnects demo integrations, leaving an empty workspace.</p>
            </div>
            <Button variant="danger" icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />} onClick={() => setConfirm('clear')}>
              Remove
            </Button>
          </div>
        </div>
      </Section>
      <ConfirmDialog
        open={confirm === 'reset'}
        onClose={() => setConfirm(null)}
        title="Reset demo workspace?"
        description="Demo applications, integrations and notifications return to their initial state. Applications you created will be deleted."
        confirmLabel="Reset workspace"
        onConfirm={async () => {
          await api.resetDemo()
          await reloadSettings()
          invalidate()
          toast('Demo workspace restored')
        }}
      />
      <ConfirmDialog
        open={confirm === 'clear'}
        onClose={() => setConfirm(null)}
        title="Remove all demo data?"
        description="Demo applications and their records are deleted and demo integrations are disconnected. You can restore them with Reset."
        confirmLabel="Remove demo data"
        onConfirm={async () => {
          await api.clearDemo()
          invalidate()
          toast('Demo data removed')
        }}
      />
    </div>
  )
}
