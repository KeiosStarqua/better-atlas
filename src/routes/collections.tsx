import { useMemo } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { AppWindow, ArrowUpRight, Gamepad2, Hash, Layers } from 'lucide-react'
import { passesSafeSearch, kindLabel, type IndexEntry } from '#/lib/atlas'
import { COLLECTIONS, collectionMatches } from '#/lib/collections'
import { tagCounts } from '#/lib/search'
import { useAtlas, usePreferences } from '#/lib/store'
import { KindIcon, TagPill } from '#/components/ui'

export const Route = createFileRoute('/collections')({
  component: CollectionsPage,
})

function CollectionsPage() {
  const { snapshot } = useAtlas()
  const { safeSearch } = usePreferences()
  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}

  const safeEntries = useMemo(
    () => entries.filter((e) => passesSafeSearch(e, safeSearch)),
    [entries, safeSearch],
  )

  const kinds = useMemo(() => {
    const map = new Map<string, Array<IndexEntry>>()
    for (const e of safeEntries) {
      const list = map.get(e.kind) ?? []
      list.push(e)
      map.set(e.kind, list)
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length)
  }, [safeEntries])

  const appGroups = useMemo(() => {
    const slugs = new Set<string>(Object.keys(apps))
    for (const e of safeEntries) if ('AppResource' in e.locator) slugs.add(e.locator.AppResource.app)
    return [...slugs]
      .map((slug) => ({
        slug,
        name: apps[slug]?.name ?? slug,
        contractId: apps[slug]?.contract_id ?? null,
        count: safeEntries.filter(
          (e) => 'AppResource' in e.locator && e.locator.AppResource.app === slug,
        ).length,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [safeEntries, apps])

  const tags = useMemo(() => tagCounts(entries, safeSearch), [entries, safeSearch])
  const topTags = tags.slice(0, 40)

  const collections = useMemo(
    () =>
      COLLECTIONS.map((collection) => ({
        ...collection,
        count: safeEntries.filter((entry) => collectionMatches(collection, entry)).length,
      })),
    [safeEntries],
  )

  return (
    <div className="animate-fade-up">
      <div className="mb-5 border-b border-rule pb-4">
        <div className="flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          <Layers className="h-3.5 w-3.5 text-accent" aria-hidden />
          Browse the index
        </div>
        <h1 className="m-0 mt-1 font-display text-3xl font-semibold tracking-[-0.025em] text-ink">
          Collections
        </h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-mid">
          Jump into the Atlas index by kind, host app, or tag. Counts reflect what is visible with
          your current safe-search setting.
        </p>
      </div>

      <section className="mb-8">
        <h2 className="mb-3 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Collections
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {collections.map((collection) => {
            const className =
              'group rounded-[3px] border border-rule bg-card p-4 no-underline transition hover:-translate-y-0.5 hover:border-ink-mid hover:bg-card-hover'
            const body = (
              <>
                <div className="flex items-start justify-between">
                  <span className="grid h-9 w-9 place-items-center rounded-[3px] border border-rule bg-paper-2 text-ink-mid">
                    {collection.tag ? (
                      <Gamepad2 className="h-4 w-4" aria-hidden />
                    ) : (
                      <AppWindow className="h-4 w-4" aria-hidden />
                    )}
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-ink-faint transition group-hover:text-accent" aria-hidden />
                </div>
                <div className="mt-3 font-display text-lg font-semibold tracking-[-0.01em] text-ink">
                  {collection.title}
                </div>
                <div className="text-[12px] text-ink-mid">
                  {collection.count} {collection.count === 1 ? 'entry' : 'entries'}
                  {collection.tag ? ` · #${collection.tag}` : ''}
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-mid">
                  {collection.description}
                </p>
              </>
            )
            return collection.tag ? (
              <Link
                data-freenet-no-intercept
                key={collection.slug}
                to="/tag/$tag"
                params={{ tag: collection.tag }}
                className={className}
              >
                {body}
              </Link>
            ) : (
              <Link
                data-freenet-no-intercept
                key={collection.slug}
                to="/collection/$slug"
                params={{ slug: collection.slug }}
                className={className}
              >
                {body}
              </Link>
            )
          })}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          By kind
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {kinds.map(([kind, list]) => (
            <Link data-freenet-no-intercept
              key={kind}
              to="/kind/$kind"
              params={{ kind: kind.toLowerCase() }}
              className="group rounded-[3px] border border-rule bg-card p-4 no-underline transition hover:-translate-y-0.5 hover:border-ink-mid hover:bg-card-hover"
            >
              <div className="flex items-start justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-[3px] border border-rule bg-paper-2 text-ink-mid">
                  <KindIcon kind={kind} className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-ink-faint transition group-hover:text-accent" aria-hidden />
              </div>
              <div className="mt-3 font-display text-lg font-semibold tracking-[-0.01em] text-ink">
                {kindLabel(kind)}
              </div>
              <div className="text-[12px] text-ink-mid">
                {list.length} {list.length === 1 ? 'entry' : 'entries'}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {list.slice(0, 3).map((e) => (
                  <span key={e.subject_id} className="truncate text-[11px] text-ink-faint">
                    {e.title}
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {appGroups.length > 0 ? (
        <section className="mb-8">
          <h2 className="mb-3 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Host apps in the registry
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {appGroups.map((app) => (
              <Link data-freenet-no-intercept
                key={app.slug}
                to="/app/$app"
                params={{ app: app.slug }}
                className="group rounded-[3px] border border-rule bg-card p-4 no-underline transition hover:-translate-y-0.5 hover:border-ink-mid hover:bg-card-hover"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-display text-base font-semibold text-ink">
                    <AppWindow className="h-4 w-4 text-ink-mid" aria-hidden />
                    {app.name}
                  </span>
                  <span className="rounded-full border border-rule bg-paper-2 px-2 py-0.5 font-mono text-[10px] text-ink-mid">
                    {app.count}
                  </span>
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-ink-faint">slug: {app.slug}</div>
                {app.contractId ? (
                  <div className="mt-2 truncate font-mono text-[10px] text-ink-faint" title={app.contractId}>
                    contract {app.contractId}
                  </div>
                ) : (
                  <div className="mt-2 text-[11px] text-warn">Not in registry yet</div>
                )}
                <div className="mt-3 text-[11.5px] text-accent-deep opacity-0 transition group-hover:opacity-100">
                  See entries →
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="m-0 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            <Hash className="mr-1 inline h-3 w-3" aria-hidden />
            Tags ({tags.length})
          </h2>
          <span className="text-[11px] text-ink-faint">Top {topTags.length} shown</span>
        </div>
        {topTags.length === 0 ? (
          <p className="text-[13px] text-ink-mid">No tags in the current index.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5 rounded-[3px] border border-rule bg-card p-4">
            {topTags.map(({ tag, count }) => (
              <Link data-freenet-no-intercept key={tag} to="/tag/$tag" params={{ tag }} className="no-underline">
                <TagPill tag={tag} count={count} />
              </Link>
            ))}
          </div>
        )}
        {tags.length > topTags.length ? (
          <details className="mt-3 rounded-[3px] border border-rule bg-card p-4">
            <summary className="cursor-pointer font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Show all {tags.length} tags
            </summary>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {tags.slice(topTags.length).map(({ tag, count }) => (
                <Link data-freenet-no-intercept key={tag} to="/tag/$tag" params={{ tag }} className="no-underline">
                  <TagPill tag={tag} count={count} />
                </Link>
              ))}
            </div>
          </details>
        ) : null}
      </section>
    </div>
  )
}

