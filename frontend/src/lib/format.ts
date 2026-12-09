import type { Currency, Granularity, KpiUnit } from './types'

// Formatting follows the active UI language (set by I18nProvider) and the workspace currency.
let locale = 'en-US'
let weekOf = 'Week of {date}'
let justNow = 'just now'

let namedMonths = true

export function setFormatLocale(l: string) {
  locale = l
  // Some browsers ship without month names for a few locales (they print "M11"); use numeric dates there.
  namedMonths = !/M\d/.test(new Intl.DateTimeFormat(l, { month: 'short', day: 'numeric' }).format(new Date(2026, 10, 9)))
}

const pad2 = (n: number) => String(n).padStart(2, '0')
function numericDate(d: Date, withYear: boolean) {
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}${withYear ? `.${d.getFullYear()}` : ''}`
}
export function setFormatStrings(s: { weekOf: string; justNow: string }) {
  weekOf = s.weekOf
  justNow = s.justNow
}
export function getFormatLocale() {
  return locale
}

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
    return new Intl.NumberFormat(locale, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(major)
  }
  const digits = opts.precise || (abs > 0 && abs < 10) ? minorUnit(currency) : 0
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(major)
}

export function formatNumber(n: number | null | undefined, opts: { compact?: boolean } = {}) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  if (opts.compact && Math.abs(n) >= 10_000) {
    return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n)
  }
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n)
}

export function formatPercent(r: number | null | undefined, digits = 1) {
  if (r === null || r === undefined || Number.isNaN(r)) return '—'
  return new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(r)
}

export function formatChange(r: number | null | undefined, unit: KpiUnit = 'money') {
  if (r === null || r === undefined || Number.isNaN(r)) return '—'
  const sign = r > 0 ? '+' : r < 0 ? '−' : ''
  if (unit === 'percent') {
    const pts = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(r * 100))
    return `${sign}${pts} pp`
  }
  return `${sign}${formatPercent(Math.abs(r))}`
}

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
  if (!namedMonths) return numericDate(parseDate(iso), withYear)
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}) }).format(parseDate(iso))
}

export function formatBucket(iso: string, g: Granularity, long = false) {
  const d = parseDate(iso)
  if (g === 'month' && !namedMonths) return `${pad2(d.getMonth() + 1)}.${long ? d.getFullYear() : String(d.getFullYear()).slice(2)}`
  if (g === 'month') return new Intl.DateTimeFormat(locale, { month: 'short', year: long ? 'numeric' : '2-digit' }).format(d)
  if (g === 'week' && long) return weekOf.replace('{date}', formatDate(iso, true))
  return formatDate(iso, long)
}

export function formatRange(start: string, end: string) {
  if (start === end) return formatDate(start, true)
  if (!namedMonths) return `${formatDate(start, true)} – ${formatDate(end, true)}`
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' })
  return fmt.formatRange(parseDate(start), parseDate(end))
}

export function formatDateTime(iso: string) {
  const d = new Date(iso)
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(d)
  if (!namedMonths) return `${numericDate(d, true)} ${time}`
  return `${new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(d)}, ${time}`
}

export function timeAgo(iso: string | null) {
  if (!iso) return '—'
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return justNow
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  const m = Math.round(s / 60)
  if (m < 60) return rtf.format(-m, 'minute')
  const h = Math.round(m / 60)
  if (h < 24) return rtf.format(-h, 'hour')
  return rtf.format(-Math.round(h / 24), 'day')
}

export function formatKpi(value: number | null | undefined, unit: string, currency: string, compact = false) {
  if (unit === 'money') return formatMoney(value, currency, { compact })
  if (unit === 'percent') return formatPercent(value)
  return formatNumber(value, { compact })
}
