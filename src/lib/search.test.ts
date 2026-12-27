import { describe, expect, test } from 'bun:test'
import type { IndexEntry } from './atlas'
import { filterEntries, highlightSegments, parseQuery, tagCounts } from './search'

function entry(over: Partial<IndexEntry> = {}): IndexEntry {
  return {
    subject_id: Math.random().toString(36).slice(2, 12),
    version: 1,
    kind: 'Site',
    title: 'Example',
    snippet: '',
    tags: [],
    locator: { Freenet: { contract_id: 'EqJ5YpEEV3XLqEvKWLQHFhGAac2qXzSUoE6k2zbdnXBr', path: '/' } },
    featured: false,
    added_at: 100,
    ...over,
  }
}

const entries = [
  entry({
    subject_id: 'room1',
    kind: 'Room',
    title: 'Rock Radio',
    snippet: 'Live chat about music',
    tags: ['music', 'chat'],
    added_at: 50,
  }),
  entry({
    subject_id: 'app1',
    kind: 'App',
    title: 'Delta Music Notebook',
    snippet: 'Write pages',
    tags: ['music', 'writing'],
    featured: true,
    added_at: 200,
  }),
  entry({
    subject_id: 'site1',
    kind: 'Site',
    title: 'Gardening Guide',
    snippet: 'Tips for plants',
    tags: ['garden'],
    added_at: 150,
  }),
  entry({
    subject_id: 'adult1',
    kind: 'Site',
    title: 'Music Adult',
    snippet: 'not for safe search',
    tags: ['music'],
    class: { landing: 'adult', has_adult_sections: false, volatility: 'static', classifier: 1, classified_at: 1 },
    added_at: 300,
  }),
]

const baseOpts = {
  query: '',
  kind: 'all',
  tags: [] as Array<string>,
  app: '',
  featuredOnly: false,
  savedOnly: false,
  liveOnly: false,
  adultOnly: false,
  safeSearch: true,
  saved: new Set<string>(),
  sort: 'relevance' as const,
}

describe('query parsing', () => {
  test('parses terms, quoted phrases and operators', () => {
    const q = parseQuery('music "live chat" kind:room tag:Music app:delta is:featured')
    expect(q.terms).toEqual(['music'])
    expect(q.phrases).toEqual(['live chat'])
    expect(q.kinds).toEqual(['room'])
    expect(q.tags).toEqual(['music'])
    expect(q.apps).toEqual(['delta'])
    expect(q.special).toEqual(['featured'])
  })
})

describe('filtering and sorting', () => {
  test('safe search hides adult landing but unclassified stays visible', () => {
    const res = filterEntries(entries, baseOpts)
    expect(res.map((r) => r.entry.subject_id)).not.toContain('adult1')
    expect(res.length).toBe(3)
    const off = filterEntries(entries, { ...baseOpts, safeSearch: false })
    expect(off.map((r) => r.entry.subject_id)).toContain('adult1')
  })

  test('ANDs query terms, phrases and operators', () => {
    expect(
      filterEntries(entries, { ...baseOpts, query: 'music "live chat"' }).map((r) => r.entry.subject_id),
    ).toEqual(['room1'])
    expect(
      filterEntries(entries, { ...baseOpts, query: 'kind:room tag:music' }).map((r) => r.entry.subject_id),
    ).toEqual(['room1'])
    expect(filterEntries(entries, { ...baseOpts, query: 'is:featured' }).map((r) => r.entry.subject_id)).toEqual([
      'app1',
    ])
  })

  test('facet filters combine with tags and featured', () => {
    expect(
      filterEntries(entries, { ...baseOpts, kind: 'Room', tags: ['music'] }).map((r) => r.entry.subject_id),
    ).toEqual(['room1'])
    expect(
      filterEntries(entries, { ...baseOpts, featuredOnly: true }).map((r) => r.entry.subject_id),
    ).toEqual(['app1'])
  })

  test('relevance ranks title hits above snippet hits and featured breaks ties', () => {
    const res = filterEntries(entries, { ...baseOpts, query: 'music' })
    expect(res[0].entry.subject_id).toBe('app1')
    expect(res.some((r) => r.entry.subject_id === 'room1')).toBe(true)
    expect(res.some((r) => r.entry.subject_id === 'adult1')).toBe(false)
  })

  test('title sort is alphabetical and newest sort is descending', () => {
    const byTitle = filterEntries(entries, { ...baseOpts, sort: 'title' }).map((r) => r.entry.title)
    expect(byTitle).toEqual([...byTitle].sort((a, b) => a.localeCompare(b)))
    const newest = filterEntries(entries, { ...baseOpts, sort: 'newest' }).map((r) => r.entry.added_at)
    expect(newest).toEqual([...newest].sort((a, b) => b - a))
  })
})

describe('helpers', () => {
  test('tag counts ignore unsafe entries and sort by count', () => {
    const counts = tagCounts(entries, true)
    expect(counts.find((c) => c.tag === 'music')?.count).toBe(2)
    expect(tagCounts(entries, false).find((c) => c.tag === 'music')?.count).toBe(3)
  })

  test('highlight splits around query terms case-insensitively', () => {
    const segs = highlightSegments('Delta Music Notebook', 'music')
    expect(segs.map((s) => s.text)).toEqual(['Delta ', 'Music', ' Notebook'])
    expect(segs[1].hit).toBe(true)
  })
})
