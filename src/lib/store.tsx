import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { AtlasSnapshot } from './atlas'
import { BookmarkSync, type BookmarkSyncStatus } from './bookmarks-sync'
import {
  connectAtlas,
  connectClicks,
  type AtlasMeta,
  type AtlasStatus,
} from './freenet'

const STORAGE_THEME = 'better-atlas.theme'
const STORAGE_SAFE = 'better-atlas.safe-search'
const STORAGE_CLICK_COUNTS = 'better-atlas.click-counts'

type Theme = 'light' | 'dark'

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Freenet containers can run sandboxed without storage; keep in memory.
  }
}

interface AtlasContextValue {
  snapshot: AtlasSnapshot | null
  status: AtlasStatus
  statusDetail: string | null
  meta: AtlasMeta
  refreshing: boolean
  refresh: () => void
}

const AtlasContext = createContext<AtlasContextValue | null>(null)

export function AtlasProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AtlasSnapshot | null>(null)
  const [status, setStatus] = useState<AtlasStatus>('connecting')
  const [statusDetail, setStatusDetail] = useState<string | null>(null)
  const [meta, setMeta] = useState<AtlasMeta>({
    indexId: null,
    source: null,
    pointerError: null,
    updatedAt: null,
    stateBytes: 0,
  })
  const [refreshing, setRefreshing] = useState(false)
  const connRef = useRef<{ close: () => void; refresh: () => void } | null>(
    null,
  )

  useEffect(() => {
    const conn = connectAtlas({
      onSnapshot(next) {
        setSnapshot(next)
        setRefreshing(false)
      },
      onStatus(next, detail) {
        setStatus(next)
        setStatusDetail(detail ?? null)
        if (next === 'ready') setRefreshing(false)
      },
      onMeta(next) {
        setMeta(next)
      },
    })
    connRef.current = conn
    return () => {
      conn.close()
      connRef.current = null
    }
  }, [])

  const refresh = useCallback(() => {
    setRefreshing(true)
    connRef.current?.refresh()
  }, [])

  const value = useMemo<AtlasContextValue>(
    () => ({ snapshot, status, statusDetail, meta, refreshing, refresh }),
    [snapshot, status, statusDetail, meta, refreshing, refresh],
  )

  return <AtlasContext.Provider value={value}>{children}</AtlasContext.Provider>
}

export function useAtlas(): AtlasContextValue {
  const ctx = useContext(AtlasContext)
  if (!ctx) throw new Error('useAtlas must be used inside AtlasProvider')
  return ctx
}

interface PreferencesContextValue {
  theme: Theme
  toggleTheme: () => void
  safeSearch: boolean
  setSafeSearch: (on: boolean) => void
  clickCounts: boolean
  setClickCounts: (on: boolean) => void
  prefsReady: boolean
  saved: Set<string>
  toggleSaved: (id: string) => void
  clearSaved: () => void
  bookmarkStatus: BookmarkSyncStatus
  bookmarkDetail: string | null
  bookmarkContractId: string | null
  bookmarkStoragePersistent: boolean
  exportBookmarkRecovery: () => Promise<{ key: string; phrase: string }>
  restoreBookmarkRecovery: (text: string) => Promise<void>
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function PreferencesProvider({ children }: { children: ReactNode }) {
  // Initial render matches the prerendered shell; persisted preferences sync in
  // an effect so SSR and the first client render never disagree.
  const [theme, setTheme] = useState<Theme>('light')
  const [prefsReady, setPrefsReady] = useState(false)
  const [safeSearch, setSafeSearchState] = useState(true)
  const [clickCounts, setClickCountsState] = useState(true)
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [bookmarkStatus, setBookmarkStatus] =
    useState<BookmarkSyncStatus>('local')
  const [bookmarkDetail, setBookmarkDetail] = useState<string | null>(null)
  const [bookmarkContractId, setBookmarkContractId] = useState<string | null>(
    null,
  )
  const [bookmarkStoragePersistent, setBookmarkStoragePersistent] =
    useState(true)
  const bookmarkSyncRef = useRef<BookmarkSync | null>(null)

  useEffect(() => {
    const attr = document.documentElement.getAttribute('data-theme')
    const stored = readStorage(STORAGE_THEME)
    const resolved: Theme =
      attr === 'dark' || attr === 'light'
        ? attr
        : stored === 'dark' || stored === 'light'
          ? stored
          : window.matchMedia?.('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
    setTheme(resolved)
    setSafeSearchState(readStorage(STORAGE_SAFE) !== 'off')
    setClickCountsState(readStorage(STORAGE_CLICK_COUNTS) !== 'off')
    setPrefsReady(true)
  }, [])

  useEffect(() => {
    const sync = new BookmarkSync(
      (state) => {
        setSaved(new Set(state.items.map((item) => item.id)))
        setBookmarkContractId(state.contractId)
        setBookmarkStoragePersistent(state.persistentStorage)
      },
      (status, detail) => {
        setBookmarkStatus(status)
        setBookmarkDetail(detail)
      },
    )
    bookmarkSyncRef.current = sync
    sync.start()
    return () => {
      sync.dispose()
      bookmarkSyncRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!prefsReady) return
    document.documentElement.setAttribute('data-theme', theme)
    writeStorage(STORAGE_THEME, theme)
  }, [theme, prefsReady])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
  }, [])

  const setSafeSearch = useCallback((on: boolean) => {
    setSafeSearchState(on)
    writeStorage(STORAGE_SAFE, on ? 'on' : 'off')
  }, [])

  const setClickCounts = useCallback((on: boolean) => {
    setClickCountsState(on)
    writeStorage(STORAGE_CLICK_COUNTS, on ? 'on' : 'off')
  }, [])

  const toggleSaved = useCallback((id: string) => {
    bookmarkSyncRef.current?.toggle(id)
  }, [])

  const clearSaved = useCallback(() => {
    bookmarkSyncRef.current?.clear()
  }, [])

  const exportBookmarkRecovery = useCallback(async () => {
    const sync = bookmarkSyncRef.current
    if (!sync) throw new Error('Bookmark storage is not ready yet')
    return sync.exportRecovery()
  }, [])

  const restoreBookmarkRecovery = useCallback(async (text: string) => {
    const sync = bookmarkSyncRef.current
    if (!sync) throw new Error('Bookmark storage is not ready yet')
    await sync.restoreRecovery(text)
  }, [])

  const value = useMemo<PreferencesContextValue>(
    () => ({
      theme,
      toggleTheme,
      safeSearch,
      setSafeSearch,
      clickCounts,
      setClickCounts,
      prefsReady,
      saved,
      toggleSaved,
      clearSaved,
      bookmarkStatus,
      bookmarkDetail,
      bookmarkContractId,
      bookmarkStoragePersistent,
      exportBookmarkRecovery,
      restoreBookmarkRecovery,
    }),
    [
      theme,
      toggleTheme,
      safeSearch,
      setSafeSearch,
      clickCounts,
      setClickCounts,
      prefsReady,
      saved,
      toggleSaved,
      clearSaved,
      bookmarkStatus,
      bookmarkDetail,
      bookmarkContractId,
      bookmarkStoragePersistent,
      exportBookmarkRecovery,
      restoreBookmarkRecovery,
    ],
  )

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx)
    throw new Error('usePreferences must be used inside PreferencesProvider')
  return ctx
}

interface ClicksContextValue {
  counts: Map<string, number> | null
  recordClick: (subjectId: string) => Promise<void>
}

const ClicksContext = createContext<ClicksContextValue | null>(null)

export function ClicksProvider({ children }: { children: ReactNode }) {
  const { clickCounts, prefsReady } = usePreferences()
  const [counts, setCounts] = useState<Map<string, number> | null>(null)
  const connRef = useRef<{
    close: () => void
    record: (subjectId: string) => Promise<void>
  } | null>(null)

  useEffect(() => {
    if (!prefsReady) return
    if (!clickCounts) {
      setCounts(null)
      return
    }
    const conn = connectClicks({
      onCounts(next) {
        setCounts(next)
      },
    })
    connRef.current = conn
    return () => {
      conn.close()
      connRef.current = null
    }
  }, [clickCounts, prefsReady])

  const recordClick = useCallback(
    (subjectId: string): Promise<void> => {
      if (!prefsReady || !clickCounts) return Promise.resolve()
      setCounts((prev) => {
        if (!prev) return prev
        const next = new Map(prev)
        next.set(subjectId, (next.get(subjectId) ?? 0) + 1)
        return next
      })
      const ack = connRef.current?.record(subjectId) ?? Promise.resolve()
      // Never hold navigation hostage to a slow/unreachable node.
      return Promise.race([
        ack,
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ])
    },
    [clickCounts, prefsReady],
  )

  const value = useMemo<ClicksContextValue>(
    () => ({ counts, recordClick }),
    [counts, recordClick],
  )

  return (
    <ClicksContext.Provider value={value}>{children}</ClicksContext.Provider>
  )
}

export function useClicks(): ClicksContextValue {
  const ctx = useContext(ClicksContext)
  if (!ctx) throw new Error('useClicks must be used inside ClicksProvider')
  return ctx
}
