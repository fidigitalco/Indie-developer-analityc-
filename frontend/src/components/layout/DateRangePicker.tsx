import { clsx } from 'clsx'
import { CalendarDays, Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Popover } from '@/components/ui/Popover'
import { useFilters } from '@/context/FiltersContext'
import { formatRange, toIsoDate } from '@/lib/format'
import { MAX_RANGE_DAYS, PRESETS, presetLabel, resolveRange } from '@/lib/period'

export function DateRangePicker() {
  const { preset, start, end, setPreset, setCustomRange } = useFilters()
  const [range0, range1] = resolveRange(preset, start, end)

  return (
    <Popover
      align="right"
      className="w-[min(300px,calc(100vw-2rem))]"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="inline-flex h-8 items-center gap-2 rounded-md border border-border-strong bg-surface-2 px-2.5 text-[13px] text-fg hover:bg-surface-3"
        >
          <CalendarDays className="h-3.5 w-3.5 text-subtle" aria-hidden />
          <span className="font-medium">{presetLabel(preset)}</span>
          <span className="hidden text-subtle sm:inline">{formatRange(range0, range1)}</span>
          <ChevronDown className="h-3.5 w-3.5 text-subtle" aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <div role="dialog" aria-label="Select date range" className="p-1.5">
          <ul className="space-y-px">
            {PRESETS.map((p) => (
              <li key={p.value}>
                <button
                  type="button"
                  onClick={() => {
                    setPreset(p.value)
                    close()
                  }}
                  className={clsx(
                    'flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2',
                    preset === p.value ? 'text-fg' : 'text-muted',
                  )}
                >
                  {p.label}
                  {preset === p.value && <Check className="h-3.5 w-3.5 text-accent" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
          <CustomRange
            initialStart={range0}
            initialEnd={range1}
            active={preset === 'custom'}
            onApply={(s, e) => {
              setCustomRange(s, e)
              close()
            }}
          />
        </div>
      )}
    </Popover>
  )
}

function CustomRange({
  initialStart,
  initialEnd,
  active,
  onApply,
}: {
  initialStart: string
  initialEnd: string
  active: boolean
  onApply: (s: string, e: string) => void
}) {
  const [s, setS] = useState(initialStart)
  const [e, setE] = useState(initialEnd)
  const today = toIsoDate(new Date())
  let error: string | null = null
  if (!s || !e) error = 'Choose both dates.'
  else if (s > e) error = 'Start date must be before end date.'
  else if ((new Date(e).getTime() - new Date(s).getTime()) / 86_400_000 + 1 > MAX_RANGE_DAYS)
    error = `Range cannot exceed ${MAX_RANGE_DAYS} days.`

  return (
    <div className="mt-1.5 border-t border-border px-1.5 pb-1 pt-2.5">
      <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted">
        Custom range {active && <Check className="h-3.5 w-3.5 text-accent" aria-hidden />}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-2xs text-subtle">
          Start
          <Input type="date" value={s} max={today} onChange={(ev) => setS(ev.target.value)} className="h-7 px-2 text-xs" />
        </label>
        <label className="space-y-1 text-2xs text-subtle">
          End
          <Input type="date" value={e} max={today} onChange={(ev) => setE(ev.target.value)} className="h-7 px-2 text-xs" />
        </label>
      </div>
      {error && s && e && <p className="mt-1.5 text-2xs text-neg">{error}</p>}
      <Button variant="primary" size="sm" className="mt-2.5 w-full" disabled={!!error} onClick={() => onApply(s, e)}>
        Apply range
      </Button>
    </div>
  )
}
