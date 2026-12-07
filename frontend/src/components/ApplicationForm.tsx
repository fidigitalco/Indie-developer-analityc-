import { clsx } from 'clsx'
import { Check } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { APP_COLORS, APP_ICONS, AppIcon } from '@/components/ui/AppIcon'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { CATEGORIES, PLATFORMS } from '@/lib/catalog'
import type { Application, ApplicationInput, Platform } from '@/lib/types'


const empty: ApplicationInput = { name: '', icon: 'box', color: APP_COLORS[0], platforms: ['ios'], category: 'Productivity', bundle_id: null }

export function ApplicationFormModal({
  open,
  onClose,
  app,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  app?: Application | null
  onSaved: (a: Application) => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={app ? `Edit ${app.name}` : 'Add application'}
      description={
        app
          ? 'Update how this application appears across DevPulse.'
          : 'Applications you add start without data. Analytics appear once a live integration reports for them.'
      }
    >
      {/* Remount the form for each opening so it starts from the right values. */}
      {open && <AppForm app={app} onCancel={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

function AppForm({ app, onCancel, onSaved }: { app?: Application | null; onCancel: () => void; onSaved: (a: Application) => void }) {
  const [v, setV] = useState<ApplicationInput>(
    app ? { name: app.name, icon: app.icon, color: app.color, platforms: app.platforms, category: app.category, bundle_id: app.bundle_id } : empty,
  )
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const errors = {
    name: !v.name.trim() ? 'Name is required.' : v.name.length > 80 ? 'Keep it under 80 characters.' : null,
    platforms: v.platforms.length === 0 ? 'Choose at least one platform.' : null,
  }
  const invalid = Object.values(errors).some(Boolean)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (invalid) return
    setSaving(true)
    setServerError(null)
    const body = { ...v, name: v.name.trim(), bundle_id: v.bundle_id?.trim() || null }
    try {
      const saved = app ? await api.updateApplication(app.id, body) : await api.createApplication(body)
      onSaved(saved)
    } catch (err) {
      setServerError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const togglePlatform = (p: Platform) =>
    setV((s) => ({ ...s, platforms: s.platforms.includes(p) ? s.platforms.filter((x) => x !== p) : [...s.platforms, p] }))

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="flex items-center gap-3 rounded-md border border-border bg-surface-2 p-3">
        <AppIcon icon={v.icon} color={v.color} size="lg" />
        <div className="min-w-0">
          <div className="truncate text-[13px] font-medium">{v.name.trim() || 'Untitled app'}</div>
          <div className="text-xs text-subtle">
            {v.category} · {v.platforms.map((p) => PLATFORMS.find((x) => x.value === p)?.label).join(', ') || 'No platform'}
          </div>
        </div>
      </div>

      <Field label="App name" htmlFor="app-name" error={touched ? errors.name : null}>
        <Input
          id="app-name"
          data-autofocus
          value={v.name}
          maxLength={80}
          placeholder="e.g. Habit Garden"
          onChange={(e) => setV({ ...v, name: e.target.value })}
          aria-invalid={touched && !!errors.name}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">Platforms</legend>
        <div className="flex flex-wrap gap-1.5">
          {PLATFORMS.map((p) => {
            const on = v.platforms.includes(p.value)
            return (
              <button
                key={p.value}
                type="button"
                aria-pressed={on}
                onClick={() => togglePlatform(p.value)}
                className={clsx(
                  'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors',
                  on ? 'border-accent/50 bg-accent/10 text-fg' : 'border-border-strong text-muted hover:text-fg',
                )}
              >
                {on && <Check className="h-3 w-3 text-accent" aria-hidden />}
                {p.label}
              </button>
            )
          })}
        </div>
        {touched && errors.platforms && <p className="mt-1.5 text-xs text-neg">{errors.platforms}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="app-category">
          <Select id="app-category" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>
            {[...new Set([...CATEGORIES, v.category])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Bundle / package ID" htmlFor="app-bundle" hint="Optional. Used to match store reports later.">
          <Input
            id="app-bundle"
            value={v.bundle_id ?? ''}
            maxLength={160}
            placeholder="com.example.app"
            onChange={(e) => setV({ ...v, bundle_id: e.target.value })}
          />
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">Icon</legend>
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(APP_ICONS).map((key) => (
            <button
              key={key}
              type="button"
              aria-label={`Icon ${key}`}
              aria-pressed={v.icon === key}
              onClick={() => setV({ ...v, icon: key })}
              className={clsx('rounded-md p-0.5 ring-offset-2 ring-offset-surface', v.icon === key ? 'ring-2 ring-accent' : 'hover:opacity-80')}
            >
              <AppIcon icon={key} color={v.color} />
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">Color</legend>
        <div className="flex flex-wrap gap-2">
          {APP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              aria-pressed={v.color === c}
              onClick={() => setV({ ...v, color: c })}
              className={clsx('h-6 w-6 rounded-full ring-offset-2 ring-offset-surface', v.color === c && 'ring-2 ring-fg/70')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>

      {serverError && (
        <p role="alert" className="rounded-md border border-neg/30 bg-neg/10 px-3 py-2 text-xs text-neg">
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {app ? 'Save changes' : 'Add application'}
        </Button>
      </div>
    </form>
  )
}
