import { describe, expect, test } from 'bun:test'
import { encode } from 'cbor-x'
import {
  decodeAtlasState,
  deriveIndexId,
  entryWarning,
  hexToBytes,
  parsePointerState,
  passesSafeSearch,
  resolveLocator,
  type IndexEntry,
} from './atlas'

const CURRENT_POINTER_CODE_HASH =
  'ee6713f87a43f870f8c697f1749b4e367cb3dd2d5affb9d7a51cd27dce12647b'

function entry(over: Partial<IndexEntry> = {}): IndexEntry {
  return {
    subject_id: '3h1mdYYxQJhDj',
    version: 1,
    kind: 'Site',
    title: 'Test Site',
    snippet: 'A test entry',
    tags: ['music', 'freenet'],
    locator: { Freenet: { contract_id: 'EqJ5YpEEV3XLqEvKWLQHFhGAac2qXzSUoE6k2zbdnXBr', path: '/' } },
    featured: false,
    added_at: 1_700_000_000,
    ...over,
  }
}

describe('identity', () => {
  test('derives the current Atlas index id from the pointer code hash', () => {
    expect(deriveIndexId(hexToBytes(CURRENT_POINTER_CODE_HASH))).toBe(
      '2fX8DTqY59Gi4DhUNUF5WuoKwk9vDQStM4ibaP5wqqCt',
    )
  })

  test('parses pointer record state and rejects short bytes', () => {
    const state = new Uint8Array(100)
    state[3] = 1
    state.set(hexToBytes(CURRENT_POINTER_CODE_HASH), 4)
    expect(parsePointerState(state)?.length).toBe(32)
    expect(parsePointerState(new Uint8Array(10))).toBeNull()
  })
})

describe('state decoding', () => {
  test('keeps live entries, counts tombstones and sorts newest first', () => {
    const raw = {
      records: {
        a: { body: { Live: entry({ subject_id: 'a', added_at: 10 }) } },
        b: { body: { Live: entry({ subject_id: 'b', added_at: 20 }) } },
        c: { body: { Tomb: { subject_id: 'c', version: 2 } } },
      },
      apps: { body: { version: 3, apps: { delta: { contract_id: 'D', name: 'Delta', link_template: '/#{resource}{path}' } } } },
    }
    const snap = decodeAtlasState(encode(raw))
    expect(snap.entries.map((e) => e.subject_id)).toEqual(['b', 'a'])
    expect(snap.tombstones).toBe(1)
    expect(snap.appRegistryVersion).toBe(3)
  })

  test('pins Better River and unpins the retired River app', () => {
    const raw = {
      records: {
        better: {
          body: {
            Live: entry({
              subject_id: 'better',
              locator: { Freenet: { contract_id: 'HY5wV8vCmrUbdsDSyyfoUA3P3eiGLi1Wwo2hVVETzQUF', path: '/' } },
              featured: false,
            }),
          },
        },
        old: {
          body: {
            Live: entry({
              subject_id: 'old',
              locator: { Freenet: { contract_id: 'raAqMhMG7KUpXBU2SxgCQ3Vh4PYjttxdSWd9ftV7RLv', path: '/' } },
              featured: true,
            }),
          },
        },
      },
    }
    const byId = Object.fromEntries(decodeAtlasState(encode(raw)).entries.map((e) => [e.subject_id, e.featured]))
    expect(byId).toEqual({ better: true, old: false })
  })
})

describe('safe search', () => {
  test('fails closed on unknown landing, keeps general and unclassified', () => {
    const unknown = entry({
      class: { landing: 'explicit', has_adult_sections: false, volatility: 'static', classifier: 1, classified_at: 1 },
    })
    expect(passesSafeSearch(unknown, true)).toBe(false)
    expect(passesSafeSearch(unknown, false)).toBe(true)
    expect(passesSafeSearch(entry(), true)).toBe(true)
    const general = entry({
      class: { landing: 'general', has_adult_sections: true, volatility: 'static', classifier: 1, classified_at: 1 },
    })
    expect(passesSafeSearch(general, true)).toBe(true)
  })
})

describe('entry warnings', () => {
  test('warns only on the Freenet Browser contract entry', () => {
    const browser = entry({
      locator: { Freenet: { contract_id: '2pHmZJo3y4wwqa85ikAqeXQfVHLuiAnEbih1nhwY6Wz3', path: '/' } },
    })
    expect(entryWarning(browser)).toEqual({
      title: 'Unofficial Freenet project',
      detail: 'Not published by the Freenet team.',
    })
    expect(entryWarning(entry())).toBeNull()
  })
})

describe('locator resolution', () => {
  test('resolves Freenet and registered app resources', () => {
    expect(resolveLocator(entry().locator, {})).toBe(
      '/v1/contract/web/EqJ5YpEEV3XLqEvKWLQHFhGAac2qXzSUoE6k2zbdnXBr/',
    )
    const app = {
      AppResource: { app: 'delta', resource: 'CRAJo2T4Hr', path: '' },
    }
    expect(
      resolveLocator(app, {
        delta: { contract_id: 'X', name: 'Delta', link_template: '/#{resource}{path}' },
      }),
    ).toBe('/v1/contract/web/X/#CRAJo2T4Hr')
    expect(resolveLocator(app, {})).toBeNull()
  })

  test('preserves hash routes and strips gateway query params', () => {
    const id = 'BP3p6XY4WbrFdQ22iBigvNwQHicwxyo7aLxU632JFAs5'
    const route = entry({
      locator: { Freenet: { contract_id: id, path: '#/tools/json-to-yaml' } },
    })
    expect(resolveLocator(route.locator, {})).toBe(
      `/v1/contract/web/${id}/#/tools/json-to-yaml`,
    )
    const sandboxed = entry({
      locator: { Freenet: { contract_id: id, path: '/?__sandbox=1#/category/office' } },
    })
    expect(resolveLocator(sandboxed.locator, {})).toBe(
      `/v1/contract/web/${id}/#/category/office`,
    )
    const withQuery = entry({
      locator: { Freenet: { contract_id: id, path: '/?x=1&__sandbox=1&authToken=t#/tools' } },
    })
    expect(resolveLocator(withQuery.locator, {})).toBe(
      `/v1/contract/web/${id}/?x=1#/tools`,
    )
  })
})
