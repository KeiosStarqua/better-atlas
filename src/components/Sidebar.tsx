import { useMemo } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import {
  AppWindow,
  ArrowUpRight,
  Shuffle,
  Bookmark,
  Check,
  Compass,
  Info,
  Layers,
  MessageSquare,
  MousePointerClick,
  RefreshCw,
  Shield,
  Star,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { passesSafeSearch } from '#/lib/atlas'
import { FEEDBACK_ROOM_HREF, FREEHOP_HREF } from '#/lib/links'
import { relativeTime } from '#/lib/format'
import type { HomeSearch } from '#/lib/route-search'
import { splitTags, joinTags, parseExplorePath } from '#/lib/route-search'
import { tagCounts } from '#/lib/search'
import { useAtlas, usePreferences } from '#/lib/store'
import { useUrlSearchParams } from './SearchBox'
import { useExploreNav } from './useExploreNav'
import { KindIcon, StatusDot, TagPill } from './ui'

export function Sidebar({
  mobileOpen,
  onClose,
}: {
  mobileOpen: boolean
  onClose: () => void
}) {
  const { snapshot, status, statusDetail, meta, refreshing, refresh } = useAtlas()
  const { safeSearch, setSafeSearch, clickCounts, setClickCounts, saved } = usePreferences()
  const go = useExploreNav()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const params = useUrlSearchParams()
  const filters = parseExplorePath(pathname, params)
  const search: HomeSearch = filters ?? {}

  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}

  const safeEntries = useMemo(
    () => entries.filter((e) => passesSafeSearch(e, safeSearch)),
    [entries, safeSearch],
  )

  const kinds = useMemo(() => {
    const counts = new Map<string, number>()
    for (const e of safeEntries) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [safeEntries])

  const appCounts = useMemo(() => {
    const counts = new Map<string, number>()
    const slugs = new Set<string>(Object.keys(apps))
    for (const e of safeEntries) {
      if ('AppResource' in e.locator) slugs.add(e.locator.AppResource.app)
    }
    for (const slug of slugs) {
      counts.set(
        slug,
        safeEntries.filter((e) => 'AppResource' in e.locator && e.locator.AppResource.app === slug).length,
      )
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [safeEntries, apps])

  const topTags = useMemo(() => tagCounts(entries, safeSearch).slice(0, 16), [entries, safeSearch])
  const selectedTags = splitTags(search.tags)

  const updateSearch = (patch: Partial<HomeSearch>) => {
    go({ ...search, show: undefined, ...patch })
    onClose()
  }

  const toggleTag = (tag: string) => {
    const t = tag.toLowerCase()
    const next = selectedTags.includes(t)
      ? selectedTags.filter((x) => x !== t)
      : [...selectedTags, t]
    updateSearch({ tags: joinTags(next) })
  }

  const toggleFlag = (key: 'featured' | 'live' | 'adult') => {
    updateSearch({ [key]: search[key] === '1' ? undefined : '1' })
  }

  const setKind = (kind: string) => {
    updateSearch({ kind: kind === 'all' ? undefined : kind })
  }

  const onHome = filters !== null
  const activeKind = onHome ? (search.kind ?? 'all') : undefined
  const activeApp = onHome ? (search.app ?? '') : ''
  const statusTone =
    status === 'ready' ? 'good' : status === 'retrying' || status === 'error' ? 'warn' : 'accent'
  const statusLabel =
    status === 'ready'
      ? 'Live'
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'resolving'
          ? 'Resolving index…'
          : status === 'loading'
            ? 'Syncing…'
            : status === 'retrying'
              ? 'Reconnecting…'
              : 'Offline'

  const onCollection = pathname === '/collections' || pathname.startsWith('/collection/')
  const navItems = [
    {
      to: '/',
      label: 'Explore',
      icon: Compass,
      count: null as number | null,
      active: onHome && !onCollection,
    },
    {
      to: '/collections',
      label: 'Collections',
      icon: Layers,
      count: null as number | null,
      active: onCollection,
    },
    {
      to: '/saved',
      label: 'Saved',
      icon: Bookmark,
      count: saved.size as number | null,
      active: pathname.startsWith('/saved'),
    },
    {
      to: '/about',
      label: 'About',
      icon: Info,
      count: null as number | null,
      active: pathname.startsWith('/about'),
    },
  ]

  return (
    <>
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={onClose}
          aria-hidden
        />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-rule bg-paper-2 transition-transform duration-200 lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Sidebar"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-rule px-4">
          <Link data-freenet-no-intercept to="/" className="flex items-center gap-2.5 no-underline" onClick={onClose}>
            <span className="grid h-8 w-8 place-items-center rounded-[2px] border-[1.5px] border-ink bg-paper font-display text-lg font-bold leading-none text-accent">
              A
            </span>
            <span className="leading-tight">
              <span className="block font-display text-[17px] font-semibold tracking-[-0.02em] text-ink">
                Better Atlas
              </span>
              <span className="block text-[11px] text-ink-faint">Discover Freenet</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[3px] border border-rule text-ink-mid lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          <nav className="space-y-0.5" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = item.active
              return (
                <Link data-freenet-no-intercept
                  key={item.to}
                  to={item.to}
                  onClick={onClose}
                  className={`flex items-center gap-2.5 rounded-[3px] px-2.5 py-1.5 text-[13px] no-underline transition ${
                    active
                      ? 'border border-rule bg-card font-semibold text-ink'
                      : 'border border-transparent text-ink-mid hover:bg-card/60 hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="flex-1">{item.label}</span>
                  {item.count !== null && item.count > 0 ? (
                    <span className="rounded-full border border-rule bg-paper px-1.5 font-mono text-[10px] text-ink-mid">
                      {item.count}
                    </span>
                  ) : null}
                </Link>
              )
            })}
          </nav>

          <a
            href={FREEHOP_HREF}
            onClick={onClose}
            title="Jump to a random Freenet website"
            className="mt-3 flex items-center gap-2.5 rounded-[3px] border border-accent bg-accent-soft px-2.5 py-2 text-ink no-underline transition hover:border-ink-mid"
          >
            <Shuffle className="h-4 w-4 shrink-0 text-accent-deep" aria-hidden />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[13px] font-semibold">FreeHop</span>
              <span className="block text-[11px] text-ink-mid">Take me to a random site</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-mid" aria-hidden />
          </a>

          <a
            href={FEEDBACK_ROOM_HREF}
            onClick={onClose}
            title="Better Atlas feedback room on Better River"
            className="mt-2 flex items-center gap-2.5 rounded-[3px] border border-rule bg-card px-2.5 py-2 text-ink no-underline transition hover:border-ink-mid"
          >
            <MessageSquare className="h-4 w-4 shrink-0 text-ink-mid" aria-hidden />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[13px] font-semibold">Feedback room</span>
              <span className="block text-[11px] text-ink-mid">Chat with us in Better River</span>
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-ink-mid" aria-hidden />
          </a>

          <div className="mt-5 border-t border-rule-soft pt-4">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Browse by kind
              </span>
              {snapshot ? (
                <span className="font-mono text-[10px] text-ink-faint">{entries.length} total</span>
              ) : null}
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setKind('all')}
                className={`flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2.5 py-1 text-left text-[12.5px] transition ${
                  onHome && activeKind === 'all'
                    ? 'bg-card text-ink'
                    : 'text-ink-mid hover:bg-card/60 hover:text-ink'
                }`}
              >
                <span className="h-3.5 w-3.5 grid place-items-center text-ink-faint">
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                </span>
                <span className="flex-1">All kinds</span>
                <span className="font-mono text-[10px] text-ink-faint">{safeEntries.length}</span>
              </button>
              {kinds.map(([kind, count]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setKind(kind)}
                  className={`flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2.5 py-1 text-left text-[12.5px] transition ${
                    onHome && activeKind?.toLowerCase() === kind.toLowerCase()
                      ? 'bg-card font-medium text-ink'
                      : 'text-ink-mid hover:bg-card/60 hover:text-ink'
                  }`}
                >
                  <KindIcon kind={kind} className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
                  <span className="flex-1">{kind}</span>
                  <span className="font-mono text-[10px] text-ink-faint">{count}</span>
                </button>
              ))}
            </div>
          </div>

          {appCounts.length > 0 ? (
            <div className="mt-5 border-t border-rule-soft pt-4">
              <span className="mb-1.5 block px-1 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Apps
              </span>
              <div className="space-y-0.5">
                {appCounts.map(([slug, count]) => (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => updateSearch({ app: activeApp === slug ? undefined : slug })}
                    className={`flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2.5 py-1 text-left text-[12.5px] transition ${
                      activeApp === slug
                        ? 'bg-card font-medium text-ink'
                        : 'text-ink-mid hover:bg-card/60 hover:text-ink'
                    }`}
                  >
                    <AppWindow className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden />
                    <span className="flex-1 truncate">{apps[slug]?.name ?? slug}</span>
                    <span className="font-mono text-[10px] text-ink-faint">{count}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-5 border-t border-rule-soft pt-4">
            <span className="mb-2 block px-1 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Filters
            </span>
            <div className="space-y-1">
              <ToggleRow
                label="Safe search"
                active={safeSearch}
                onChange={() => setSafeSearch(!safeSearch)}
                icon={<Shield className="h-3.5 w-3.5" aria-hidden />}
              />
              <ToggleRow
                label="Open counts"
                title="Show how many times entries were opened, and share your opens anonymously"
                active={clickCounts}
                onChange={() => setClickCounts(!clickCounts)}
                icon={<MousePointerClick className="h-3.5 w-3.5" aria-hidden />}
              />
              <ToggleRow
                label="Featured only"
                active={onHome && search.featured === '1'}
                onChange={() => toggleFlag('featured')}
                icon={<Star className="h-3.5 w-3.5" aria-hidden />}
              />
              <ToggleRow
                label="Verified live"
                active={onHome && search.live === '1'}
                onChange={() => toggleFlag('live')}
                icon={<Check className="h-3.5 w-3.5" aria-hidden />}
              />
              <ToggleRow
                label="Has adult sections"
                active={onHome && search.adult === '1'}
                onChange={() => toggleFlag('adult')}
                icon={<span className="text-[10px] font-semibold">18+</span>}
              />
            </div>
          </div>

          <div className="mt-5 border-t border-rule-soft pt-4">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Popular tags
              </span>
              <Link data-freenet-no-intercept
                to="/collections"
                className="text-[10px] text-ink-faint underline-offset-2 hover:text-ink hover:underline"
              >
                all
              </Link>
            </div>
            <div className="flex flex-wrap gap-1 px-1">
              {topTags.map(({ tag, count }) => (
                <TagPill
                  key={tag}
                  tag={tag}
                  count={count}
                  active={onHome && selectedTags.includes(tag)}
                  onClick={() => toggleTag(tag)}
                />
              ))}
            </div>
            {selectedTags.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-1 px-1">
                {selectedTags
                  .filter((t) => !topTags.some((x) => x.tag === t))
                  .map((tag) => (
                    <TagPill key={tag} tag={tag} active onClick={() => toggleTag(tag)} />
                  ))}
                <button
                  type="button"
                  onClick={() => updateSearch({ tags: undefined })}
                  className="cursor-pointer text-[10px] text-ink-faint underline-offset-2 hover:text-ink hover:underline"
                >
                  clear tags
                </button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="border-t border-rule bg-paper px-3 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                {status === 'ready' ? (
                  <Wifi className="h-3.5 w-3.5 text-good" aria-hidden />
                ) : status === 'retrying' || status === 'error' ? (
                  <WifiOff className="h-3.5 w-3.5 text-warn" aria-hidden />
                ) : (
                  <Wifi className="h-3.5 w-3.5 text-accent" aria-hidden />
                )}
                <StatusDot tone={statusTone} pulse={status !== 'ready'} />
                {statusLabel}
              </div>
              <p className="mt-1 truncate text-[10.5px] leading-4 text-ink-faint" title={statusDetail ?? undefined}>
                {status === 'ready' && meta.updatedAt
                  ? `Synced ${relativeTime(Math.floor(meta.updatedAt / 1000))}`
                  : (statusDetail ?? 'Connecting to your local Freenet node')}
              </p>
              {meta.source ? (
                <p className="mt-0.5 text-[10px] text-ink-faint">
                  Index via {meta.source === 'pointer' ? 'pointer record' : meta.source}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={refresh}
              disabled={refreshing || status !== 'ready'}
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-[3px] border border-rule bg-card text-ink-mid transition hover:border-ink-mid hover:text-ink disabled:cursor-default disabled:opacity-50"
              title="Refresh index state"
              aria-label="Refresh index state"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}

function ToggleRow({
  label,
  title,
  active,
  onChange,
  icon,
}: {
  label: string
  title?: string
  active: boolean
  onChange: () => void
  icon: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      role="switch"
      aria-checked={active}
      title={title}
      className={`flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2.5 py-1 text-left text-[12.5px] transition ${
        active ? 'bg-card text-ink' : 'text-ink-mid hover:bg-card/60 hover:text-ink'
      }`}
    >
      <span className={`grid h-3.5 w-3.5 shrink-0 place-items-center ${active ? 'text-accent-deep' : 'text-ink-faint'}`}>
        {icon}
      </span>
      <span className="flex-1">{label}</span>
      <span
        className={`relative h-4 w-7 shrink-0 rounded-full border transition ${
          active ? 'border-accent bg-accent-soft' : 'border-rule bg-paper-2'
        }`}
      >
        <span
          className={`absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full transition-all ${
            active ? 'left-[13px] bg-accent' : 'left-[2px] bg-ink-faint'
          }`}
        />
      </span>
    </button>
  )
}

