import { redirect } from '@tanstack/react-router'
import { exploreLocation, type HomeSearch } from './route-search'

/**
 * Every Explore route calls this from `beforeLoad`: if the filters it carries
 * belong on another route (old `/?kind=room` links, two facets on a facet page,
 * mixed-case params), redirect to the canonical one.
 */
export function enforceCanonical(
  self: string,
  selfParams: Record<string, string>,
  filters: HomeSearch,
) {
  const loc = exploreLocation(filters)
  const params = 'params' in loc ? loc.params : {}
  if (loc.to === self && JSON.stringify(params) === JSON.stringify(selfParams)) return
  throw redirect({ ...loc, replace: true } as never)
}
