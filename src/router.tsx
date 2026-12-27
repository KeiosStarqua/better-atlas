import {
  createHashHistory,
  createMemoryHistory,
  createRouter as createTanStackRouter,
} from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    // Hash history keeps the SPA routable inside Freenet's static web container
    // at any /v1/contract/web/<id>/ base path without server rewrites.
    history:
      typeof window === 'undefined'
        ? createMemoryHistory({ initialEntries: ['/'] })
        : createHashHistory(),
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
