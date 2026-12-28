import { useState, type ReactNode } from 'react'
import {
  AppWindow,
  Check,
  CircleDot,
  Copy,
  ExternalLink,
  Globe,
  Info,
  MessagesSquare,
  Star,
} from 'lucide-react'
import {
  entryWarning,
  hasAdultSections,
  kindLabel,
  type IndexEntry,
} from '#/lib/atlas'
import { initialsFor } from '#/lib/format'
import { usePreview } from '#/lib/previews'

export const PLATES: Record<string, { from: string; to: string }> = {
  App: { from: '#234766', to: '#3b6f95' },
  Site: { from: '#1f5048', to: '#32786a' },
  Room: { from: '#1a2f4a', to: '#31547e' },
  External: { from: '#3a3e4a', to: '#5b6170' },
  default: { from: '#5e4a28', to: '#846b3b' },
}

export function plateFor(kind: string): { from: string; to: string } {
  return PLATES[kind] ?? PLATES.default
}

export function KindIcon({ kind, className }: { kind: string; className?: string }) {
  const k = kind.toLowerCase()
  if (k === 'app') return <AppWindow className={className} aria-hidden />
  if (k === 'site') return <Globe className={className} aria-hidden />
  if (k === 'room') return <MessagesSquare className={className} aria-hidden />
  if (k === 'external' || k === 'web') return <ExternalLink className={className} aria-hidden />
  return <CircleDot className={className} aria-hidden />
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[3px] border border-rule bg-paper-2 px-1 font-mono text-[10px] text-ink-mid">
      {children}
    </kbd>
  )
}

export function KindBadge({ kind }: { kind: string }) {
  return (
    <span className="font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-mid">
      {kindLabel(kind)}
    </span>
  )
}

export function AdultBadge({ entry }: { entry: IndexEntry }) {
  if (!hasAdultSections(entry)) return null
  return (
    <span
      className="inline-flex items-center rounded-[4px] border border-rule bg-paper-2 px-1.5 py-0.5 text-[10px] font-medium text-ink-mid"
      title="There are adult sections inside this listing"
    >
      Adult sections
    </span>
  )
}

export function VerifiedBadge({ entry }: { entry: IndexEntry }) {
  const v = entry.verified
  if (!v) return null
  if (v.status === 'live') {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-medium text-good"
        title="The crawler last confirmed this entry still describes the resource"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-good" />
        Live
      </span>
    )
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] font-medium text-warn"
      title="The crawler could not reach this resource on its last check (not a takedown)"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-warn" />
      {v.status === 'unreachable' ? 'Unreachable' : v.status}
    </span>
  )
}

export function PublisherNoticeBar({
  entry,
  className = '',
}: {
  entry: IndexEntry
  className?: string
}) {
  const notice = entryWarning(entry)
  if (!notice) return null
  return (
    <div
      role="note"
      aria-label={`${notice.title} — ${notice.detail}`}
      className={`flex items-center gap-3 border-y border-notice-rule bg-notice-bg px-4 py-3 text-notice-ink ${className}`}
    >
      <Info className="h-[18px] w-[18px] shrink-0" aria-hidden />
      <div className="min-w-0 leading-snug">
        <div className="text-[14px] font-semibold sm:text-[15px]">{notice.title}</div>
        <div className="text-[12.5px] font-medium opacity-90">{notice.detail}</div>
      </div>
    </div>
  )
}

export function TagPill({
  tag,
  onClick,
  active,
  count,
  onRemove,
}: {
  tag: string
  onClick?: () => void
  active?: boolean
  count?: number
  onRemove?: () => void
}) {
  const base =
    'inline-flex max-w-full items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[11px] leading-4 transition-colors'
  const tone = active
    ? 'border-accent bg-accent-soft text-accent-deep'
    : 'border-rule bg-transparent text-ink-mid hover:border-ink-mid hover:text-ink'
  if (onClick || onRemove) {
    return (
      <span className={`${base} ${tone}`}>
        <button
          type="button"
          onClick={onClick ?? onRemove}
          className="max-w-full truncate cursor-pointer"
          title={tag}
        >
          {tag}
          {count !== undefined ? <span className="ml-1 opacity-60">{count}</span> : null}
        </button>
        {onRemove && onClick ? (
          <button
            type="button"
            onClick={onRemove}
            className="ml-0.5 cursor-pointer opacity-60 hover:opacity-100"
            aria-label={`Remove ${tag}`}
          >
            ×
          </button>
        ) : null}
      </span>
    )
  }
  return (
    <span className={`${base} ${tone}`} title={tag}>
      {tag}
    </span>
  )
}

export function CoverPlate({
  entry,
  appName,
  className = '',
  showIcon = true,
}: {
  entry: IndexEntry
  appName?: string
  className?: string
  showIcon?: boolean
}) {
  const plate = plateFor(entry.kind)
  const preview = usePreview(entry)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showPreview = preview !== null && failedSrc !== preview
  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden border-b border-rule text-[#f1ecdf] ${className}`}
      style={{ background: `linear-gradient(135deg, ${plate.from}, ${plate.to})` }}
    >
      {showPreview ? (
        <img
          src={preview}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(preview)}
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
      ) : (
        <>
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                'radial-gradient(circle at 20% 20%, rgba(255,255,255,.28) 0, transparent 42%), repeating-linear-gradient(45deg, rgba(255,255,255,.06) 0 1px, transparent 1px 12px)',
            }}
          />
          {showIcon ? (
            <div className="relative flex flex-col items-center gap-1.5">
              <KindIcon kind={entry.kind} className="h-8 w-8 opacity-90" />
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] opacity-70">
                {initialsFor(entry)}
              </span>
            </div>
          ) : null}
        </>
      )}
      <span className="absolute left-2.5 top-2 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f1ecdf]/80">
        {kindLabel(entry.kind)}
      </span>
      {appName ? (
        <span className="absolute right-2.5 top-2 rounded-[3px] bg-black/25 px-1.5 py-0.5 text-[10px] font-medium text-[#f1ecdf]/90">
          on {appName}
        </span>
      ) : null}
      {entry.featured ? (
        <span
          className="absolute bottom-2 left-2.5 inline-flex items-center gap-1 rounded-[3px] bg-black/25 px-1.5 py-0.5 text-[10px] font-medium text-[#f1ecdf]"
          title="Featured entry"
        >
          <Star className="h-3 w-3 fill-current" aria-hidden /> Featured
        </span>
      ) : null}
      {hasAdultSections(entry) ? (
        <span className="absolute bottom-2 right-2.5 rounded-[3px] bg-black/30 px-1.5 py-0.5 text-[10px] text-[#f1ecdf]">
          Adult sections
        </span>
      ) : null}
    </div>
  )
}

export function CopyButton({
  value,
  label = 'Copy',
  className = '',
}: {
  value: string
  label?: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
        } catch {
          // Clipboard can be blocked inside a sandboxed container.
        }
        setCopied(true)
        setTimeout(() => setCopied(false), 1400)
      }}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-rule bg-paper-2 px-1.5 py-0.5 text-[11px] text-ink-mid transition hover:border-ink-mid hover:text-ink ${className}`}
      title={label}
    >
      {copied ? <Check className="h-3 w-3" aria-hidden /> : <Copy className="h-3 w-3" aria-hidden />}
      {copied ? 'Copied' : label}
    </button>
  )
}

export function StatusDot({
  tone,
  pulse,
}: {
  tone: 'good' | 'warn' | 'accent' | 'faint'
  pulse?: boolean
}) {
  const colors: Record<string, string> = {
    good: 'bg-good',
    warn: 'bg-warn',
    accent: 'bg-accent',
    faint: 'bg-ink-faint',
  }
  return (
    <span
      className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${colors[tone]} ${pulse ? 'animate-pulse-dot' : ''}`}
    />
  )
}

export function SectionHeading({
  title,
  eyebrow,
  action,
}: {
  title: string
  eyebrow?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <div className="font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            {eyebrow}
          </div>
        ) : null}
        <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">{title}</h2>
      </div>
      {action}
    </div>
  )
}
