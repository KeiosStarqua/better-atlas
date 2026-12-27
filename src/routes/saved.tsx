import { useMemo } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Bookmark, Trash2 } from 'lucide-react'
import { EntryCardGrid } from '#/components/EntryCard'
import { passesSafeSearch } from '#/lib/atlas'
import { useAtlas, usePreferences } from '#/lib/store'

export const Route = createFileRoute('/saved')({
  component: SavedPage,
})

function SavedPage() {
  const { snapshot } = useAtlas()
  const { saved, safeSearch, clearSaved, toggleSaved } = usePreferences()
  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}

  const savedEntries = useMemo(() => {
    return entries
      .filter((e) => saved.has(e.subject_id))
      .filter((e) => passesSafeSearch(e, safeSearch))
      .sort((a, b) => b.added_at - a.added_at)
  }, [entries, saved, safeSearch])

  const hiddenCount = entries.filter(
    (e) => saved.has(e.subject_id) && !passesSafeSearch(e, safeSearch),
  ).length

  return (
    <div className="animate-fade-up">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-4">
        <div>
          <div className="flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            <Bookmark className="h-3.5 w-3.5 text-accent" aria-hidden />
            Your local collection
          </div>
          <h1 className="m-0 mt-1 font-display text-3xl font-semibold tracking-[-0.025em] text-ink">
            Saved entries
          </h1>
          <p className="mt-1 text-[13px] text-ink-mid">
            {savedEntries.length === 0
              ? 'Bookmark entries to keep them handy on this device.'
              : `${savedEntries.length} saved on this device — stored in localStorage, never sent anywhere.`}
            {hiddenCount > 0
              ? ` ${hiddenCount} hidden by safe search.`
              : ''}
          </p>
        </div>
        {saved.size > 0 ? (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Clear all saved entries on this device?')) clearSaved()
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-danger hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            Clear all
          </button>
        ) : null}
      </div>

      {savedEntries.length === 0 ? (
        <div className="rounded-[3px] border border-dashed border-rule bg-paper-2/60 px-6 py-12 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full border border-rule bg-card text-ink-mid">
            <Bookmark className="mx-auto h-5 w-5" aria-hidden />
          </div>
          <h2 className="mt-3 font-display text-lg font-semibold text-ink">No saved entries yet</h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-ink-mid">
            Tap the bookmark icon on any card or detail page to save it here. Saved entries survive
            reloads on this device when storage is available.
          </p>
          <Link data-freenet-no-intercept
            to="/"
            className="mt-4 inline-flex items-center gap-1.5 rounded-[3px] border border-ink bg-ink px-4 py-2 text-sm font-medium text-paper no-underline hover:bg-accent-deep"
          >
            Explore entries
          </Link>
        </div>
      ) : (
        <div>
          {hiddenCount > 0 ? (
            <p className="mb-4 rounded-[3px] border border-rule bg-paper-2 px-3 py-2 text-[12px] text-ink-mid">
              Some saved entries are hidden because safe search is on and their landing is not
              classified as general. Turn safe search off in the sidebar to see them.
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {savedEntries.map((entry) => (
              <div key={entry.subject_id} className="relative group/save">
                <EntryCardGrid entry={entry} apps={apps} />
                <button
                  type="button"
                  onClick={() => toggleSaved(entry.subject_id)}
                  className="absolute right-2 top-2 z-10 inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-white/30 bg-black/35 px-1.5 py-0.5 text-[10px] text-white opacity-0 transition hover:bg-black/55 group-hover/save:opacity-100"
                  aria-label={`Remove ${entry.title} from saved`}
                >
                  <Trash2 className="h-3 w-3" aria-hidden /> Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
