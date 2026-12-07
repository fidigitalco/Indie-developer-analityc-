import { toIsoDate } from './format'
import type { Preset } from './types'

export const PRESETS: { value: Exclude<Preset, 'custom'>; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
]

export const MAX_RANGE_DAYS = 731

/** Client-side mirror of backend period resolution, used for labels only. */
export function resolveRange(preset: Preset, start: string, end: string, today = new Date()): [string, string] {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const shift = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
  switch (preset) {
    case 'today':
      return [toIsoDate(t), toIsoDate(t)]
    case '7d':
      return [toIsoDate(shift(t, -6)), toIsoDate(t)]
    case '30d':
      return [toIsoDate(shift(t, -29)), toIsoDate(t)]
    case 'this_month':
      return [toIsoDate(new Date(t.getFullYear(), t.getMonth(), 1)), toIsoDate(t)]
    case 'last_month':
      return [toIsoDate(new Date(t.getFullYear(), t.getMonth() - 1, 1)), toIsoDate(new Date(t.getFullYear(), t.getMonth(), 0))]
    default:
      return [start, end]
  }
}

export function presetLabel(preset: Preset) {
  return PRESETS.find((p) => p.value === preset)?.label ?? 'Custom range'
}
