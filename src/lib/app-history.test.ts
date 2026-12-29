import { describe, expect, test } from 'bun:test'
import { cleanAppBase } from './app-history'

describe('clean app base', () => {
  test('keeps the contract path and drops gateway params', () => {
    expect(
      cleanAppBase('/v1/contract/web/BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy/', '?__sandbox=1'),
    ).toBe('/v1/contract/web/BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy/')
    expect(cleanAppBase('/', '')).toBe('/')
    expect(cleanAppBase('/v1/contract/web/X/', '?x=1&authToken=t')).toBe(
      '/v1/contract/web/X/?x=1',
    )
  })
})
