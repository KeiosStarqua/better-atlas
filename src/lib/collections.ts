import type { IndexEntry } from './atlas'
import { joinTags, splitTags, validateHomeSearch } from './route-search'
import type { HomeSearch } from './route-search'

export interface Collection {
  slug: string
  title: string
  tag?: string
  contracts?: Array<string>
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
  {
    slug: 'keios-apps',
    title: 'Apps by Keios',
    contracts: [
      // Better Atlas
      'BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy',
      // Better River
      'HY5wV8vCmrUbdsDSyyfoUA3P3eiGLi1Wwo2hVVETzQUF',
      // Fimgur
      'CJ36vAjzmxZ4L1NhLQBaT81jaPmjG1bXuaZATQvnNRbU',
      // Freecord
      '8CxZ1CvAiktBLzFFj3Qv14pxgkMcGfE1kGoGHTwodX68',
      // FreeWorld
      '8bfSiLB3am2ubgsW6Xj4EYnuFo2QUmpUsimaNqda4ovR',
      // FreeHistory
      'EQ4SDWgZNpXGGjuaUHXEXdKAkS4Gt2fKg5gBs4wMhFf2',
      // FreePass
      '2aeTheyNvQuPFPBcqgnVC7GdsaQKYWW2Gfba1pKDDt25',
    ],
    description: 'Sites and apps built by Keios on Freenet.',
  },
]

export function collectionBySlug(slug: string | null | undefined): Collection | undefined {
  const key = slug?.trim().toLowerCase()
  return key ? COLLECTIONS.find((c) => c.slug === key) : undefined
}

export function collectionMatches(collection: Collection, entry: IndexEntry): boolean {
  if (collection.tag) {
    return entry.tags.some((tag) => tag.trim().toLowerCase() === collection.tag)
  }
  if (collection.contracts) {
    return (
      'Freenet' in entry.locator &&
      collection.contracts.includes(entry.locator.Freenet.contract_id)
    )
  }
  return false
}

export function collectionFilters(slug: string | null | undefined): HomeSearch | null {
  const collection = collectionBySlug(slug)
  if (!collection) return null
  return collection.tag ? { tags: collection.tag } : { collection: collection.slug }
}

/**
 * Reads Explore filters forwarded into the iframe by the gateway's query string
 * (`?collection=game`, `?tags=game&sort=newest`, ...). Returns null when none apply.
 */
export function incomingSearch(search: string): HomeSearch | null {
  if (!search || search === '?') return null
  const params = new URLSearchParams(search)
  const raw = Object.fromEntries(params.entries())
  delete raw.collection
  const base = validateHomeSearch(raw)
  const target = collectionFilters(params.get('collection'))
  const tags = joinTags([
    ...splitTags(target?.tags),
    ...splitTags(base.tags),
    ...splitTags(params.get('tag') ?? undefined),
  ])
  const filters = validateHomeSearch({
    ...base,
    tags,
    collection: target?.collection ?? base.collection,
  })
  return Object.values(filters).some((value) => value !== undefined) ? filters : null
}
