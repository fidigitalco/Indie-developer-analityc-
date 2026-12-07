import { PLATFORMS } from '@/lib/catalog'

export function PlatformTags({ platforms }: { platforms: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {platforms.map((p) => (
        <span key={p} className="rounded border border-border-strong bg-surface-2 px-1.5 py-px text-2xs text-muted">
          {PLATFORMS.find((x) => x.value === p)?.label ?? p}
        </span>
      ))}
    </span>
  )
}
