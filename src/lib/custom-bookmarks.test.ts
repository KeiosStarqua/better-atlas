import { describe, expect, test } from 'bun:test'
import { customBookmarkFromInput, parseCustomBookmark } from './custom-bookmarks'

const CONTRACT = 'BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy'

describe('custom bookmarks', () => {
  test('accepts a bare Freenet contract id', () => {
    const bookmark = customBookmarkFromInput(`  ${CONTRACT}  `)
    expect(bookmark.kind).toBe('freenet')
    expect(bookmark.contractId).toBe(CONTRACT)
    expect(bookmark.href).toBe(`/v1/contract/web/${CONTRACT}/`)
    expect(bookmark.id).toBe(`url:/v1/contract/web/${CONTRACT}/`)
    expect(parseCustomBookmark(bookmark.id)).toEqual(bookmark)
  })

  test('normalizes a gateway URL to a relative contract path', () => {
    const bookmark = customBookmarkFromInput(
      `http://127.0.0.1:7509/v1/contract/web/${CONTRACT}/sub/page?x=1#top`,
    )
    expect(bookmark.kind).toBe('freenet')
    expect(bookmark.href).toBe(
      `/v1/contract/web/${CONTRACT}/sub/page?x=1#top`,
    )
    expect(bookmark.detail).toBe('/sub/page?x=1#top')
  })

  test('supports Freenet hash routes and drops gateway params', () => {
    const route = customBookmarkFromInput(
      `http://127.0.0.1:7509/v1/contract/web/${CONTRACT}/#/tools/json-to-yaml`,
    )
    expect(route.href).toBe(`/v1/contract/web/${CONTRACT}/#/tools/json-to-yaml`)
    expect(route.detail).toBe('/#/tools/json-to-yaml')
    expect(parseCustomBookmark(route.id)).toEqual(route)

    const sandboxed = customBookmarkFromInput(
      `http://127.0.0.1:7509/v1/contract/web/${CONTRACT}/?__sandbox=1#/category/office`,
    )
    expect(sandboxed.href).toBe(`/v1/contract/web/${CONTRACT}/#/category/office`)
    expect(sandboxed.detail).toBe('/#/category/office')
    expect(parseCustomBookmark(sandboxed.id)).toEqual(sandboxed)

    const relative = customBookmarkFromInput(
      `/v1/contract/web/${CONTRACT}/?x=1&__sandbox=1#/category/office`,
    )
    expect(relative.href).toBe(`/v1/contract/web/${CONTRACT}/?x=1#/category/office`)
  })

  test('keeps external http(s) URLs as links', () => {
    const bookmark = customBookmarkFromInput('https://example.com/a?b=1')
    expect(bookmark.kind).toBe('external')
    expect(bookmark.href).toBe('https://example.com/a?b=1')
    expect(bookmark.title).toBe('example.com')
    expect(parseCustomBookmark(bookmark.id)).toEqual(bookmark)
  })

  test('rejects invalid input and unsupported schemes', () => {
    expect(() => customBookmarkFromInput('')).toThrow()
    expect(() => customBookmarkFromInput('not a contract or url')).toThrow()
    expect(() => customBookmarkFromInput('javascript:alert(1)')).toThrow()
    expect(() => customBookmarkFromInput('/v1/contract/web/bad/')).toThrow()
    expect(() => customBookmarkFromInput(`https://example.com/${'x'.repeat(300)}`)).toThrow()
  })

  test('ignores non-custom or malformed stored ids', () => {
    expect(parseCustomBookmark('someAtlasSubjectId')).toBeNull()
    expect(parseCustomBookmark('url:javascript:alert(1)')).toBeNull()
    expect(parseCustomBookmark('url:/v1/contract/web/bad/')).toBeNull()
  })
})
