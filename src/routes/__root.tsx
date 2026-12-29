import { useEffect, useState } from 'react'
import { HeadContent, Link, Outlet, ScriptOnce, Scripts, createRootRoute, useRouter } from '@tanstack/react-router'
import { isFreenetShell, onShellMessage, setHash } from 'freenet-shell-bridge'
import { Shell } from '#/components/Shell'
import { fixRenderedHrefs } from '#/lib/app-history'
import { AtlasProvider, ClicksProvider, PreferencesProvider } from '#/lib/store'
import appCss from '../styles.css?url'

const THEME_INIT = `(function(){try{var t=localStorage.getItem('better-atlas.theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.setAttribute('data-theme',t)}catch(e){document.documentElement.setAttribute('data-theme','light')}})();`

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Better Atlas — Discover Freenet' },
      {
        name: 'description',
        content:
          'Better Atlas is a live, searchable frontend for the Atlas discovery index on Freenet.',
      },
      { name: 'theme-color', content: '#ece6d6' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      {
        rel: 'icon',
        href: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22%3E%3Crect width=%2232%22 height=%2232%22 fill=%22%23ece6d6%22/%3E%3Ctext x=%2216%22 y=%2223%22 font-family=%22sans-serif%22 font-size=%2222%22 font-weight=%22700%22 text-anchor=%22middle%22 fill=%22%230066cc%22%3EA%3C/text%3E%3C/svg%3E',
      },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
  notFoundComponent: NotFound,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <ScriptOnce>{THEME_INIT}</ScriptOnce>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function RootComponent() {
  const router = useRouter()
  // The SPA shell is prerendered at `/`, so hash deep links would hydrate with
  // the wrong route (stale menu active states/attrs). Render after hydration.
  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  useEffect(() => {
    const fix = () => {
      fixRenderedHrefs(document, router.history.createHref)
      if (isFreenetShell()) setHash(window.location.hash || '#/')
    }
    fix()
    const offRouter = router.subscribe('onResolved', fix)
    const offShell = onShellMessage((msg) => {
      if (msg.type !== 'hash') return
      void router.navigate({ href: msg.hash.slice(1) || '/', replace: true })
    })
    return () => {
      offRouter()
      offShell()
    }
  }, [router])
  if (!mounted) return null
  return (
    <PreferencesProvider>
      <AtlasProvider>
        <ClicksProvider>
          <Shell>
            <Outlet />
          </Shell>
        </ClicksProvider>
      </AtlasProvider>
    </PreferencesProvider>
  )
}

function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <div className="font-mono text-xs uppercase tracking-[0.16em] text-ink-faint">404</div>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
        Nothing here yet
      </h1>
      <p className="mt-2 text-ink-mid">
        This address does not match an entry in Atlas. Try searching or go back to Explore.
      </p>
      <Link data-freenet-no-intercept
        to="/"
        className="mt-5 inline-flex items-center gap-1.5 rounded-[4px] border border-ink bg-ink px-4 py-2 text-sm font-medium text-paper no-underline hover:bg-accent-deep"
      >
        Back to Explore
      </Link>
    </div>
  )
}
