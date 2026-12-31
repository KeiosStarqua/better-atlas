import { describe, expect, test } from 'bun:test'
import { exploreHash, exploreLocation, parseExplorePath } from './route-search'

describe('exploreLocation', () => {
  test('no filters is /', () => {
    expect(exploreLocation({})).toEqual({ to: '/', search: {} })
    expect(exploreLocation({ sort: 'newest', view: 'list' })).toEqual({
      to: '/',
      search: { sort: 'newest', view: 'list' },
    })
  })
  test('query alone is /search', () => {
    expect(exploreLocation({ q: 'music' })).toEqual({ to: '/search', search: { q: 'music' } })
  })
  test('single facets get their own path', () => {
    expect(exploreLocation({ kind: 'Room', q: 'x' })).toEqual({
      to: '/kind/$kind',
      params: { kind: 'room' },
      search: { q: 'x' },
    })
    expect(exploreLocation({ app: 'delta' }).to).toBe('/app/$app')
    expect(exploreLocation({ tags: 'Music' })).toMatchObject({ to: '/tag/$tag', params: { tag: 'music' } })
    expect(exploreLocation({ collection: 'keios-apps' })).toEqual({
      to: '/collection/$slug',
      params: { slug: 'keios-apps' },
      search: {},
    })
    expect(exploreLocation({ featured: '1' }).to).toBe('/featured')
    expect(exploreLocation({ kind: 'all' }).to).toBe('/')
  })
  test('several facets fall back to /search', () => {
    expect(exploreLocation({ kind: 'room', tags: 'music,chat' })).toEqual({
      to: '/search',
      search: { kind: 'room', tags: 'music,chat' },
    })
  })
})

describe('exploreHash', () => {
  test('builds canonical hash routes with query', () => {
    expect(exploreHash({ tags: 'game' })).toBe('/tag/game')
    expect(exploreHash({ tags: 'game', sort: 'newest' })).toBe('/tag/game?sort=newest')
    expect(exploreHash({ q: 'snake', tags: 'game' })).toBe('/tag/game?q=snake')
    expect(exploreHash({ kind: 'site' })).toBe('/kind/site')
    expect(exploreHash({ collection: 'keios-apps' })).toBe('/collection/keios-apps')
    expect(exploreHash({})).toBe('/')
  })
})

describe('parseExplorePath', () => {
  const none = new URLSearchParams()
  test('round-trips facet routes', () => {
    expect(parseExplorePath('/kind/room', none)).toEqual({ kind: 'room' })
    expect(parseExplorePath('/tag/a%20b', none)).toEqual({ tags: 'a b' })
    expect(parseExplorePath('/collection/keios-apps', none)).toEqual({ collection: 'keios-apps' })
    expect(parseExplorePath('/featured', new URLSearchParams('sort=newest'))).toEqual({
      sort: 'newest',
      featured: '1',
    })
    expect(parseExplorePath('/', none)).toEqual({})
  })
  test('other pages are not explore', () => {
    expect(parseExplorePath('/saved', none)).toBeNull()
    expect(parseExplorePath('/entry/abc', none)).toBeNull()
  })
})
