import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { Search, X } from 'lucide-react'
import type { HomeSearch } from '#/lib/route-search'
import { Kbd } from './ui'

export function useUrlSearchParams(): URLSearchParams {
  const searchStr = useRouterState({ select: (s) => s.location.searchStr })
  return useMemo(() => new URLSearchParams(searchStr), [searchStr])
}

export function SearchBox() {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const params = useUrlSearchParams()
  const urlQ = params.get('q') ?? ''
  const [value, setValue] = useState(urlQ)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setValue(urlQ)
  }, [urlQ])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const go = (next: string, replace: boolean) => {
    setValue(next)
    if (pathname === '/') {
      navigate({
        to: '/',
        search: (prev) => ({ ...(prev as HomeSearch), q: next.trim() || undefined }),
        replace,
      })
    } else if (!replace) {
      navigate({ to: '/', search: { q: next.trim() || undefined } })
    }
  }

  return (
    <form
      className="group relative min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault()
        go(value, false)
        inputRef.current?.blur()
      }}
    >
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint transition group-focus-within:text-accent"
        aria-hidden
      />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => go(e.target.value, true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (value) go('', true)
            else inputRef.current?.blur()
          }
        }}
        aria-label="Search Atlas"
        placeholder="Search apps, rooms, sites, tags…"
        className="h-9 w-full rounded-[3px] border border-rule bg-card pl-9 pr-16 font-sans text-[13.5px] text-ink outline-none transition placeholder:text-ink-faint focus:border-ink-mid focus:bg-paper-2 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            go('', true)
            inputRef.current?.focus()
          }}
          className="absolute right-9 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[3px] text-ink-faint hover:bg-paper-2 hover:text-ink"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
      <span className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 items-center gap-1 sm:inline-flex">
        <Kbd>/</Kbd>
      </span>
    </form>
  )
}
