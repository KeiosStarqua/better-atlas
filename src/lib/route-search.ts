export interface HomeSearch {
  q?: string
  kind?: string
  tags?: string
  app?: string
  sort?: string
  view?: string
  featured?: string
  live?: string
  adult?: string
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
    sort: str(input.sort),
    view: str(input.view),
    featured: str(input.featured),
    live: str(input.live),
    adult: str(input.adult),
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
