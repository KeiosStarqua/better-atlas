import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Bookmark,
  Command,
  Database,
  ExternalLink,
  Filter,
  Fingerprint,
  Info,
  Search,
  Shield,
  Sparkles,
  Wifi,
} from 'lucide-react'
import { CopyButton, StatusDot } from '#/components/ui'
import {
  ATLAS_FALLBACK_INDEX_ID,
  ATLAS_POINTER_KEY,
  ATLAS_ROOT_VK,
} from '#/lib/atlas'
import { CLICK_CONTRACT_ID } from '#/lib/clicks'
import { FEEDBACK_ROOM_HREF } from '#/lib/links'
import { formatBytes, formatDateTime, relativeTime } from '#/lib/format'
import { SORT_OPTIONS } from '#/lib/search'
import { useAtlas } from '#/lib/store'

export const Route = createFileRoute('/about')({
  component: AboutPage,
})

function AboutPage() {
  const { snapshot, status, statusDetail, meta } = useAtlas()

  return (
    <div className="animate-fade-up">
      <div className="mb-6 border-b border-rule pb-5">
        <div className="flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          <Info className="h-3.5 w-3.5 text-accent" aria-hidden />
          About Better Atlas
        </div>
        <h1 className="m-0 mt-1 font-display text-3xl font-semibold tracking-[-0.025em] text-ink sm:text-4xl">
          A clearer window into <span className="text-accent">Freenet</span>
        </h1>
        <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-ink-mid">
          Better Atlas is an independent frontend for the Atlas discovery index on Freenet. It is
          built with TanStack Start (React SPA) and Tailwind CSS, connects directly to your local
          Freenet node over the WebSocket command API, and resolves the current index address
          through Atlas&apos;s pointer contract so it never silently reads a retired snapshot.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <section className="rounded-[3px] border border-rule bg-card p-5">
            <h2 className="m-0 mb-3 flex items-center gap-2 font-display text-base font-semibold text-ink">
              <Search className="h-4 w-4 text-ink-mid" aria-hidden />
              What you can do here
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Feature
                icon={<Search className="h-4 w-4" aria-hidden />}
                title="Search with operators"
                text={
                  <>
                    Full-text search over titles, snippets, tags and apps. Use{' '}
                    <code className="font-mono text-[11px]">kind:room</code>,{' '}
                    <code className="font-mono text-[11px]">tag:music</code>,{' '}
                    <code className="font-mono text-[11px]">app:delta</code>,{' '}
                    <code className="font-mono text-[11px]">is:featured</code>, or quoted phrases.
                  </>
                }
              />
              <Feature
                icon={<Filter className="h-4 w-4" aria-hidden />}
                title="Faceted filters"
                text="Filter by kind, host app, multiple tags, featured status, live verification, adult-sections badge and safe search. Every filter lives in the URL so links are shareable."
              />
              <Feature
                icon={<Shield className="h-4 w-4" aria-hidden />}
                title="Safe search, fail closed"
                text="Safe search is on by default and only shows entries whose landing is exactly “general”; unclassified legacy entries remain visible and unknown future values are hidden."
              />
              <Feature
                icon={<Bookmark className="h-4 w-4" aria-hidden />}
                title="Saved in your contract"
                text="Bookmarks live in your own owner-signed Freenet contract derived from your Ed25519 key, with downloadable backup/restore. Contract state is public; your key and backup file are not. No account, no personal analytics; anonymous open counts can be turned off in the sidebar."
              />
            </div>
          </section>

          <section className="rounded-[3px] border border-rule bg-card p-5">
            <h2 className="m-0 mb-3 flex items-center gap-2 font-display text-base font-semibold text-ink">
              <Database className="h-4 w-4 text-ink-mid" aria-hidden />
              How the data flows
            </h2>
            <ol className="m-0 space-y-2.5 pl-5 text-[13px] leading-relaxed text-ink-mid">
              <li>
                Connect to the node&apos;s WebSocket command API (
                <code className="font-mono text-[11px]">/v1/contract/command</code>) using the same
                session the Freenet gateway gives this page.
              </li>
              <li>
                GET the fixed Atlas pointer contract{' '}
                <code className="font-mono text-[11px]">atlas.index-contract</code>, read its
                32-byte code hash, and derive the current index instance id from{' '}
                <code className="font-mono text-[11px]">blake3(code_hash ‖ root_vk ‖ &quot;default&quot;)</code>.
              </li>
              <li>
                GET + SUBSCRIBE the index contract, decode its CBOR state, keep live records and
                ignore tombstones. Update notifications trigger a fresh GET, so the view stays live.
              </li>
              <li>
                Resolve each entry&apos;s locator to a gateway path: Freenet contracts go to{' '}
                <code className="font-mono text-[11px]">/v1/contract/web/&lt;id&gt;/…</code>, app
                resources (e.g. River rooms, Delta sites) resolve through the root-signed app
                registry, and external links open in a new tab.
              </li>
              <li>
                If “Open counts” is on (the default), clicking Open appends one anonymous click
                event to the shared click-counter contract; counts are read from that contract and
                update live. Turn the toggle off in the sidebar to hide counts and send nothing.
              </li>
            </ol>
          </section>

          <section className="rounded-[3px] border border-rule bg-card p-5">
            <h2 className="m-0 mb-3 flex items-center gap-2 font-display text-base font-semibold text-ink">
              <Sparkles className="h-4 w-4 text-ink-mid" aria-hidden />
              Search syntax & shortcuts
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <h3 className="m-0 mb-1.5 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                  Operators
                </h3>
                <ul className="m-0 space-y-1 font-mono text-[11.5px] text-ink-2">
                  <li>kind:room · kind:app · kind:site</li>
                  <li>tag:music (can repeat)</li>
                  <li>app:delta · app:river</li>
                  <li>is:featured · is:live · is:adult</li>
                  <li>&quot;exact phrase&quot; in quotes</li>
                </ul>
                <p className="mt-2 text-[11.5px] leading-relaxed text-ink-faint">
                  Multiple terms are ANDed; quoted phrases must match verbatim. Sort options:{' '}
                  {SORT_OPTIONS.map((o) => o.label).join(', ')}.
                </p>
              </div>
              <div>
                <h3 className="m-0 mb-1.5 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                  Keyboard
                </h3>
                <ul className="m-0 space-y-1.5 text-[12.5px] text-ink-2">
                  <li className="flex items-center gap-2">
                    <kbd className="rounded border border-rule bg-paper-2 px-1.5 font-mono text-[10px]">/</kbd>
                    <span>Focus the search box</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <kbd className="rounded border border-rule bg-paper-2 px-1.5 font-mono text-[10px]">Ctrl/⌘ K</kbd>
                    <span>Focus the search box</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <kbd className="rounded border border-rule bg-paper-2 px-1.5 font-mono text-[10px]">Esc</kbd>
                    <span>Clear search or leave the input</span>
                  </li>
                </ul>
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="rounded-[3px] border border-rule bg-card p-4">
            <h2 className="m-0 mb-3 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              <Wifi className="h-3.5 w-3.5" aria-hidden />
              Live connection
            </h2>
            <dl className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Status</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-ink">
                  <StatusDot
                    tone={status === 'ready' ? 'good' : status === 'retrying' || status === 'error' ? 'warn' : 'accent'}
                    pulse={status !== 'ready'}
                  />
                  {status}
                  {statusDetail && status !== 'ready' ? (
                    <span className="max-w-[140px] truncate text-ink-faint" title={statusDetail}>
                      · {statusDetail}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Index source</dt>
                <dd className="text-ink">
                  {meta.source === 'pointer'
                    ? 'pointer record'
                    : meta.source === 'env'
                      ? 'build-time env'
                      : meta.source === 'fallback'
                        ? 'fallback constant'
                        : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Last sync</dt>
                <dd className="text-ink" title={meta.updatedAt ? formatDateTime(Math.floor(meta.updatedAt / 1000)) : undefined}>
                  {meta.updatedAt ? relativeTime(Math.floor(meta.updatedAt / 1000)) : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Live records</dt>
                <dd className="font-mono text-ink">{snapshot ? snapshot.entries.length : '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">Tombstones</dt>
                <dd className="font-mono text-ink">{snapshot ? snapshot.tombstones : '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">State size</dt>
                <dd className="font-mono text-ink">{meta.stateBytes ? formatBytes(meta.stateBytes) : '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-ink-mid">App registry</dt>
                <dd className="font-mono text-ink">
                  {snapshot ? `v${snapshot.appRegistryVersion}` : '—'}
                </dd>
              </div>
            </dl>
            {meta.pointerError ? (
              <p className="mt-3 rounded-[3px] border border-rule bg-paper-2 px-2 py-1.5 text-[11px] leading-relaxed text-warn">
                Pointer resolution failed ({meta.pointerError}); using the built-in fallback index
                id. It may be stale after a re-key.
              </p>
            ) : null}
          </section>

          <section className="rounded-[3px] border border-rule bg-card p-4">
            <h2 className="m-0 mb-3 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              <Fingerprint className="h-3.5 w-3.5" aria-hidden />
              Stable identity
            </h2>
            <div className="space-y-3 text-[11.5px]">
              <KeyRow label="Current index id" value={meta.indexId ?? 'not resolved'} />
              <KeyRow label="Pointer contract" value={ATLAS_POINTER_KEY} />
              <KeyRow label="Atlas root verifying key" value={ATLAS_ROOT_VK} />
              <KeyRow label="Fallback index id" value={ATLAS_FALLBACK_INDEX_ID} />
              <KeyRow label="Open-count contract" value={CLICK_CONTRACT_ID} />
            </div>
            <p className="mt-3 text-[10.5px] leading-relaxed text-ink-faint">
              The Atlas index contract re-keys on any change to its shared types or contract code.
              The pointer contract at a fixed address names the current code hash, so resolving it
              is the difference between live data and a frozen snapshot.
            </p>
          </section>

          <section className="rounded-[3px] border border-rule bg-card p-4">
            <h2 className="m-0 mb-2 flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              <Command className="h-3.5 w-3.5" aria-hidden />
              Credits & links
            </h2>
            <p className="text-[12px] leading-relaxed text-ink-mid">
              Data and contract design by the Atlas project on Freenet. This independent UI is a
              static web-container frontend built with TanStack Start and Tailwind CSS.
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11.5px]">
              <a
                href="https://github.com/freenet/atlas"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-[3px] border border-rule bg-paper-2 px-2 py-1 text-ink-mid no-underline hover:border-ink-mid hover:text-ink"
              >
                Atlas repository <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
              <a
                href="https://tangled.org/taquangkhoi.tngl.sh/better-atlas"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-[3px] border border-rule bg-paper-2 px-2 py-1 text-ink-mid no-underline hover:border-ink-mid hover:text-ink"
              >
                Better Atlas source on Tangled <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
              <Link data-freenet-no-intercept
                to="/collections"
                className="inline-flex items-center gap-1 rounded-[3px] border border-rule bg-paper-2 px-2 py-1 text-ink-mid no-underline hover:border-ink-mid hover:text-ink"
              >
                Collections
              </Link>
              <a
                href={FEEDBACK_ROOM_HREF}
                className="inline-flex items-center gap-1 rounded-[3px] border border-rule bg-paper-2 px-2 py-1 text-ink-mid no-underline hover:border-ink-mid hover:text-ink"
              >
                Feedback room <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            </div>
          </section>
        </aside>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 text-[11px] text-ink-faint">
        <StatusDot tone="faint" />
        <span>Better Atlas · local-first frontend · anonymous open counts · safe search {`on by default`}</span>
      </div>
    </div>
  )
}

function Feature({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode
  title: string
  text: React.ReactNode
}) {
  return (
    <div className="rounded-[3px] border border-rule-soft bg-paper-2/60 p-3">
      <div className="mb-1 flex items-center gap-1.5 font-display text-[13px] font-semibold text-ink">
        <span className="text-ink-mid">{icon}</span>
        {title}
      </div>
      <p className="m-0 text-[12px] leading-relaxed text-ink-mid">{text}</p>
    </div>
  )
}

function KeyRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">{label}</div>
      <div className="mt-0.5 flex items-center gap-1.5 rounded-[3px] border border-rule-soft bg-paper-2 px-2 py-1">
        <code className="min-w-0 flex-1 break-all font-mono text-[10.5px] leading-relaxed text-ink-2">
          {value}
        </code>
        <CopyButton value={value} label="" />
      </div>
    </div>
  )
}

