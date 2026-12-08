import { clsx } from 'clsx'
import { Check } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { APP_COLORS, APP_ICONS, AppIcon } from '@/components/ui/AppIcon'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useT } from '@/i18n/I18nProvider'
import { api, ApiError } from '@/lib/api'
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
  const { t } = useT()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={app ? t('form.editTitle', { name: app.name }) : t('form.addTitle')}
      description={
        app ? t('form.editDesc') : t('form.addDesc')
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
  const { t, tx } = useT()
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const errors = {
    name: !v.name.trim() ? t('form.nameRequired') : v.name.length > 80 ? t('form.nameTooLong') : null,
    platforms: v.platforms.length === 0 ? t('form.platformRequired') : null,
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
      const status = err instanceof ApiError ? err.status : -1
      setServerError(status === 409 ? t('apps.duplicate') : status === 0 ? t('common.unreachable') : (err as Error).message)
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
          <div className="truncate text-[13px] font-medium">{v.name.trim() || t('form.untitled')}</div>
          <div className="text-xs text-subtle">
            {tx(`category.${v.category}`, v.category)} · {v.platforms.map((p) => PLATFORMS.find((x) => x.value === p)?.label).join(', ') || t('form.noPlatform')}
          </div>
        </div>
      </div>

      <Field label={t('form.name')} htmlFor="app-name" error={touched ? errors.name : null}>
        <Input
          id="app-name"
          data-autofocus
          value={v.name}
          maxLength={80}
          placeholder={t('form.namePlaceholder')}
          onChange={(e) => setV({ ...v, name: e.target.value })}
          aria-invalid={touched && !!errors.name}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-muted">{t('form.platforms')}</legend>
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
        <Field label={t('form.category')} htmlFor="app-category">
          <Select id="app-category" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>
            {[...new Set([...CATEGORIES, v.category])].map((c) => (
              <option key={c} value={c}>
                {tx(`category.${c}`, c)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('apps.bundle')} htmlFor="app-bundle" hint={t('form.bundleHint')}>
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
        <legend className="mb-1.5 text-xs font-medium text-muted">{t('form.icon')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {Object.keys(APP_ICONS).map((key) => (
            <button
              key={key}
              type="button"
              aria-label={t('form.iconLabel', { name: key })}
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
        <legend className="mb-1.5 text-xs font-medium text-muted">{t('form.color')}</legend>
        <div className="flex flex-wrap gap-2">
          {APP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={t('form.colorLabel', { name: c })}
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
        <Button onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" variant="primary" loading={saving}>
          {app ? t('form.saveChanges') : t('form.addTitle')}
        </Button>
      </div>
    </form>
  )
}
