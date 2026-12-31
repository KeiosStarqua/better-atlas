export interface HomeSearch {
  q?: string
  kind?: string
  tags?: string
  app?: string
  collection?: string
  sort?: string
  view?: string
  featured?: string
  live?: string
  adult?: string
  show?: string
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function validateHomeSearch(input: Record<string, unknown>): HomeSearch {
  return {
    q: str(input.q),
    kind: str(input.kind),
    tags: str(input.tags),
    app: str(input.app),
    collection: str(input.collection),
    sort: str(input.sort),
    view: str(input.view),
    featured: str(input.featured),
    live: str(input.live),
    adult: str(input.adult),
    show: str(input.show),
  }
}

export function splitTags(value: string | undefined): Array<string> {
  if (!value) return []
  return value
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter((t, i, arr) => t.length > 0 && arr.indexOf(t) === i)
}

export function joinTags(tags: Array<string>): string | undefined {
  const unique = [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))]
  return unique.length > 0 ? unique.join(',') : undefined
}

export type ExploreLocation =
  | { to: '/'; search: HomeSearch }
  | { to: '/search'; search: HomeSearch }
  | { to: '/featured'; search: HomeSearch }
  | { to: '/kind/$kind'; params: { kind: string }; search: HomeSearch }
  | { to: '/app/$app'; params: { app: string }; search: HomeSearch }
  | { to: '/tag/$tag'; params: { tag: string }; search: HomeSearch }
  | { to: '/collection/$slug'; params: { slug: string }; search: HomeSearch }

function searchString(search: HomeSearch): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined && value !== '') params.set(key, value)
  }
  const query = params.toString()
  return query ? `?${query}` : ''
}

/** Hash-history href (without `#`) for the canonical Explore route of a set of filters. */
export function exploreHash(filters: HomeSearch): string {
  const loc = exploreLocation(filters)
  const search = searchString(loc.search)
  switch (loc.to) {
    case '/':
      return `/${search}`
    case '/search':
      return `/search${search}`
    case '/featured':
      return `/featured${search}`
    case '/kind/$kind':
      return `/kind/${encodeURIComponent(loc.params.kind)}${search}`
    case '/app/$app':
      return `/app/${encodeURIComponent(loc.params.app)}${search}`
    case '/tag/$tag':
      return `/tag/${encodeURIComponent(loc.params.tag)}${search}`
    case '/collection/$slug':
      return `/collection/${encodeURIComponent(loc.params.slug)}${search}`
  }
}

function compact(search: HomeSearch): HomeSearch {
  return Object.fromEntries(
    Object.entries(search).filter(([, v]) => v !== undefined && v !== ''),
  ) as HomeSearch
}

/**
 * Canonical route for a set of Explore filters. A single facet (kind, app, tag,
 * featured) gets its own path; no facets is `/` (or `/search` with a query);
 * several facets fall back to `/search` with everything in the query string.
 */
export function exploreLocation(input: HomeSearch): ExploreLocation {
  const f = validateHomeSearch(input as Record<string, unknown>)
  const kind = f.kind && f.kind.toLowerCase() !== 'all' ? f.kind.toLowerCase() : undefined
  const tags = splitTags(f.tags)
  const app = f.app
  const collection = f.collection
  const featured = f.featured === '1'
  const rest = compact({
    q: f.q,
    sort: f.sort,
    view: f.view,
    live: f.live,
    adult: f.adult,
    show: f.show,
  })
  const facets = (kind ? 1 : 0) + (app ? 1 : 0) + (collection ? 1 : 0) + tags.length + (featured ? 1 : 0)
  if (facets === 0) return { to: rest.q ? '/search' : '/', search: rest }
  if (facets > 1) {
    return {
      to: '/search',
      search: compact({
        ...rest,
        kind,
        app,
        collection,
        tags: joinTags(tags),
        featured: featured ? '1' : undefined,
      }),
    }
  }
  if (kind) return { to: '/kind/$kind', params: { kind }, search: rest }
  if (app) return { to: '/app/$app', params: { app }, search: rest }
  if (collection) return { to: '/collection/$slug', params: { slug: collection }, search: rest }
  if (featured) return { to: '/featured', search: rest }
  return { to: '/tag/$tag', params: { tag: tags[0] }, search: rest }
}

/** Reads Explore filters back out of a location; null when the path is not an Explore page. */
export function parseExplorePath(pathname: string, params: URLSearchParams): HomeSearch | null {
  const search = Object.fromEntries(params.entries()) as HomeSearch
  let seg: Array<string>
  try {
    seg = pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return null
  }
  if (seg.length === 0 || (seg.length === 1 && seg[0] === 'search')) return search
  if (seg.length === 1 && seg[0] === 'featured') return { ...search, featured: '1' }
  if (seg.length === 2 && seg[0] === 'kind') return { ...search, kind: seg[1] }
  if (seg.length === 2 && seg[0] === 'app') return { ...search, app: seg[1] }
  if (seg.length === 2 && seg[0] === 'tag') return { ...search, tags: seg[1] }
  if (seg.length === 2 && seg[0] === 'collection') return { ...search, collection: seg[1] }
  return null
}
