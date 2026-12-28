import { Link } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Star,
} from 'lucide-react'
import {
  isExternalLocator,
  resolveLocator,
  type AppRecord,
  type IndexEntry,
} from '#/lib/atlas'
import { navigateSameTab } from '#/lib/clicks'
import { formatDate, relativeTime, snippetFor } from '#/lib/format'
import { highlightSegments } from '#/lib/search'
import { useClicks, usePreferences } from '#/lib/store'
import {
  AdultBadge,
  CoverPlate,
  KindBadge,
  PublisherNoticeBar,
  TagPill,
  VerifiedBadge,
} from './ui'

function Highlighted({ text, query }: { text: string; query?: string }) {
  if (!query?.trim()) return <>{text}</>
  const segments = highlightSegments(text, query)
  return (
    <>
      {segments.map((seg, i) =>
        seg.hit ? (
          <mark key={i} className="rounded-[2px] bg-accent-soft px-0.5 text-ink">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  )
}

function SavedButton({ id, className = '' }: { id: string; className?: string }) {
  const { saved, toggleSaved } = usePreferences()
  const isSaved = saved.has(id)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        toggleSaved(id)
      }}
      aria-label={isSaved ? 'Remove from saved' : 'Save entry'}
      aria-pressed={isSaved}
      title={isSaved ? 'Saved — click to remove' : 'Save for later'}
      className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[4px] border border-rule bg-paper-2 text-ink-mid transition hover:border-ink-mid hover:text-ink ${isSaved ? 'border-accent text-accent-deep' : ''} ${className}`}
    >
      {isSaved ? (
        <BookmarkCheck className="h-3.5 w-3.5" aria-hidden />
      ) : (
        <Bookmark className="h-3.5 w-3.5" aria-hidden />
      )}
    </button>
  )
}

export function OpenLink({
  entry,
  apps,
  className = '',
}: {
  entry: IndexEntry
  apps: Record<string, AppRecord>
  className?: string
}) {
  const href = resolveLocator(entry.locator, apps)
  const { counts, recordClick } = useClicks()
  if (!href) {
    return (
      <span
        className={`inline-flex cursor-default items-center gap-1 rounded-[5px] border border-dashed border-rule px-2.5 py-1 text-xs text-ink-faint ${className}`}
        title="This app is not in the Atlas registry yet"
      >
        Unavailable
      </span>
    )
  }
  const external = isExternalLocator(entry.locator)
  const count = counts ? (counts.get(entry.subject_id) ?? 0) : undefined
  return (
    <span className="inline-flex items-center gap-1.5">
      <a
        data-freenet-no-intercept
        href={href}
        target={external ? '_blank' : '_self'}
        rel={external ? 'noopener noreferrer' : undefined}
        onClick={(e) => {
          e.stopPropagation()
          if (external || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
            void recordClick(entry.subject_id)
            return
          }
          e.preventDefault()
          void recordClick(entry.subject_id).then(() => navigateSameTab(href))
        }}
        className={`inline-flex items-center gap-1 rounded-[5px] border border-rule bg-card px-2.5 py-1 text-xs font-medium text-ink transition hover:border-ink-mid hover:bg-paper-2 ${className}`}
      >
        Open
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
      </a>
      {count !== undefined ? (
        <span
          className="whitespace-nowrap font-mono text-[10px] text-ink-faint"
          title="Times opened from Better Atlas"
        >
          {count} {count === 1 ? 'open' : 'opens'}
        </span>
      ) : null}
    </span>
  )
}

function appNameFor(entry: IndexEntry, apps: Record<string, AppRecord>): string | undefined {
  if ('AppResource' in entry.locator) {
    const slug = entry.locator.AppResource.app
    return apps[slug]?.name ?? slug
  }
  return undefined
}

export function EntryCardGrid({
  entry,
  apps,
  query,
}: {
  entry: IndexEntry
  apps: Record<string, AppRecord>
  query?: string
}) {
  const appName = appNameFor(entry, apps)
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[3px] border border-rule bg-card transition duration-150 hover:-translate-y-0.5 hover:border-ink-mid hover:bg-card-hover hover:shadow-[3px_3px_0_var(--rule-soft)]">
      <Link data-freenet-no-intercept
        to="/entry/$id"
        params={{ id: entry.subject_id }}
        className="flex flex-1 flex-col text-ink no-underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
      >
        <CoverPlate entry={entry} appName={appName} className="h-[104px]" />
        <PublisherNoticeBar entry={entry} />
        <div className="flex flex-1 flex-col p-4 pb-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <KindBadge kind={entry.kind} />
            {entry.class?.volatility === 'feed' ? (
              <span className="text-[10px] text-ink-faint">live feed</span>
            ) : null}
          </div>
          <h3 className="mb-1.5 font-display text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink">
            <Highlighted text={entry.title} query={query} />
          </h3>
          <p className="line-clamp-3 text-[13.5px] leading-relaxed text-ink-mid">
            <Highlighted text={snippetFor(entry)} query={query} />
          </p>
          {entry.tags.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1">
              {entry.tags.slice(0, 4).map((tag) => (
                <TagPill key={tag} tag={tag} />
              ))}
              {entry.tags.length > 4 ? (
                <span className="px-1 text-[11px] text-ink-faint">+{entry.tags.length - 4}</span>
              ) : null}
            </div>
          ) : null}
        </div>
      </Link>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-rule-soft px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2 text-[11px] text-ink-faint">
          <span
            className="inline-flex items-center gap-1 whitespace-nowrap"
            title={formatDate(entry.added_at)}
          >
            <Calendar className="h-3 w-3" aria-hidden />
            {relativeTime(entry.added_at)}
          </span>
          {entry.verified?.status === 'live' ? <VerifiedBadge entry={entry} /> : null}
          {entry.verified?.status === 'unreachable' ? <VerifiedBadge entry={entry} /> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <SavedButton id={entry.subject_id} />
          <OpenLink entry={entry} apps={apps} />
        </div>
      </div>
    </article>
  )
}

export function EntryCardList({
  entry,
  apps,
  query,
}: {
  entry: IndexEntry
  apps: Record<string, AppRecord>
  query?: string
}) {
  const appName = appNameFor(entry, apps)
  return (
    <article className="group flex items-stretch gap-0 overflow-hidden rounded-[3px] border border-rule bg-card transition hover:border-ink-mid hover:bg-card-hover">
      <Link data-freenet-no-intercept
        to="/entry/$id"
        params={{ id: entry.subject_id }}
        className="flex min-w-0 flex-1 items-center gap-4 p-3 text-ink no-underline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
      >
        <CoverPlate
          entry={entry}
          appName={appName}
          className="h-[74px] w-[92px] shrink-0 rounded-[2px] border"
          showIcon
        />
        <div className="min-w-0 flex-1">
          <PublisherNoticeBar entry={entry} className="mb-2 rounded-[2px]" />
          <div className="mb-0.5 flex flex-wrap items-center gap-2">
            <KindBadge kind={entry.kind} />
            {appName ? <span className="text-[10px] text-ink-faint">on {appName}</span> : null}
            {entry.featured ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-warn">
                <Star className="h-3 w-3 fill-current" aria-hidden /> Featured
              </span>
            ) : null}
            <AdultBadge entry={entry} />
          </div>
          <h3 className="truncate font-display text-[16px] font-semibold tracking-[-0.01em] text-ink">
            <Highlighted text={entry.title} query={query} />
          </h3>
          <p className="line-clamp-2 text-[13px] leading-relaxed text-ink-mid">
            <Highlighted text={snippetFor(entry)} query={query} />
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {entry.tags.slice(0, 5).map((tag) => (
              <TagPill key={tag} tag={tag} />
            ))}
          </div>
        </div>
      </Link>
      <div className="flex shrink-0 flex-col items-end justify-between gap-2 border-l border-rule-soft p-3">
        <SavedButton id={entry.subject_id} />
        <div className="flex flex-col items-end gap-1">
          <OpenLink entry={entry} apps={apps} />
          <span className="whitespace-nowrap text-[10px] text-ink-faint" title={formatDate(entry.added_at)}>
            {relativeTime(entry.added_at)}
          </span>
        </div>
      </div>
    </article>
  )
}

export function FeaturedCard({
  entry,
  apps,
}: {
  entry: IndexEntry
  apps: Record<string, AppRecord>
}) {
  const appName = appNameFor(entry, apps)
  return (
    <article className="grid overflow-hidden rounded-[3px] border border-rule bg-card md:grid-cols-[1.05fr_1fr]">
      <Link data-freenet-no-intercept
        to="/entry/$id"
        params={{ id: entry.subject_id }}
        className="block border-b border-rule text-ink no-underline md:border-b-0 md:border-r"
      >
        <CoverPlate entry={entry} appName={appName} className="h-full min-h-[190px]" />
      </Link>
      <div className="flex flex-col p-5">
        <PublisherNoticeBar entry={entry} className="mb-3 rounded-[2px]" />
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-[3px] bg-accent-soft px-1.5 py-0.5 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-accent-deep">
            <Star className="h-3 w-3 fill-current" aria-hidden /> Featured
          </span>
          <KindBadge kind={entry.kind} />
          {appName ? <span className="text-[11px] text-ink-faint">on {appName}</span> : null}
        </div>
        <Link data-freenet-no-intercept
          to="/entry/$id"
          params={{ id: entry.subject_id }}
          className="no-underline"
        >
          <h3 className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink hover:text-accent-deep">
            {entry.title}
          </h3>
        </Link>
        <p className="mt-2 line-clamp-3 text-[14px] leading-relaxed text-ink-mid">
          {snippetFor(entry)}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {entry.tags.slice(0, 5).map((tag) => (
            <TagPill key={tag} tag={tag} />
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-[11px] text-ink-faint">
            {formatDate(entry.added_at)} · {entry.kind}
          </span>
          <div className="flex items-center gap-1.5">
            <SavedButton id={entry.subject_id} />
            <OpenLink entry={entry} apps={apps} className="px-3 py-1.5 text-sm" />
          </div>
        </div>
      </div>
    </article>
  )
}
