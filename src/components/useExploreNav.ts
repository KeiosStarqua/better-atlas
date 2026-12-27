import { useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { exploreLocation, type HomeSearch } from '#/lib/route-search'

/** Navigate to the canonical Explore route for a set of filters. */
export function useExploreNav() {
  const navigate = useNavigate()
  return useCallback(
    (filters: HomeSearch, opts?: { replace?: boolean }) => {
      const loc = exploreLocation(filters)
      const replace = opts?.replace
      switch (loc.to) {
        case '/':
          return navigate({ to: '/', search: loc.search, replace })
        case '/search':
          return navigate({ to: '/search', search: loc.search, replace })
        case '/featured':
          return navigate({ to: '/featured', search: loc.search, replace })
        case '/kind/$kind':
          return navigate({ to: '/kind/$kind', params: loc.params, search: loc.search, replace })
        case '/app/$app':
          return navigate({ to: '/app/$app', params: loc.params, search: loc.search, replace })
        case '/tag/$tag':
          return navigate({ to: '/tag/$tag', params: loc.params, search: loc.search, replace })
      }
    },
    [navigate],
  )
}
