import {
  createMemoryHistory,
  createRouter as createTanStackRouter,
} from '@tanstack/react-router'
import { createAppHashHistory } from './lib/app-history'
import { stripGatewayParams } from './lib/atlas'
import { incomingSearch } from './lib/collections'
import {
  exploreHash,
  joinTags,
  parseExplorePath,
  splitTags,
  type HomeSearch,
} from './lib/route-search'
import { routeTree } from './routeTree.gen'

/**
 * Query params passed from the gateway origin into the iframe (`?collection=game`,
 * `?tags=game&sort=newest`, ...) are turned into the canonical hash route once at
 * boot and removed, so they do not stick as search filters on later navigation.
 */
function consumeIncomingSearch() {
  const { pathname, search, hash } = window.location
  if (!search) return
  const filters = incomingSearch(search)
  if (!filters) {
    // Hash history appends location.search to hash routes, so a leftover
    // ?__sandbox=1 corrupts every route's query string (e.g. q on /search).
    const href = `${pathname}${search}`
    const clean = stripGatewayParams(href)
    if (clean === href) return
    try {
      window.history.replaceState(window.history.state, '', `${clean}${hash}`)
    } catch {
      // Opaque-origin sandbox may block replacing the frame URL.
    }
    return
  }
  const rootHash = !hash || hash === '#' || hash === '#/' || hash === '#/?'
  let target = exploreHash(filters)
  if (!rootHash) {
    const raw = hash.slice(1)
    const q = raw.indexOf('?')
    const path = q === -1 ? raw : raw.slice(0, q)
    const existing = parseExplorePath(path, new URLSearchParams(q === -1 ? '' : raw.slice(q + 1)))
    const merged: HomeSearch = existing
      ? {
          ...existing,
          ...filters,
          tags: joinTags([...splitTags(existing.tags), ...splitTags(filters.tags)]),
        }
      : {}
    target = existing ? exploreHash(merged) : raw
  }
  try {
    window.history.replaceState(window.history.state, '', `${pathname}#${target}`)
  } catch {
    // Opaque-origin sandbox may block replacing the frame URL.
  }
}

export function getRouter() {
  if (typeof window !== 'undefined') consumeIncomingSearch()
  const router = createTanStackRouter({
    routeTree,
    // Hash history keeps the SPA routable inside Freenet's static web container
    // at any /v1/contract/web/<id>/ base path without server rewrites.
    history:
      typeof window === 'undefined'
        ? createMemoryHistory({ initialEntries: ['/'] })
        : createAppHashHistory(),
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
