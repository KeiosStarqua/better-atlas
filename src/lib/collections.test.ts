import { describe, expect, test } from 'bun:test'
import type { IndexEntry } from './atlas'
import { collectionBySlug, collectionFilters, collectionMatches, incomingSearch } from './collections'

describe('collections', () => {
  test('game collection maps to the game tag', () => {
    expect(collectionFilters('game')).toEqual({ tags: 'game' })
    expect(collectionFilters('GAME')).toEqual({ tags: 'game' })
    expect(collectionFilters('unknown')).toBeNull()
  })

  test('keios-apps collection maps to its contract list', () => {
    expect(collectionFilters('keios-apps')).toEqual({ collection: 'keios-apps' })
    expect(collectionFilters('KEIOS-APPS')).toEqual({ collection: 'keios-apps' })
    expect(incomingSearch('?collection=keios-apps')).toEqual({ collection: 'keios-apps' })
  })

  test('collectionMatches checks tag or listed Freenet contract id', () => {
    const collection = collectionBySlug('keios-apps')!
    const entry = {
      subject_id: 'x',
      version: 1,
      kind: 'Site',
      title: 'Better Atlas',
      snippet: '',
      tags: [],
      locator: {
        Freenet: { contract_id: 'BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy', path: '' },
      },
      featured: false,
      added_at: 0,
    } satisfies IndexEntry
    expect(collectionMatches(collection, entry)).toBe(true)
    expect(
      collectionMatches(collection, {
        ...entry,
        locator: { Freenet: { contract_id: 'not-listed', path: '' } },
      }),
    ).toBe(false)
    const game = collectionBySlug('game')!
    expect(collectionMatches(game, { ...entry, tags: ['Game'] })).toBe(true)
    expect(collectionMatches(game, entry)).toBe(false)
  })

  test('incomingSearch accepts collection and filter query params', () => {
    expect(incomingSearch('?collection=game')).toEqual({ tags: 'game' })
    expect(incomingSearch('?tags=game&sort=newest')).toEqual({ tags: 'game', sort: 'newest' })
    expect(incomingSearch('?tag=Music')).toEqual({ tags: 'music' })
    expect(incomingSearch('?__sandbox=1&collection=game&q=snake')).toEqual({
      q: 'snake',
      tags: 'game',
    })
    expect(incomingSearch('?collection=game&tag=multiplayer')).toEqual({
      tags: 'game,multiplayer',
    })
  })

  test('incomingSearch ignores params with nothing to apply', () => {
    expect(incomingSearch('')).toBeNull()
    expect(incomingSearch('?')).toBeNull()
    expect(incomingSearch('?__sandbox=1')).toBeNull()
    expect(incomingSearch('?collection=nope')).toBeNull()
  })
})
