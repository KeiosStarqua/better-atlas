import { useEffect, useState, type ReactNode } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { Bookmark, Menu, Moon, Sun } from 'lucide-react'
import { truncateMiddle } from '#/lib/format'
import { useAtlas, usePreferences } from '#/lib/store'
import { SearchBox } from './SearchBox'
import { Sidebar } from './Sidebar'
import { StatusDot } from './ui'

export function Shell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { theme, toggleTheme, saved } = usePreferences()
  const { status, meta } = useAtlas()

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  return (
    <div className="relative z-[2] lg:grid lg:grid-cols-[268px_minmax(0,1fr)]">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex min-h-screen min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-rule bg-paper/90 px-3 backdrop-blur-md sm:gap-3 sm:px-5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[3px] border border-rule bg-card text-ink-2 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" aria-hidden />
          </button>
          <SearchBox />
          <Link data-freenet-no-intercept
            to="/saved"
            className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] border border-rule bg-card text-ink-mid transition hover:border-ink-mid hover:text-ink"
            aria-label={`Saved entries (${saved.size})`}
            title="Saved entries"
          >
            <Bookmark className="h-4 w-4" aria-hidden />
            {saved.size > 0 ? (
              <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full border border-paper bg-accent px-0.5 font-mono text-[9px] leading-none text-white">
                {saved.size}
              </span>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[3px] border border-rule bg-card text-ink-mid transition hover:border-ink-mid hover:text-ink"
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            title={theme === 'light' ? 'Dark mode' : 'Light mode'}
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" aria-hidden />
            ) : (
              <Sun className="h-4 w-4" aria-hidden />
            )}
          </button>
        </header>
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="mt-6 border-t border-rule px-4 py-4 sm:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-1.5 text-[11px] leading-5 text-ink-faint sm:flex-row sm:items-center sm:justify-between">
            <p className="m-0 max-w-2xl">
              Better Atlas reads the public Atlas discovery index on Freenet. A listing is not an
              endorsement; open links at your own discretion.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px]">
              <span className="inline-flex items-center gap-1.5">
                <StatusDot
                  tone={status === 'ready' ? 'good' : status === 'retrying' || status === 'error' ? 'warn' : 'accent'}
                  pulse={status !== 'ready'}
                />
                {status === 'ready' ? 'connected' : status}
              </span>
              {meta.indexId ? <span title={meta.indexId}>index {truncateMiddle(meta.indexId, 5)}</span> : null}
              <Link data-freenet-no-intercept to="/about" className="text-ink-faint underline-offset-2 hover:text-ink hover:underline">
                about
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}
