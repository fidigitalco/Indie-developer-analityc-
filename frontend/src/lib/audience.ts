import { useWorkspace } from '@/context/WorkspaceContext'
import type { BreakdownItem, ProFeature } from '@/lib/types'

export const PRO_FEATURES: ProFeature[] = ['users', 'premium', 'sources', 'feedback', 'crashes', 'logs', 'push']

export function useHasFeature(feature: ProFeature): boolean | undefined {
  const { settings } = useWorkspace()
  return settings?.plan ? settings.plan.features.includes(feature) : undefined
}

/** Regional-indicator flag for a two-letter country code ('' when unknown). */
export function flag(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return ''
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

export function countryName(code: string, locale: string): string {
  if (!code) return ''
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

const PLATFORM_LABEL: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' }

export function platformLabel(p: string, unknown: string): string {
  return PLATFORM_LABEL[p] ?? unknown
}

/** BarList rows from {key, count} pairs. */
export function toBreakdown(rows: { key: string; value: number; label?: string }[]): BreakdownItem[] {
  const total = rows.reduce((s, r) => s + r.value, 0)
  return rows.map((r) => ({
    key: r.key || '—',
    label: r.label ?? (r.key || '—'),
    value: r.value,
    previous: null,
    share: total ? r.value / total : null,
    extra: {},
  }))
}

const PROVIDER_LABEL: Record<string, string> = {
  google: 'Google',
  apple: 'Apple',
  email: 'Email',
  facebook: 'Facebook',
  github: 'GitHub',
  anonymous: 'Anonymous',
}

export function providerLabel(key: string | null | undefined, unknown = '—'): string {
  if (!key) return unknown
  return PROVIDER_LABEL[key.toLowerCase()] ?? key
}
