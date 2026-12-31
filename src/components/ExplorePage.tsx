import { useMemo, useRef } from 'react'
import {
  ArrowRight,
  Filter,
  Grid2X2,
  List,
  RefreshCw,
  SearchX,
  Sparkles,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { EntryCardGrid, EntryCardList, FeaturedCard } from '#/components/EntryCard'
import { StatusDot } from '#/components/ui'
import { useExploreNav } from '#/components/useExploreNav'
import { kindLabel, passesSafeSearch } from '#/lib/atlas'
import { collectionBySlug, collectionMatches } from '#/lib/collections'
import { joinTags, splitTags, type HomeSearch } from '#/lib/route-search'
import {
  SORT_OPTIONS,
  filterEntries,
  tagCounts,
  type SortKey,
} from '#/lib/search'
import { useAtlas, usePreferences } from '#/lib/store'

const PAGE_SIZE = 48

/** Explore page shared by every Explore route; all state comes from the URL via `search`. */
export function ExplorePage({ search }: { search: HomeSearch }) {
  const go = useExploreNav()
  const { snapshot, status, statusDetail, refreshing, refresh } = useAtlas()
  const { safeSearch, setSafeSearch, saved } = usePreferences()
  const gridTopRef = useRef<HTMLDivElement>(null)

  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}
  const tombstoneCount = snapshot?.tombstones ?? 0

  const q = search.q ?? ''
  const tags = useMemo(() => splitTags(search.tags), [search.tags])
  const kind = search.kind ?? 'all'
  const app = search.app ?? ''
  const collection = collectionBySlug(search.collection)
  const scopedEntries = useMemo(
    () => (collection ? entries.filter((entry) => collectionMatches(collection, entry)) : entries),
    [entries, collection],
  )
  const featuredOnly = search.featured === '1'
  const liveOnly = search.live === '1'
  const adultOnly = search.adult === '1'
  const sort: SortKey =
    SORT_OPTIONS.some((o) => o.value === search.sort) && search.sort
      ? (search.sort as SortKey)
      : 'relevance'
  const view = search.view === 'list' ? 'list' : 'grid'

  const visible = Math.max(PAGE_SIZE, Number.parseInt(search.show ?? '', 10) || PAGE_SIZE)

  // Changing any filter starts back at the first page.
  const update = (patch: Partial<HomeSearch>, replace = false) => {
    go({ ...search, show: undefined, ...patch }, { replace })
  }

  const clearAll = () => go({})

  const toggleTag = (tag: string) => {
    const t = tag.toLowerCase()
    const next = tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]
    update({ tags: joinTags(next) })
  }

  const filtered = useMemo(
    () =>
      filterEntries(scopedEntries, {
        query: q,
        kind,
        tags,
        app,
        featuredOnly,
        savedOnly: false,
        liveOnly,
        adultOnly,
        safeSearch,
        saved,
        sort,
      }),
    [scopedEntries, q, kind, tags, app, featuredOnly, liveOnly, adultOnly, safeSearch, saved, sort],
  )

  const featured = useMemo(
    () =>
      entries
        .filter((e) => e.featured && passesSafeSearch(e, safeSearch))
        .sort((a, b) => b.added_at - a.added_at),
    [entries, safeSearch],
  )

  const hasQueryOrFilters =
    Boolean(q.trim()) || kind !== 'all' || tags.length > 0 || Boolean(app) || Boolean(collection) || featuredOnly || liveOnly || adultOnly

  const showFeatured = !hasQueryOrFilters && featured.length > 0
  const totalSafe = entries.filter((e) => passesSafeSearch(e, safeSearch)).length
  const liveVerified = entries.filter((e) => e.verified?.status === 'live').length
  const kinds = useMemo(() => {
    const counts = new Map<string, number>()
    for (const e of entries) {
      if (!passesSafeSearch(e, safeSearch)) continue
      counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [entries, safeSearch])
  const popularTags = useMemo(() => tagCounts(entries, safeSearch).slice(0, 10), [entries, safeSearch])

  const sortLabel =
    SORT_OPTIONS.find((o) => o.value === sort)?.label ?? 'Best match'
  const hasActiveFilters =
    kind !== 'all' || tags.length > 0 || Boolean(app) || Boolean(collection) || featuredOnly || liveOnly || adultOnly || !safeSearch
  const shown = filtered.slice(0, visible)
  const loading = snapshot === null

  return (
    <div>
      <section className="mb-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-1.5 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
              <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden />
              Freenet discovery, live from the Atlas index
            </div>
            <h1 className="m-0 font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[42px]">
              Discover. <span className="font-medium text-accent">Today.</span>
            </h1>
            <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-mid">
              Search and explore apps, sites, River rooms and more published on Freenet. Safe search
              on by default, no account, no tracking — your node, your view.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <StatChip label="Entries" value={loading ? '…' : String(totalSafe)} />
            <StatChip label="Live" value={loading ? '…' : String(liveVerified)} tone="good" />
            <StatChip label="Apps" value={loading ? '…' : String(Object.keys(apps).length)} />
            <StatChip label="Retired" value={loading ? '…' : String(tombstoneCount)} />
          </div>
        </div>

        {!loading && entries.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px] text-ink-mid">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
              Quick filters
            </span>
            <button
              type="button"
              onClick={() => update({ kind: undefined })}
              className={`cursor-pointer rounded-[4px] border px-2 py-0.5 text-[12px] transition ${
                kind === 'all'
                  ? 'border-accent bg-accent-soft text-accent-deep'
                  : 'border-rule text-ink-mid hover:border-ink-mid hover:text-ink'
              }`}
            >
              All
            </button>
            {kinds.map(([k, count]) => (
              <button
                key={k}
                type="button"
                onClick={() => update({ kind: kind.toLowerCase() === k.toLowerCase() ? undefined : k })}
                className={`cursor-pointer rounded-[4px] border px-2 py-0.5 text-[12px] transition ${
                  kind.toLowerCase() === k.toLowerCase()
                    ? 'border-accent bg-accent-soft text-accent-deep'
                    : 'border-rule text-ink-mid hover:border-ink-mid hover:text-ink'
                }`}
              >
                {kindLabel(k)} <span className="font-mono text-[10px] opacity-60">{count}</span>
              </button>
            ))}
            <span className="mx-1 hidden h-3 w-px bg-rule sm:block" />
            {popularTags.slice(0, 5).map(({ tag }) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                className={`cursor-pointer rounded-[4px] border px-2 py-0.5 text-[12px] transition ${
                  tags.includes(tag)
                    ? 'border-accent bg-accent-soft text-accent-deep'
                    : 'border-rule text-ink-mid hover:border-ink-mid hover:text-ink'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {loading ? (
        <LoadingState status={status} detail={statusDetail} onRetry={refresh} refreshing={refreshing} />
      ) : (
        <>
          {showFeatured ? (
            <section className="mb-8">
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <div className="font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                    Curated spotlight
                  </div>
                  <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">
                    Featured on Atlas
                  </h2>
                </div>
                <span className="text-[11px] text-ink-faint">
                  {refreshing ? 'syncing…' : snapshot?.stateBytes ? `${Math.round(snapshot.stateBytes / 1024)} KB state` : ''}
                </span>
              </div>
              <div className="grid gap-4">
                {featured.slice(0, 2).map((entry) => (
                  <FeaturedCard key={entry.subject_id} entry={entry} apps={apps} />
                ))}
              </div>
            </section>
          ) : null}

          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
              <div className="min-w-0">
                <h2 className="m-0 font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
                  {hasQueryOrFilters ? 'Results' : 'Browse the index'}
                </h2>
                <p className="mt-0.5 text-[12.5px] text-ink-mid">
                  {filtered.length === 0
                    ? 'No matching entries'
                    : `${filtered.length} of ${totalSafe} entries${q.trim() ? ` for “${q.trim()}”` : ''}`}
                  {sort !== 'relevance' && filtered.length > 0 ? ` · sorted by ${sortLabel}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative inline-flex items-center">
                  <span className="sr-only">Sort results</span>
                  <SlidersHorizontal
                    className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-faint"
                    aria-hidden
                  />
                  <select
                    value={sort}
                    onChange={(e) => update({ sort: e.target.value === 'relevance' ? undefined : e.target.value })}
                    className="h-8 cursor-pointer appearance-none rounded-[3px] border border-rule bg-card py-1 pl-8 pr-7 text-[12px] text-ink outline-none hover:border-ink-mid focus:border-ink-mid"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <span className="pointer-events-none absolute right-2 text-[10px] text-ink-faint">▾</span>
                </label>
                <div className="inline-flex overflow-hidden rounded-[3px] border border-rule bg-card">
                  <button
                    type="button"
                    onClick={() => update({ view: undefined })}
                    className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center transition ${
                      view === 'grid' ? 'bg-accent-soft text-accent-deep' : 'text-ink-mid hover:text-ink'
                    }`}
                    aria-label="Grid view"
                    aria-pressed={view === 'grid'}
                  >
                    <Grid2X2 className="h-3.5 w-3.5" aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ view: 'list' })}
                    className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center border-l border-rule transition ${
                      view === 'list' ? 'bg-accent-soft text-accent-deep' : 'text-ink-mid hover:text-ink'
                    }`}
                    aria-label="List view"
                    aria-pressed={view === 'list'}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
              </div>
            </div>

            {hasActiveFilters || q.trim() ? (
              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                <Filter className="mr-0.5 h-3.5 w-3.5 text-ink-faint" aria-hidden />
                {q.trim() ? (
                  <Chip label={`search: ${q.trim()}`} onRemove={() => update({ q: undefined })} />
                ) : null}
                {kind !== 'all' ? (
                  <Chip label={`kind: ${kindLabel(kind)}`} onRemove={() => update({ kind: undefined })} />
                ) : null}
                {app ? (
                  <Chip
                    label={`app: ${apps[app]?.name ?? app}`}
                    onRemove={() => update({ app: undefined })}
                  />
                ) : null}
                {collection ? (
                  <Chip
                    label={`collection: ${collection.title}`}
                    onRemove={() => update({ collection: undefined })}
                  />
                ) : null}
                {tags.map((tag) => (
                  <Chip key={tag} label={`#${tag}`} onRemove={() => toggleTag(tag)} />
                ))}
                {featuredOnly ? (
                  <Chip label="featured" onRemove={() => update({ featured: undefined })} />
                ) : null}
                {liveOnly ? (
                  <Chip label="verified live" onRemove={() => update({ live: undefined })} />
                ) : null}
                {adultOnly ? (
                  <Chip label="adult sections" onRemove={() => update({ adult: undefined })} />
                ) : null}
                {!safeSearch ? (
                  <Chip label="safe search off" onRemove={() => setSafeSearch(true)} />
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    clearAll()
                  }}
                  className="ml-1 cursor-pointer text-[11px] text-ink-faint underline-offset-2 hover:text-ink hover:underline"
                >
                  clear all
                </button>
              </div>
            ) : null}

            {filtered.length === 0 ? (
              <EmptyState
                q={q}
                safeSearch={safeSearch}
                onClear={() => {
                  clearAll()
                }}
                onTurnOffSafe={() => setSafeSearch(false)}
              />
            ) : (
              <>
                <div ref={gridTopRef}>
                  {view === 'grid' ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                      {shown.map(({ entry }) => (
                        <EntryCardGrid key={entry.subject_id} entry={entry} apps={apps} query={q} />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5">
                      {shown.map(({ entry }) => (
                        <EntryCardList key={entry.subject_id} entry={entry} apps={apps} query={q} />
                      ))}
                    </div>
                  )}
                </div>
                {filtered.length > shown.length ? (
                  <div className="mt-6 flex justify-center">
                    <button
                      type="button"
                      onClick={() => go({ ...search, show: String(visible + PAGE_SIZE) }, { replace: true })}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-[3px] border border-rule bg-card px-4 py-2 text-[13px] font-medium text-ink transition hover:border-ink-mid hover:bg-paper-2"
                    >
                      Show {Math.min(PAGE_SIZE, filtered.length - shown.length)} more
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <p className="mt-6 text-center text-[11px] text-ink-faint">
                    End of results · {filtered.length === 1 ? '1 entry' : `${filtered.length} entries`}
                  </p>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function StatChip({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'good'
}) {
  return (
    <div className="flex min-w-[76px] flex-col rounded-[3px] border border-rule bg-card px-3 py-1.5">
      <span className={`font-display text-lg font-semibold leading-tight tabular-nums ${tone === 'good' ? 'text-good' : 'text-ink'}`}>
        {value}
      </span>
      <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
        {label}
      </span>
    </div>
  )
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex max-w-[260px] items-center gap-1 rounded-[4px] border border-accent bg-accent-soft px-1.5 py-0.5 text-[11.5px] text-accent-deep">
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        className="cursor-pointer opacity-70 hover:opacity-100"
        aria-label={`Remove filter ${label}`}
      >
        <X className="h-3 w-3" aria-hidden />
      </button>
    </span>
  )
}

function LoadingState({
  status,
  detail,
  onRetry,
  refreshing,
}: {
  status: string
  detail: string | null
  onRetry: () => void
  refreshing: boolean
}) {
  const failed = status === 'retrying' || status === 'error'
  return (
    <div>
      {failed ? (
        <div className="mb-6 flex flex-col gap-3 rounded-[3px] border border-rule bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-ink">
              <StatusDot tone="warn" pulse />
              {status === 'error' ? 'Could not reach Freenet' : 'Looking for the Atlas index…'}
            </div>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-mid">
              {detail ??
                'Make sure your local Freenet node is running on this device, or open Better Atlas through the Freenet web gateway.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            disabled={refreshing}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-paper px-3 py-1.5 text-[12px] font-medium text-ink hover:border-ink-mid"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
            Try again
          </button>
        </div>
      ) : null}

      <div className="mb-4 flex items-center gap-2 text-[12px] text-ink-mid">
        <StatusDot tone="accent" pulse />
        {status === 'resolving'
          ? 'Resolving the current index address from the Atlas pointer record…'
          : status === 'loading'
            ? 'Fetching the signed index state from Freenet…'
            : 'Connecting to your local Freenet node…'}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-[3px] border border-rule bg-card">
            <div className="h-[104px] animate-pulse bg-paper-2" />
            <div className="space-y-2.5 p-4">
              <div className="h-2.5 w-16 animate-pulse rounded bg-paper-2" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-paper-2" />
              <div className="h-3 w-full animate-pulse rounded bg-paper-2" />
              <div className="h-3 w-5/6 animate-pulse rounded bg-paper-2" />
              <div className="flex gap-1 pt-1">
                <div className="h-4 w-12 animate-pulse rounded bg-paper-2" />
                <div className="h-4 w-14 animate-pulse rounded bg-paper-2" />
                <div className="h-4 w-10 animate-pulse rounded bg-paper-2" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function EmptyState({
  q,
  safeSearch,
  onClear,
  onTurnOffSafe,
}: {
  q: string
  safeSearch: boolean
  onClear: () => void
  onTurnOffSafe: () => void
}) {
  return (
    <div className="rounded-[3px] border border-dashed border-rule bg-paper-2/60 px-6 py-12 text-center">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-full border border-rule bg-card text-ink-mid">
        <SearchX className="mx-auto h-5 w-5" aria-hidden />
      </div>
      <h3 className="mt-3 font-display text-lg font-semibold text-ink">Nothing matches</h3>
      <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-ink-mid">
        {q.trim()
          ? `No entries match “${q.trim()}” with the current filters.`
          : 'No entries match the current filters.'}{' '}
        {safeSearch ? 'Safe search only hides entries classified as adult landings; you can adjust it in the sidebar.' : ''}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onClear}
          className="cursor-pointer rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:border-ink-mid"
        >
          Clear search & filters
        </button>
        {safeSearch ? (
          <button
            type="button"
            onClick={onTurnOffSafe}
            className="cursor-pointer rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] font-medium text-ink-mid hover:border-ink-mid hover:text-ink"
          >
            Turn off safe search
          </button>
        ) : null}
      </div>
      <p className="mt-4 font-mono text-[10.5px] text-ink-faint">
        Search supports operators: kind:room · tag:music · app:delta · is:featured · &quot;exact phrase&quot;
      </p>
    </div>
  )
}

