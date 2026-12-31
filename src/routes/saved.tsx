import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  ExternalLink,
  Globe,
  KeyRound,
  Trash2,
  Upload,
} from 'lucide-react'
import { EntryCardGrid } from '#/components/EntryCard'
import { CopyButton } from '#/components/ui'
import { passesSafeSearch } from '#/lib/atlas'
import {
  customBookmarkFromInput,
  parseCustomBookmark,
  type CustomBookmark,
} from '#/lib/custom-bookmarks'
import { fetchPreviewTitle } from '#/lib/link-preview'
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
    exportBookmarkRecovery,
    restoreBookmarkRecovery,
  } = usePreferences()
  const entries = snapshot?.entries ?? []
  const apps = snapshot?.apps ?? {}
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [panel, setPanel] = useState<'recovery' | 'restore' | null>(null)
  const [recovery, setRecovery] = useState<{
    key: string
    phrase: string
  } | null>(null)
  const [recoveryInput, setRecoveryInput] = useState('')
  const [linkInput, setLinkInput] = useState('')

  const savedEntries = useMemo(() => {
    return entries
      .filter((e) => saved.has(e.subject_id))
      .filter((e) => passesSafeSearch(e, safeSearch))
      .sort((a, b) => b.added_at - a.added_at)
  }, [entries, saved, safeSearch])

  const customBookmarks = useMemo(() => {
    return [...saved]
      .map(parseCustomBookmark)
      .filter((bookmark) => bookmark !== null)
      .sort((a, b) => a.href.localeCompare(b.href))
  }, [saved])

  const totalSaved = savedEntries.length + customBookmarks.length

  const hiddenCount = entries.filter(
    (e) => saved.has(e.subject_id) && !passesSafeSearch(e, safeSearch),
  ).length

  const handleAddLink = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setNotice(null)
    try {
      const bookmark = customBookmarkFromInput(linkInput)
      if (saved.has(bookmark.id)) {
        setNotice('That link is already saved.')
        setLinkInput('')
        return
      }
      toggleSaved(bookmark.id)
      setLinkInput('')
      setNotice('Link saved.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save that link',
      )
    }
  }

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

  const handleShowRecovery = async () => {
    setError(null)
    setNotice(null)
    try {
      setRecovery(await exportBookmarkRecovery())
      setPanel('recovery')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create recovery phrase',
      )
    }
  }

  const handleRestore = async () => {
    if (!recoveryInput.trim()) return
    setError(null)
    setNotice(null)
    try {
      await restoreBookmarkRecovery(recoveryInput)
      setRecoveryInput('')
      setPanel(null)
      setNotice('Saved entries restored from your recovery phrase.')
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not restore saved entries',
      )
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
            {totalSaved === 0
              ? 'Bookmark entries to save them in your own Freenet contract.'
              : `${totalSaved} saved in your own Freenet contract — owner-signed, readable by anyone with its contract id.`}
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
                <CopyButton
                  value={bookmarkContractId}
                  label="Copy contract id"
                />
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (panel === 'recovery' && recovery) setPanel(null)
              else void handleShowRecovery()
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-ink-mid hover:text-ink"
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden />
            Recovery phrase
          </button>
          <button
            type="button"
            onClick={() => setPanel(panel === 'restore' ? null : 'restore')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-ink-mid hover:text-ink"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden />
            Restore
          </button>
          {saved.size > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Clear all saved entries in your contract?'))
                  clearSaved()
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-rule bg-card px-3 py-1.5 text-[12px] text-ink-mid transition hover:border-danger hover:text-danger"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              Clear all
            </button>
          ) : null}
        </div>
      </div>

      <form onSubmit={handleAddLink} className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="bookmark-link-input" className="sr-only">
          Save a Freenet contract id or URL
        </label>
        <input
          id="bookmark-link-input"
          type="text"
          value={linkInput}
          onChange={(event) => setLinkInput(event.target.value)}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="Paste a Freenet contract id or URL to bookmark"
          className="min-w-0 flex-1 rounded-[3px] border border-rule bg-card px-2.5 py-1.5 font-mono text-[12px] text-ink outline-none focus:border-ink-mid"
        />
        <button
          type="submit"
          disabled={!linkInput.trim()}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-ink bg-ink px-3 py-1.5 text-[12px] font-medium text-paper transition hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-50"
        >
          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden />
          Save link
        </button>
      </form>

      {!bookmarkStoragePersistent ? (
        <p className="mb-4 rounded-[3px] border border-accent/40 bg-accent-soft/30 px-3 py-2 text-[12px] leading-relaxed text-ink-mid">
          Browser storage is unavailable in this Freenet sandbox. Your bookmark
          key is kept in this Freenet node&apos;s local delegate secret store so
          reloads keep working; save your recovery phrase to move devices or
          recover if the node is reset.
        </p>
      ) : null}
      {panel === 'recovery' && recovery ? (
        <div className="mb-4 rounded-[3px] border border-accent/40 bg-paper-2 px-4 py-3 text-[12px] leading-relaxed text-ink-mid">
          <div className="flex items-center justify-between gap-2">
            <p className="m-0 font-medium text-ink">Recovery phrase</p>
            <CopyButton value={recovery.phrase} label="Copy phrase" />
          </div>
          <p className="mt-1 font-mono text-[13px] break-words text-ink">
            {recovery.phrase}
          </p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <p className="m-0 font-medium text-ink">Private key</p>
            <CopyButton value={recovery.key} label="Copy key" />
          </div>
          <p className="mt-1 font-mono text-[12px] break-all text-ink">
            {recovery.key}
          </p>
          <p className="mt-2 text-ink-faint">
            Paste either one on another device under Restore — your saved
            entries live in your Freenet contract, so the phrase is all you
            need. Anyone with it can read and edit your saved list; keep it
            secret.
          </p>
        </div>
      ) : null}
      {panel === 'restore' ? (
        <div className="mb-4 rounded-[3px] border border-rule bg-paper-2 px-4 py-3 text-[12px] text-ink-mid">
          <label htmlFor="recovery-input" className="font-medium text-ink">
            Paste your 24-word recovery phrase or private key
          </label>
          <textarea
            id="recovery-input"
            rows={3}
            value={recoveryInput}
            onChange={(event) => setRecoveryInput(event.target.value)}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            className="mt-2 w-full resize-y rounded-[3px] border border-rule bg-card px-2 py-1.5 font-mono text-[12px] text-ink outline-none focus:border-ink-mid"
            placeholder="word word word … or private key"
          />
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleRestore()}
              disabled={!recoveryInput.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border border-ink bg-ink px-3 py-1.5 text-[12px] font-medium text-paper transition hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-50"
            >
              Restore
            </button>
            <p className="m-0 text-ink-faint">
              Switch this device to the recovery key and load that
              contract&apos;s saved entries.
            </p>
          </div>
        </div>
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

      {totalSaved === 0 ? (
        <div className="rounded-[3px] border border-dashed border-rule bg-paper-2/60 px-6 py-12 text-center">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full border border-rule bg-card text-ink-mid">
            <Bookmark className="mx-auto h-5 w-5" aria-hidden />
          </div>
          <h2 className="mt-3 font-display text-lg font-semibold text-ink">
            No saved entries yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-ink-mid">
            Tap the bookmark icon on any card or detail page to save it here.
            You can also paste a contract id or URL above to bookmark a page
            that is not in Atlas. Entries are stored in your own Freenet
            contract; save your recovery phrase to restore them on another
            device.
          </p>
          <Link
            data-freenet-no-intercept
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
              Some saved entries are hidden because safe search is on and their
              landing is not classified as general. Turn safe search off in the
              sidebar to see them.
            </p>
          ) : null}
          {customBookmarks.length > 0 ? (
            <div className="mb-6">
              <h2 className="mb-3 font-display text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Saved links
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {customBookmarks.map((bookmark) => (
                  <CustomBookmarkCard
                    key={bookmark.id}
                    bookmark={bookmark}
                    onRemove={() => toggleSaved(bookmark.id)}
                  />
                ))}
              </div>
            </div>
          ) : null}
          {savedEntries.length > 0 ? (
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
          ) : null}
        </div>
      )}
    </div>
  )
}

function CustomBookmarkCard({
  bookmark,
  onRemove,
}: {
  bookmark: CustomBookmark
  onRemove: () => void
}) {
  const [previewTitle, setPreviewTitle] = useState<string | null>(null)

  useEffect(() => {
    if (bookmark.kind !== 'freenet') return
    let cancelled = false
    void fetchPreviewTitle(bookmark.href).then((title) => {
      if (!cancelled && title) setPreviewTitle(title)
    })
    return () => {
      cancelled = true
    }
  }, [bookmark.kind, bookmark.href])

  const title = previewTitle ?? bookmark.title

  return (
    <article className="flex flex-col justify-between gap-3 overflow-hidden rounded-[3px] border border-rule bg-card p-4 transition hover:border-ink-mid hover:bg-card-hover">
      <div className="min-w-0">
        <span className="mb-1.5 inline-flex items-center gap-1 rounded-[4px] border border-rule bg-paper-2 px-1.5 py-0.5 font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-mid">
          {bookmark.kind === 'freenet' ? (
            <Globe className="h-3 w-3" aria-hidden />
          ) : (
            <ExternalLink className="h-3 w-3" aria-hidden />
          )}
          {bookmark.kind === 'freenet' ? 'Freenet link' : 'Web link'}
        </span>
        <h3
          className="truncate font-display text-[15px] font-semibold text-ink"
          title={title}
        >
          {title}
        </h3>
        <p
          className="mt-1 line-clamp-2 break-all text-[12px] text-ink-mid"
          title={bookmark.href}
        >
          {bookmark.detail}
        </p>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-rule-soft pt-2.5">
        <a
          href={bookmark.href}
          target={bookmark.kind === 'external' ? '_blank' : '_self'}
          rel={bookmark.kind === 'external' ? 'noopener noreferrer' : undefined}
          className="inline-flex items-center gap-1 rounded-[5px] border border-rule bg-card px-2.5 py-1 text-xs font-medium text-ink no-underline transition hover:border-ink-mid hover:bg-paper-2"
        >
          Open
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </a>
        <button
          type="button"
          onClick={onRemove}
          className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-rule bg-paper-2 px-2 py-1 text-[11px] text-ink-mid transition hover:border-danger hover:text-danger"
          aria-label={`Remove ${title} from saved`}
        >
          <Trash2 className="h-3 w-3" aria-hidden /> Remove
        </button>
      </div>
    </article>
  )
}
