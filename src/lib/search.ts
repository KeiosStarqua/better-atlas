import {
  appSlugOf,
  hasAdultSections,
  passesSafeSearch,
  type IndexEntry,
} from './atlas'

export interface ParsedQuery {
  terms: Array<string>
  phrases: Array<string>
  kinds: Array<string>
  tags: Array<string>
  apps: Array<string>
  special: Array<string>
}

export interface FilterOptions {
  query: string
  kind: string
  tags: Array<string>
  app: string
  featuredOnly: boolean
  savedOnly: boolean
  liveOnly: boolean
  adultOnly: boolean
  safeSearch: boolean
  saved: Set<string>
  sort: SortKey
}

export type SortKey = 'relevance' | 'featured' | 'newest' | 'oldest' | 'title' | 'verified'

export const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'relevance', label: 'Best match' },
  { value: 'featured', label: 'Featured first' },
  { value: 'newest', label: 'Newest added' },
  { value: 'oldest', label: 'Oldest added' },
  { value: 'verified', label: 'Recently verified' },
  { value: 'title', label: 'Title A–Z' },
]

export function parseQuery(raw: string): ParsedQuery {
  const parsed: ParsedQuery = {
    terms: [],
    phrases: [],
    kinds: [],
    tags: [],
    apps: [],
    special: [],
  }
  const input = raw.trim()
  if (!input) return parsed

  const tokenRe = /"([^"]+)"|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(input))) {
    if (m[1]) {
      parsed.phrases.push(m[1].toLowerCase())
      continue
    }
    const token = m[2]
    const op = /^(kind|tag|app|is):(.+)$/i.exec(token)
    if (op) {
      const key = op[1].toLowerCase()
      const value = op[2].toLowerCase()
      if (key === 'kind') parsed.kinds.push(value)
      else if (key === 'tag') parsed.tags.push(value)
      else if (key === 'app') parsed.apps.push(value)
      else parsed.special.push(value)
    } else {
      parsed.terms.push(token.toLowerCase())
    }
  }
  return parsed
}

function searchable(entry: IndexEntry): {
  title: string
  snippet: string
  tags: Array<string>
  app: string
} {
  return {
    title: entry.title.toLowerCase(),
    snippet: entry.snippet.toLowerCase(),
    tags: entry.tags.map((t) => t.toLowerCase()),
    app: appSlugOf(entry)?.toLowerCase() ?? '',
  }
}

/** Relevance score; 0 means no match. Every term/phrase must match. */
export function scoreEntry(entry: IndexEntry, q: ParsedQuery): number {
  if (
    q.terms.length === 0 &&
    q.phrases.length === 0 &&
    q.kinds.length === 0 &&
    q.tags.length === 0 &&
    q.apps.length === 0 &&
    q.special.length === 0
  ) {
    return 1
  }
  const s = searchable(entry)
  const haystack = `${s.title}\n${s.snippet}\n${s.tags.join(' ')}\n${s.app}`
  let score = 0

  for (const term of q.terms) {
    if (!haystack.includes(term)) return 0
    if (s.title.includes(term)) score += s.title.startsWith(term) ? 12 : 8
    if (s.tags.some((t) => t.includes(term))) score += 5
    if (s.snippet.includes(term)) score += 2
    if (s.app.includes(term)) score += 1
  }
  for (const phrase of q.phrases) {
    if (!haystack.includes(phrase)) return 0
    if (s.title.includes(phrase)) score += 14
    if (s.tags.some((t) => t === phrase || t.includes(phrase))) score += 8
    if (s.snippet.includes(phrase)) score += 4
  }
  for (const kind of q.kinds) {
    if (!entry.kind.toLowerCase().includes(kind)) return 0
    score += 2
  }
  for (const tag of q.tags) {
    if (!s.tags.some((t) => t === tag || t.includes(tag))) return 0
    score += 3
  }
  for (const app of q.apps) {
    if (!s.app.includes(app)) return 0
    score += 2
  }
  for (const special of q.special) {
    if (special === 'featured' && !entry.featured) return 0
    if (special === 'live' && entry.verified?.status !== 'live') return 0
    if (special === 'unclassified' && entry.class) return 0
    if (special === 'adult' && !hasAdultSections(entry)) return 0
    score += 2
  }
  return score
}

export interface ScoredEntry {
  entry: IndexEntry
  score: number
}

export function filterEntries(entries: Array<IndexEntry>, opts: FilterOptions): Array<ScoredEntry> {
  const q = parseQuery(opts.query)
  const selectedTags = opts.tags.map((t) => t.toLowerCase())
  const out: Array<ScoredEntry> = []

  for (const entry of entries) {
    if (!passesSafeSearch(entry, opts.safeSearch)) continue
    if (opts.kind && opts.kind !== 'all' && entry.kind.toLowerCase() !== opts.kind.toLowerCase()) continue
    if (opts.app) {
      if (opts.app === 'freenet') {
        if (!('Freenet' in entry.locator || 'External' in entry.locator)) continue
      } else if (opts.app === 'apps') {
        if (!('AppResource' in entry.locator)) continue
      } else {
        const slug = appSlugOf(entry)
        if (!slug || slug.toLowerCase() !== opts.app.toLowerCase()) continue
      }
    }
    if (opts.featuredOnly && !entry.featured) continue
    if (opts.savedOnly && !opts.saved.has(entry.subject_id)) continue
    if (opts.liveOnly && entry.verified?.status !== 'live') continue
    if (opts.adultOnly && !hasAdultSections(entry)) continue
    if (selectedTags.length > 0) {
      const entryTags = entry.tags.map((t) => t.toLowerCase())
      if (!selectedTags.every((t) => entryTags.includes(t))) continue
    }
    if (
      q.special.includes('saved') &&
      !opts.saved.has(entry.subject_id)
    ) {
      continue
    }

    // Query operators of kind/tag/app also apply as direct filters.
    if (q.kinds.length > 0 && !q.kinds.every((k) => entry.kind.toLowerCase().includes(k))) continue
    if (q.apps.length > 0) {
      const slug = (appSlugOf(entry) ?? '').toLowerCase()
      if (!q.apps.every((a) => slug.includes(a))) continue
    }
    if (q.tags.length > 0) {
      const entryTags = entry.tags.map((t) => t.toLowerCase())
      if (!q.tags.every((t) => entryTags.some((et) => et === t || et.includes(t)))) continue
    }

    const score = scoreEntry(entry, q)
    if (score <= 0) continue
    out.push({ entry, score })
  }

  const hasQuery = q.terms.length > 0 || q.phrases.length > 0
  out.sort((a, b) => compareScored(a, b, opts.sort, hasQuery))
  return out
}

function compareScored(a: ScoredEntry, b: ScoredEntry, sort: SortKey, hasQuery: boolean): number {
  const ea = a.entry
  const eb = b.entry
  switch (sort) {
    case 'title':
      return ea.title.localeCompare(eb.title)
    case 'oldest':
      return ea.added_at - eb.added_at
    case 'newest':
      return eb.added_at - ea.added_at
    case 'verified':
      return (eb.verified?.last_verified_at ?? 0) - (ea.verified?.last_verified_at ?? 0)
    case 'featured':
      return (
        Number(eb.featured) - Number(ea.featured) ||
        eb.added_at - ea.added_at ||
        ea.title.localeCompare(eb.title)
      )
    case 'relevance':
    default: {
      if (hasQuery) {
        const scoreDiff = b.score - a.score
        if (scoreDiff !== 0) return scoreDiff
      }
      return (
        Number(eb.featured) - Number(ea.featured) ||
        eb.added_at - ea.added_at ||
        ea.title.localeCompare(eb.title)
      )
    }
  }
}

export function tagCounts(entries: Array<IndexEntry>, safeSearch: boolean): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    if (!passesSafeSearch(entry, safeSearch)) continue
    for (const raw of entry.tags) {
      const tag = raw.trim().toLowerCase()
      if (!tag) continue
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

export function relatedEntries(
  entry: IndexEntry,
  entries: Array<IndexEntry>,
  limit = 4,
): Array<IndexEntry> {
  const tags = new Set(entry.tags.map((t) => t.toLowerCase()))
  const app = appSlugOf(entry)
  return entries
    .filter((candidate) => candidate.subject_id !== entry.subject_id)
    .map((candidate) => {
      const shared = candidate.tags.filter((t) => tags.has(t.toLowerCase())).length
      const sameApp = app && appSlugOf(candidate) === app ? 2 : 0
      const sameKind = candidate.kind === entry.kind ? 1 : 0
      return { candidate, score: shared * 3 + sameApp + sameKind }
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.candidate.added_at - a.candidate.added_at)
    .slice(0, limit)
    .map((x) => x.candidate)
}

/** Split text around query terms for highlighting. Returns plain segments. */
export function highlightSegments(text: string, query: string): Array<{ text: string; hit: boolean }> {
  const q = parseQuery(query)
  const needles = [...q.terms, ...q.phrases].filter((n) => n.length > 0)
  if (needles.length === 0) return [{ text, hit: false }]
  const escaped = needles
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const re = new RegExp(`(${escaped.join('|')})`, 'gi')
  const out: Array<{ text: string; hit: boolean }> = []
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), hit: false })
    out.push({ text: m[0], hit: true })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last), hit: false })
  return out
}
