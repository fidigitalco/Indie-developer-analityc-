import { useWorkspace } from '@/context/WorkspaceContext'
import { formatChange, formatMoney, formatNumber, formatPercent } from '@/lib/format'
import type { AppNotification, Insight, InsightParam } from '@/lib/types'
import { useT } from './I18nProvider'

/** Localised title/body/metric for an insight, falling back to the API's English text. */
export function useInsightText(insight: Insight) {
  const { tx } = useT()
  const { currency } = useWorkspace()
  const tpl = insight.i18n
  if (!tpl) return { title: insight.title, body: insight.body, metricLabel: insight.metric_label, metricValue: insight.metric_value }
  const fmt = (p: InsightParam): string => {
    if (p.type === 'text') return String(p.value)
    const n = Number(p.value)
    switch (p.type) {
      case 'money':
        return formatMoney(n, currency)
      case 'percent':
        return formatPercent(n)
      case 'percent0':
        return formatPercent(n, 0)
      case 'change':
        return formatChange(n)
      default:
        return formatNumber(n)
    }
  }
  const params = Object.fromEntries(Object.entries(tpl.params).map(([k, v]) => [k, fmt(v)]))
  const title = tx(tpl.title, insight.title, params)
  // If any body key is missing, keep the English body intact rather than mixing languages.
  const parts = tpl.body.map((k) => tx(k, '', params))
  const body = parts.every(Boolean) ? parts.join(' ') : insight.body
  return {
    title,
    body,
    metricLabel: tpl.metric ? tx(tpl.metric, insight.metric_label ?? '') : insight.metric_label,
    metricValue: tpl.params.metric ? params.metric : insight.metric_value,
  }
}

/** Localised notification text; unknown templates keep the stored English text. */
export function useNotificationText() {
  const { tx } = useT()
  return (n: AppNotification) => {
    if (!n.template) return { title: n.title, body: n.body }
    const params = Object.fromEntries(
      Object.entries(n.params ?? {}).map(([k, v]) => [k, typeof v === 'number' ? formatNumber(v) : v]),
    )
    return {
      title: tx(`notif.${n.template}.title`, n.title, params),
      body: tx(`notif.${n.template}.body`, n.body, params),
    }
  }
}
