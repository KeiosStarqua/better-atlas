import { joinTags, splitTags, validateHomeSearch } from './route-search'
import type { HomeSearch } from './route-search'

export interface Collection {
  slug: string
  title: string
  tag: string
  description: string
}

/** Curated collections shown on the Collections page. */
export const COLLECTIONS: Array<Collection> = [
  {
    slug: 'game',
    title: 'Games',
    tag: 'game',
    description: 'Games, playful sites and experiments tagged #game on Freenet.',
  },
]

export function collectionBySlug(slug: string | null | undefined): Collection | undefined {
  const key = slug?.trim().toLowerCase()
  return key ? COLLECTIONS.find((c) => c.slug === key) : undefined
}

export function collectionFilters(slug: string | null | undefined): HomeSearch | null {
  const collection = collectionBySlug(slug)
  return collection ? { tags: collection.tag } : null
}

/**
 * Reads Explore filters forwarded into the iframe by the gateway's query string
 * (`?collection=game`, `?tags=game&sort=newest`, ...). Returns null when none apply.
 */
export function incomingSearch(search: string): HomeSearch | null {
  if (!search || search === '?') return null
  const params = new URLSearchParams(search)
  const base = validateHomeSearch(Object.fromEntries(params.entries()))
  const collection = collectionFilters(params.get('collection'))
  const tags = joinTags([
    ...splitTags(collection?.tags),
    ...splitTags(base.tags),
    ...splitTags(params.get('tag') ?? undefined),
  ])
  const filters = validateHomeSearch({ ...base, tags })
  return Object.values(filters).some((value) => value !== undefined) ? filters : null
}
