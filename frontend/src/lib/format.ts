import type { Currency, Granularity, KpiUnit } from './types'

// Currency metadata is served by the API; this fallback covers the first render.
const FALLBACK: Record<string, Pick<Currency, 'code' | 'minor_unit'>> = { USD: { code: 'USD', minor_unit: 2 } }
let registry: Record<string, Pick<Currency, 'code' | 'minor_unit'>> = FALLBACK

export function registerCurrencies(list: Currency[]) {
  registry = Object.fromEntries(list.map((c) => [c.code, c]))
}

function minorUnit(code: string) {
  return registry[code]?.minor_unit ?? FALLBACK[code]?.minor_unit ?? 2
}

export function toMajor(minor: number, currency = 'USD') {
  return minor / 10 ** minorUnit(currency)
}

export function formatMoney(minor: number | null | undefined, currency = 'USD', opts: { compact?: boolean; precise?: boolean } = {}) {
  if (minor === null || minor === undefined || Number.isNaN(minor)) return '—'
  const major = toMajor(minor, currency)
  const abs = Math.abs(major)
  if (opts.compact && abs >= 10_000) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(major)
  }
  const digits = opts.precise || (abs > 0 && abs < 10) ? minorUnit(currency) : 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(major)
}

export function formatNumber(n: number | null | undefined, opts: { compact?: boolean } = {}) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  if (opts.compact && Math.abs(n) >= 10_000) {
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n)
}

export function formatPercent(r: number | null | undefined, digits = 1) {
  if (r === null || r === undefined || Number.isNaN(r)) return '—'
  return `${(r * 100).toFixed(digits)}%`
}

export function formatChange(r: number | null | undefined, unit: KpiUnit = 'money') {
  if (r === null || r === undefined || Number.isNaN(r)) return '—'
  const sign = r > 0 ? '+' : r < 0 ? '−' : ''
  const v = Math.abs(r * 100).toFixed(1)
  return unit === 'percent' ? `${sign}${v} pts` : `${sign}${v}%`
}

export function formatKpi(value: number | null, unit: KpiUnit, currency: string, compact = false) {
  if (unit === 'money') return formatMoney(value, currency, { compact })
  if (unit === 'percent') return formatPercent(value)
  return formatNumber(value, { compact })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Parse an ISO date (YYYY-MM-DD) as a local calendar date, never shifting by timezone. */
export function parseDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function toIsoDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDate(iso: string, withYear = false) {
  const d = parseDate(iso)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${withYear ? `, ${d.getFullYear()}` : ''}`
}

export function formatBucket(iso: string, g: Granularity, long = false) {
  const d = parseDate(iso)
  if (g === 'month') return long ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : `${MONTHS[d.getMonth()]} ’${String(d.getFullYear()).slice(2)}`
  if (g === 'week') return long ? `Week of ${formatDate(iso, true)}` : formatDate(iso)
  return long ? formatDate(iso, true) : formatDate(iso)
}

export function formatRange(start: string, end: string) {
  if (start === end) return formatDate(start, true)
  const sameYear = start.slice(0, 4) === end.slice(0, 4)
  return `${formatDate(start, !sameYear)} – ${formatDate(end, true)}`
}

export function timeAgo(iso: string | null) {
  if (!iso) return 'Never'
  const then = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}`).getTime()
  const s = Math.max(0, Math.round((Date.now() - then) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return `${d} d ago`
}
