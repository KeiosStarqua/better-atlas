import { useEffect, useMemo } from 'react'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Database,
  Fingerprint,
  Info,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react'
import { EntryCardGrid } from '#/components/EntryCard'
import {
  AdultBadge,
  CopyButton,
  CoverPlate,
  KindBadge,
  KindIcon,
  StatusDot,
  TagPill,
  VerifiedBadge,
} from '#/components/ui'
import {
  appSlugOf,
  entryWarning,
  hasAdultSections,
  isExternalLocator,
  kindLabel,
  passesSafeSearch,
  resolveLocator,
} from '#/lib/atlas'
import {
  formatDate,
  formatDateTime,
  relativeTime,
  snippetFor,
  truncateMiddle,
} from '#/lib/format'
import { relatedEntries } from '#/lib/search'
import { useAtlas, useClicks, usePreferences } from '#/lib/store'

export const Route = createFileRoute('/entry/$id')({
  component: EntryDetail,
})

function EntryDetail() {
  const { id } = Route.useParams()
  const router = useRouter()
  const { snapshot, status } = useAtlas()
  const { safeSearch, saved, toggleSaved } = usePreferences()
  const { counts, recordClick } = useClicks()
  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}
  const entry = entries.find((e) => e.subject_id === id)

  useEffect(() => {
    if (entry) {
      document.title = `${entry.title} — Better Atlas`
    }
    return () => {
      document.title = 'Better Atlas — Discover Freenet'
    }
  }, [entry])

  const related = useMemo(() => {
    if (!entry) return []
    return relatedEntries(entry, entries, 6).filter((e) => passesSafeSearch(e, safeSearch))
  }, [entry, entries, safeSearch])

  if (!snapshot) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <StatusDot tone="accent" pulse />
        <p className="mt-3 text-sm text-ink-mid">
          {status === 'connecting' || status === 'resolving' || status === 'loading'
            ? 'Loading the Atlas index…'
            : 'Waiting for the Atlas index. Make sure your Freenet node is reachable.'}
        </p>
        <Link data-freenet-no-intercept to="/" className="mt-4 inline-block text-sm text-accent-deep underline">
          Back to Explore
        </Link>
      </div>
    )
  }

  if (!entry) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <div className="font-mono text-xs uppercase tracking-[0.16em] text-ink-faint">
          Entry not found
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
          This entry is not in the index
        </h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-mid">
          It may have been retired (tombstoned) by the curator, or the subject id{' '}
          <code className="font-mono text-[12px] text-ink">{id}</code> is invalid.
        </p>
        <Link data-freenet-no-intercept
          to="/"
          className="mt-5 inline-flex items-center gap-1.5 rounded-[4px] border border-ink bg-ink px-4 py-2 text-sm font-medium text-paper no-underline hover:bg-accent-deep"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to Explore
        </Link>
      </div>
    )
  }

  const appSlug = appSlugOf(entry)
  const appName = appSlug ? (apps[appSlug]?.name ?? appSlug) : undefined
  const href = resolveLocator(entry.locator, apps)
  const external = isExternalLocator(entry.locator)
  const openCount = counts ? (counts.get(entry.subject_id) ?? 0) : undefined
  const isSaved = saved.has(entry.subject_id)
  const shareUrl = typeof window !== 'undefined' ? window.location.href : ''
  const warning = entryWarning(entry)

  return (
    <div className="animate-fade-up">
      <nav className="mb-4 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-mid" aria-label="Breadcrumb">
        <button
          type="button"
          onClick={() => router.history.back()}
          className="mr-1 inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-rule bg-card px-2 py-1 text-[11.5px] text-ink-mid transition hover:border-ink-mid hover:text-ink"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden /> Back
        </button>
        <Link data-freenet-no-intercept to="/" className="no-underline hover:text-ink hover:underline">
          Explore
        </Link>
        <ChevronRight className="h-3 w-3 text-ink-faint" aria-hidden />
        <Link data-freenet-no-intercept
          to="/kind/$kind"
          params={{ kind: entry.kind.toLowerCase() }}
          className="no-underline hover:text-ink hover:underline"
        >
          {kindLabel(entry.kind)}
        </Link>
        <ChevronRight className="h-3 w-3 text-ink-faint" aria-hidden />
        <span className="truncate text-ink-faint">{entry.title}</span>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <article className="overflow-hidden rounded-[3px] border border-rule bg-card">
            <CoverPlate
              entry={entry}
              appName={appName}
              className="h-[168px] sm:h-[200px]"
            />
            <div className="p-5 sm:p-6">
              {warning ? (
                <div
                  role="note"
                  className="mb-4 flex items-start gap-2 rounded-[3px] border border-warn/50 bg-warn/10 px-3 py-2 text-[12.5px] leading-relaxed text-ink-2"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
                  <p className="m-0">
                    <strong className="font-semibold text-warn">{warning}</strong>
                  </p>
                </div>
              ) : null}
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-rule bg-paper-2 px-2 py-0.5 text-[11px] text-ink-2">
                  <KindIcon kind={entry.kind} className="h-3.5 w-3.5 text-ink-mid" />
                  {kindLabel(entry.kind)}
                </span>
                {appName ? (
                  <Link data-freenet-no-intercept
                    to={appSlug ? '/app/$app' : '/'}
                    params={appSlug ? { app: appSlug } : undefined}
                    className="inline-flex items-center gap-1 rounded-[4px] border border-rule bg-paper-2 px-2 py-0.5 text-[11px] text-ink-mid no-underline hover:border-ink-mid hover:text-ink"
                  >
                    <Layers className="h-3 w-3" aria-hidden /> on {appName}
                  </Link>
                ) : null}
                {entry.featured ? (
                  <span className="inline-flex items-center gap-1 rounded-[4px] bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-deep">
                    <Sparkles className="h-3 w-3" aria-hidden /> Featured
                  </span>
                ) : null}
                <AdultBadge entry={entry} />
                {entry.verified ? <VerifiedBadge entry={entry} /> : null}
                {!entry.class ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-[4px] border border-dashed border-rule px-2 py-0.5 text-[11px] text-ink-faint"
                    title="This entry predates the classification taxonomy"
                  >
                    Not yet classified
                  </span>
                ) : null}
              </div>

              <h1 className="m-0 font-display text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
                {entry.title}
              </h1>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{snippetFor(entry)}</p>

              {entry.tags.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <Tag className="mr-0.5 h-3.5 w-3.5 text-ink-faint" aria-hidden />
                  {entry.tags.map((tag) => (
                    <Link data-freenet-no-intercept
                      key={tag}
                      to="/tag/$tag"
                      params={{ tag: tag.toLowerCase() }}
                      className="no-underline"
                    >
                      <TagPill tag={tag} />
                    </Link>
                  ))}
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-rule-soft pt-5">
                {href ? (
                  <>
                    <a
                      href={href}
                      target={external ? '_blank' : '_self'}
                      rel={external ? 'noopener noreferrer' : undefined}
                      onClick={(e) => {
                        if (
                          external ||
                          e.metaKey ||
                          e.ctrlKey ||
                          e.shiftKey ||
                          e.altKey ||
                          e.button !== 0
                        ) {
                          void recordClick(entry.subject_id)
                          return
                        }
                        e.preventDefault()
                        void recordClick(entry.subject_id).then(() =>
                          window.location.assign(href),
                        )
                      }}
                      className="inline-flex items-center gap-1.5 rounded-[4px] border border-ink bg-ink px-4 py-2 text-sm font-medium text-paper no-underline transition hover:bg-accent-deep"
                    >
                      Open {external ? 'website' : 'on Freenet'}
                      <ArrowUpRight className="h-4 w-4" aria-hidden />
                    </a>
                    {openCount !== undefined ? (
                      <span
                        className="font-mono text-[11px] text-ink-faint"
                        title="Times opened from Better Atlas"
                      >
                        {openCount} {openCount === 1 ? 'open' : 'opens'}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-dashed border-rule px-4 py-2 text-sm text-ink-faint">
                    Unavailable — app not in registry
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => toggleSaved(entry.subject_id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border px-3 py-2 text-sm transition ${
                    isSaved
                      ? 'border-accent bg-accent-soft text-accent-deep'
                      : 'border-rule bg-paper-2 text-ink-2 hover:border-ink-mid hover:text-ink'
                  }`}
                  aria-pressed={isSaved}
                >
                  {isSaved ? (
                    <BookmarkCheck className="h-4 w-4" aria-hidden />
                  ) : (
                    <Bookmark className="h-4 w-4" aria-hidden />
                  )}
                  {isSaved ? 'Saved' : 'Save'}
                </button>
                <CopyButton value={shareUrl} label="Copy link" className="px-2.5 py-2 text-[12px]" />
              </div>
            </div>
          </article>

          <section className="mt-5 grid gap-4 sm:grid-cols-2">
            <InfoCard
              icon={<ShieldCheck className="h-4 w-4" aria-hidden />}
              title="Safety & classification"
            >
              {entry.class ? (
                <dl className="space-y-1.5 text-[12.5px]">
                  <Row label="Landing audience" value={entry.class.landing} />
                  <Row
                    label="Adult sections inside"
                    value={entry.class.has_adult_sections ? 'Yes' : 'No'}
                  />
                  <Row label="Volatility" value={entry.class.volatility} />
                  <Row label="Classifier version" value={`v${entry.class.classifier}`} />
                  <Row label="Classified" value={formatDate(entry.class.classified_at)} />
                </dl>
              ) : (
                <p className="text-[12.5px] leading-relaxed text-ink-mid">
                  Not yet classified. Entries without a classification predate the taxonomy; safe
                  search shows them rather than treating an absent judgement as a verdict.
                </p>
              )}
              <p className="mt-3 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-faint">
                {entry.class && !entry.class.landing.toLowerCase().includes('general') ? (
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn" aria-hidden />
                ) : (
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-good" aria-hidden />
                )}
                Safe search matches the exact “general” landing and hides everything else.
                {hasAdultSections(entry)
                  ? ' This listing is general-audience but has an adult-sections badge.'
                  : ''}
              </p>
            </InfoCard>

            <InfoCard icon={<Database className="h-4 w-4" aria-hidden />} title="Locator & resolution">
              <dl className="space-y-1.5 text-[12.5px]">
                <Row
                  label="Type"
                  value={
                    'Freenet' in entry.locator
                      ? 'Freenet contract'
                      : 'AppResource' in entry.locator
                        ? `App resource (${entry.locator.AppResource.app})`
                        : 'External website'
                  }
                />
                {'Freenet' in entry.locator ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-mid">Contract id</dt>
                      <dd className="flex min-w-0 items-center gap-1 font-mono text-[11px] text-ink">
                        <span title={entry.locator.Freenet.contract_id}>
                          {truncateMiddle(entry.locator.Freenet.contract_id, 6)}
                        </span>
                        <CopyButton value={entry.locator.Freenet.contract_id} label="" />
                      </dd>
                    </div>
                    <Row label="Path" value={entry.locator.Freenet.path || '/'} mono />
                  </>
                ) : null}
                {'AppResource' in entry.locator ? (
                  <>
                    <Row label="App" value={appName ?? entry.locator.AppResource.app} />
                    <Row label="Resource" value={entry.locator.AppResource.resource} mono />
                    <Row label="Path" value={entry.locator.AppResource.path || '—'} mono />
                  </>
                ) : null}
                {'External' in entry.locator ? (
                  <Row label="URL" value={truncateMiddle(entry.locator.External.url, 24)} />
                ) : null}
              </dl>
              {href ? (
                <p className="mt-3 break-all rounded-[3px] border border-rule-soft bg-paper-2 px-2 py-1.5 font-mono text-[10.5px] text-ink-mid">
                  {href}
                </p>
              ) : (
                <p className="mt-3 text-[11.5px] leading-relaxed text-warn">
                  The app “{appSlug}” is not in the root-signed app registry yet, so this entry
                  cannot be resolved to a live link. It becomes available as soon as the curator
                  registers the app.
                </p>
              )}
            </InfoCard>
          </section>

          <section className="mt-5 rounded-[3px] border border-rule bg-card p-5">
            <div className="mb-3 flex items-center gap-2">
              <Info className="h-4 w-4 text-ink-mid" aria-hidden />
              <h2 className="m-0 font-display text-base font-semibold tracking-[-0.01em] text-ink">
                Why am I seeing this?
              </h2>
            </div>
            <ul className="m-0 space-y-2 pl-4 text-[12.5px] leading-relaxed text-ink-mid">
              <li>
                This entry is a signed record in the public Atlas discovery index, described by
                Atlas&apos;s curator or crawler — not self-submitted by the owner.
              </li>
              <li>
                It was added {relativeTime(entry.added_at)} ({formatDate(entry.added_at)}), and
                record version <span className="font-mono text-ink">{entry.version}</span> is
                currently accepted by the contract&apos;s merge rules.
              </li>
              <li>
                {entry.verified
                  ? `Last checked by the crawler ${relativeTime(entry.verified.last_verified_at)} — status "${entry.verified.status}".`
                  : 'It has not been re-checked by the crawler since it was minted.'}{' '}
                {entry.featured
                  ? 'A curator marked it as featured, which boosts it in default sorting.'
                  : 'It is not featured; default sorting puts newest entries first.'}
              </li>
              <li>
                {entry.class
                  ? `Classified landing: "${entry.class.landing}"${hasAdultSections(entry) ? ' with adult sections deeper inside' : ''}.`
                  : 'No content classification is present yet.'}
              </li>
            </ul>
          </section>

          {related.length > 0 ? (
            <section className="mt-8">
              <div className="mb-3 flex items-end justify-between">
                <div>
                  <div className="font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                    Related by tags, kind and app
                  </div>
                  <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-ink">
                    You might also like
                  </h2>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {related.map((rel) => (
                  <EntryCardGrid key={rel.subject_id} entry={rel} apps={apps} />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <section className="rounded-[3px] border border-rule bg-card p-4">
            <h2 className="m-0 mb-3 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Record metadata
            </h2>
            <dl className="space-y-2 text-[12px]">
              <div>
                <dt className="text-[10px] uppercase tracking-[0.12em] text-ink-faint">Subject id</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-ink">
                  <Fingerprint className="h-3 w-3 text-ink-faint" aria-hidden />
                  <span className="truncate" title={entry.subject_id}>
                    {entry.subject_id}
                  </span>
                  <CopyButton value={entry.subject_id} label="" />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Version</dt>
                <dd className="font-mono text-ink">{entry.version}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Added</dt>
                <dd className="text-ink" title={formatDateTime(entry.added_at)}>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3 text-ink-faint" aria-hidden />
                    {formatDate(entry.added_at)}
                  </span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Verified</dt>
                <dd className="text-ink">
                  {entry.verified ? (
                    <span title={formatDateTime(entry.verified.last_verified_at)}>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-ink-faint" aria-hidden />
                        {relativeTime(entry.verified.last_verified_at)}
                      </span>
                    </span>
                  ) : (
                    'never'
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Kind</dt>
                <dd>
                  <KindBadge kind={entry.kind} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Featured</dt>
                <dd className="text-ink">{entry.featured ? 'Yes' : 'No'}</dd>
              </div>
              {entry.verified ? (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-mid">Crawler state</dt>
                  <dd>
                    <VerifiedBadge entry={entry} />
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          {entry.ext && Object.keys(entry.ext).length > 0 ? (
            <section className="rounded-[3px] border border-rule bg-card p-4">
              <h2 className="m-0 mb-3 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Additive metadata (ext)
              </h2>
              <dl className="space-y-1 font-mono text-[11px]">
                {Object.entries(entry.ext).map(([key, value]) => (
                  <div key={key} className="flex items-start justify-between gap-3">
                    <dt className="text-ink-mid">{key}</dt>
                    <dd className="break-all text-right text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-[10.5px] leading-relaxed text-ink-faint">
                Opaque keys the contract does not interpret. New metadata can appear here without a
                contract re-key.
              </p>
            </section>
          ) : null}

          {appSlug ? (
            <section className="rounded-[3px] border border-rule bg-card p-4">
              <h2 className="m-0 mb-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Host app
              </h2>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-display text-sm font-semibold text-ink">
                    {appName ?? appSlug}
                  </div>
                  <div className="font-mono text-[10px] text-ink-faint">slug: {appSlug}</div>
                </div>
                <Link data-freenet-no-intercept
                  to="/app/$app"
                  params={{ app: appSlug }}
                  className="rounded-[3px] border border-rule bg-paper-2 px-2 py-1 text-[11px] text-ink-mid no-underline hover:border-ink-mid hover:text-ink"
                >
                  See all
                </Link>
              </div>
              {apps[appSlug] ? (
                <div className="mt-2 border-t border-rule-soft pt-2">
                  <div className="text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                    Registry contract
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] text-ink">
                    <span className="truncate" title={apps[appSlug].contract_id}>
                      {truncateMiddle(apps[appSlug].contract_id, 8)}
                    </span>
                    <CopyButton value={apps[appSlug].contract_id} label="" />
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          <details className="rounded-[3px] border border-rule bg-card p-4">
            <summary className="cursor-pointer font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Raw entry JSON
            </summary>
            <pre className="mt-2 max-h-80 overflow-auto rounded-[3px] bg-paper-2 p-2 font-mono text-[10px] leading-relaxed text-ink-2">
              {JSON.stringify(entry, null, 2)}
            </pre>
          </details>

          <div className="flex items-center justify-between gap-2 rounded-[3px] border border-rule-soft bg-paper-2 px-3 py-2 text-[10.5px] text-ink-faint">
            <span className="inline-flex items-center gap-1">
              <Check className="h-3 w-3 text-good" aria-hidden /> Signed record
            </span>
            <CopyButton value={shareUrl} label="Share link" />
          </div>
        </aside>
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-ink-mid">{label}</dt>
      <dd className={`text-right text-ink ${mono ? 'break-all font-mono text-[11px]' : ''}`}>{value}</dd>
    </div>
  )
}

function InfoCard({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-[3px] border border-rule bg-card p-4">
      <h2 className="m-0 mb-3 flex items-center gap-1.5 font-display text-sm font-semibold tracking-[-0.01em] text-ink">
        <span className="text-ink-mid">{icon}</span>
        {title}
      </h2>
      {children}
    </div>
  )
}

