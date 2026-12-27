import { useMemo, useRef, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Bookmark, Download, Trash2, Upload } from 'lucide-react'
import { EntryCardGrid } from '#/components/EntryCard'
import { CopyButton } from '#/components/ui'
import { passesSafeSearch } from '#/lib/atlas'
import { useAtlas, usePreferences } from '#/lib/store'

export const Route = createFileRoute('/saved')({
  component: SavedPage,
})

function SavedPage() {
  const { snapshot } = useAtlas()
  const {
    saved,
    safeSearch,
    clearSaved,
    toggleSaved,
    bookmarkStatus,
    bookmarkDetail,
    bookmarkContractId,
    bookmarkStoragePersistent,
    exportBookmarkBackup,
    restoreBookmarkBackup,
  } = usePreferences()
  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const savedEntries = useMemo(() => {
    return entries
      .filter((e) => saved.has(e.subject_id))
      .filter((e) => passesSafeSearch(e, safeSearch))
      .sort((a, b) => b.added_at - a.added_at)
  }, [entries, saved, safeSearch])

  const hiddenCount = entries.filter(
    (e) => saved.has(e.subject_id) && !passesSafeSearch(e, safeSearch),
  ).length

  const statusLabel =
    bookmarkStatus === 'ready'
      ? 'Synced with your contract'
      : bookmarkStatus === 'connecting'
        ? 'Connecting to node…'
        : bookmarkStatus === 'syncing'
          ? 'Syncing contract…'
          : bookmarkStatus === 'error'
            ? 'Offline — saved locally, will retry'
            : 'Local only until you save an entry'

  const handleBackup = async () => {
    setError(null)
    setNotice(null)
    try {
      const json = await exportBookmarkBackup()
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `better-atlas-bookmarks-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Backup downloaded. It includes your private key — keep it secret.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create backup')
    }
  }

  const handleRestoreFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setNotice(null)
    try {
      const text = await file.text()
      await restoreBookmarkBackup(text)
      setNotice('Backup restored and queued to your contract.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore backup')
    }
  }

  return (
    <div className="animate-fade-up">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-4">
        <div>
          <div className="flex items-center gap-2 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            <Bookmark className="h-3.5 w-3.5 text-accent" aria-hidden />
            Your personal contract
          </div>
          <h1 className="m-0 mt-1 font-display text-3xl font-semibold tracking-[-0.025em] text-ink">
            Saved entries
          </h1>
          <p className="mt-1 text-[13px] text-ink-mid">
            {savedEntries.length === 0
              ? 'Bookmark entries to save them in your own Freenet contract.'
              : `${savedEntries.length} saved in your own Freenet contract — owner-signed, readable by anyone with its contract id.`}
            {hiddenCount > 0 ? ` ${hiddenCount} hidden by safe search.` : ''}
          </p>
          <p className="mt-1.5 text-[12px] text-ink-faint">
            {statusLabel}
            {bookmarkDetail ? ` — ${bookmarkDetail}` : ''}
            {bookmarkContractId ? (
              <>
                {' · '}
                <span className="font-mono" title={bookmarkContractId}>
                  {bookmarkContractId.slice(0, 14)}…
                </span>{' '}
                <CopyButton value={bookmarkContractId} label="Copy contract id" />
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleBackup()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-ink-mid hover:text-ink"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            Back up
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-ink-mid hover:text-ink"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden />
            Restore
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              void handleRestoreFile(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          {saved.size > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear all saved entries in your contract?')) clearSaved()
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-danger hover:text-danger"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Clear all
            </button>
          ) : null}
        </div>
      </div>

      {!bookmarkStoragePersistent ? (
        <p className="mb-4 rounded-[3px] border border-accent/40 bg-accent-soft/30 px-3 py-2 text-[12px] leading-relaxed text-ink-mid">
          Browser storage is unavailable in this Freenet sandbox. Your bookmark key is kept in
          this Freenet node&apos;s local delegate secret store so reloads keep working; download a
          backup to move devices or recover if the node is reset.
        </p>
      ) : null}
      {notice ? (
        <p className="mb-4 rounded-[3px] border border-rule bg-paper-2 px-3 py-2 text-[12px] text-ink-mid">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="mb-4 rounded-[3px] border border-danger/40 bg-paper-2 px-3 py-2 text-[12px] text-danger">
          {error}
        </p>
      ) : null}

      {savedEntries.length === 0 ? (
        <div className="rounded-[3px] border border-dashed border-rule bg-paper-2/60 px-6 py-12 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full border border-rule bg-card text-ink-mid">
            <Bookmark className="mx-auto h-5 w-5" aria-hidden />
          </div>
          <h2 className="mt-3 font-display text-lg font-semibold text-ink">No saved entries yet</h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-ink-mid">
            Tap the bookmark icon on any card or detail page to save it here. Entries are stored in
            your own Freenet contract; back up the file to restore them on another device.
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
