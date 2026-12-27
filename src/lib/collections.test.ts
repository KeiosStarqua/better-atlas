import { describe, expect, test } from 'bun:test'
import { collectionFilters, incomingSearch } from './collections'

describe('collections', () => {
  test('game collection maps to the game tag', () => {
    expect(collectionFilters('game')).toEqual({ tags: 'game' })
    expect(collectionFilters('GAME')).toEqual({ tags: 'game' })
    expect(collectionFilters('unknown')).toBeNull()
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
