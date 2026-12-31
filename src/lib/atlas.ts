import { blake3 } from '@noble/hashes/blake3.js'
import bs58 from 'bs58'
import { decode } from 'cbor-x'

// Atlas stable identity (see FREENET.md). The pointer contract lets a frontend
// follow index re-keys instead of pinning a key that silently freezes.
export const ATLAS_ROOT_VK =
  '430b530d2089c82db23df0b6f01e3f7d04069714ad8ee48e3732280f6f31e9f8'
export const ATLAS_POINTER_KEY =
  'BwsKx5iDhjBJGDNAPtZbbC9f6twDAUrnb2Yh1D6Wng2K'
export const ATLAS_INDEX_SLUG = 'default'
// Last-resort fallback if the pointer cannot be resolved. Kept current; the
// pointer path is preferred and reports when it is used.
export const ATLAS_FALLBACK_INDEX_ID =
  '2fX8DTqY59Gi4DhUNUF5WuoKwk9vDQStM4ibaP5wqqCt'

export interface Classification {
  landing: string
  has_adult_sections: boolean
  volatility: string
  classifier: number
  classified_at: number
}

export interface Verification {
  status: string
  last_verified_at: number
}

export type Locator =
  | { Freenet: { contract_id: string; path: string } }
  | { External: { url: string } }
  | { AppResource: { app: string; resource: string; path: string } }

export interface IndexEntry {
  subject_id: string
  version: number
  kind: string
  title: string
  snippet: string
  tags: Array<string>
  locator: Locator
  featured: boolean
  added_at: number
  class?: Classification
  verified?: Verification
  ext?: Record<string, string>
}

export interface AppRecord {
  contract_id: string
  name: string
  link_template: string
}

export interface AppRegistry {
  version: number
  index_slug?: string
  apps: Record<string, AppRecord>
}

interface RawRecord {
  body: { Live: IndexEntry } | { Tomb: { subject_id: string; version: number } }
}

interface RawState {
  records?: Record<string, RawRecord>
  apps?: { body?: AppRegistry }
}

export interface AtlasSnapshot {
  entries: Array<IndexEntry>
  apps: Record<string, AppRecord>
  appRegistryVersion: number
  tombstones: number
  recordCount: number
  stateBytes: number
}

/** Index instance id = base58(blake3(code_hash || root_vk || slug)). */
export function deriveIndexId(codeHash: Uint8Array): string {
  const root = hexToBytes(ATLAS_ROOT_VK)
  const params = new TextEncoder().encode(ATLAS_INDEX_SLUG)
  const hash = blake3(new Uint8Array([...codeHash, ...root, ...params]))
  return bs58.encode(hash)
}

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

/**
 * Pointer record state layout: [version: u32 BE][code_hash: 32 bytes][sig: 64 bytes].
 * Returns the code hash, or null if the bytes are not a well-formed record.
 */
export function parsePointerState(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 36) return null
  return bytes.slice(4, 36)
}

// Local curation override: the shared Atlas index still features the retired
// River app; Better Atlas pins Better River instead.
const PINNED_CONTRACT_IDS = new Set(['HY5wV8vCmrUbdsDSyyfoUA3P3eiGLi1Wwo2hVVETzQUF'])
const UNPINNED_CONTRACT_IDS = new Set(['raAqMhMG7KUpXBU2SxgCQ3Vh4PYjttxdSWd9ftV7RLv'])

export function decodeAtlasState(bytes: Uint8Array): AtlasSnapshot {
  const raw = decode(bytes) as RawState
  const entries: Array<IndexEntry> = []
  let tombstones = 0
  for (const rec of Object.values(raw.records ?? {})) {
    if (rec.body && 'Live' in rec.body) {
      const entry = rec.body.Live
      if ('Freenet' in entry.locator) {
        const id = entry.locator.Freenet.contract_id
        if (PINNED_CONTRACT_IDS.has(id)) entry.featured = true
        else if (UNPINNED_CONTRACT_IDS.has(id)) entry.featured = false
      }
      entries.push(entry)
    } else {
      tombstones++
    }
  }
  entries.sort((a, b) => b.added_at - a.added_at)
  return {
    entries,
    apps: raw.apps?.body?.apps ?? {},
    appRegistryVersion: raw.apps?.body?.version ?? 0,
    tombstones,
    recordCount: entries.length + tombstones,
    stateBytes: bytes.length,
  }
}

const GATEWAY_PARAMS = ['__sandbox', 'authToken']

/** Drop gateway-internal query params while keeping app params and hash routes. */
export function stripGatewayParams(href: string): string {
  const hashIndex = href.indexOf('#')
  const beforeHash = hashIndex === -1 ? href : href.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : href.slice(hashIndex)
  const queryIndex = beforeHash.indexOf('?')
  if (queryIndex === -1) return href
  const params = new URLSearchParams(beforeHash.slice(queryIndex + 1))
  for (const key of GATEWAY_PARAMS) params.delete(key)
  const query = params.toString()
  return `${beforeHash.slice(0, queryIndex)}${query ? `?${query}` : ''}${hash}`
}

/** Contract web URL helper, mirroring atlas_common::contract_web_href. */
export function contractWebHref(contractId: string, suffix: string): string {
  const href = suffix.startsWith('/')
    ? `/v1/contract/web/${contractId}${suffix}`
    : `/v1/contract/web/${contractId}/${suffix}`
  return stripGatewayParams(href)
}

export function resolveLocator(
  locator: Locator,
  apps: Record<string, AppRecord>,
): string | null {
  if ('External' in locator) return locator.External.url
  if ('Freenet' in locator) {
    return contractWebHref(locator.Freenet.contract_id, locator.Freenet.path)
  }
  if ('AppResource' in locator) {
    const app = apps[locator.AppResource.app]
    if (!app) return null
    const suffix = app.link_template
      .replaceAll('{resource}', locator.AppResource.resource)
      .replaceAll('{path}', locator.AppResource.path)
    return contractWebHref(app.contract_id, suffix)
  }
  return null
}

export function isExternalLocator(locator: Locator): boolean {
  return 'External' in locator
}

export function appSlugOf(entry: IndexEntry): string | null {
  return 'AppResource' in entry.locator ? entry.locator.AppResource.app : null
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case 'APP':
    case 'App':
      return 'App'
    case 'SITE':
    case 'Site':
      return 'Site'
    case 'ROOM':
    case 'Room':
      return 'Room'
    case 'EXTERNAL':
    case 'External':
      return 'Web'
    default:
      return kind
  }
}

/** Fail-closed safe search, matching the Atlas UI contract semantics. */
export function passesSafeSearch(entry: IndexEntry, safe: boolean): boolean {
  if (!safe) return true
  const cls = entry.class
  if (!cls) return true // unclassified = not assessed, legacy admission
  return cls.landing === 'general'
}

const RIVER_APP_CONTRACT_ID = 'raAqMhMG7KUpXBU2SxgCQ3Vh4PYjttxdSWd9ftV7RLv'

/** River chat rooms and the River app itself must never be screenshotted or shown with a preview (could expose chat messages). */
export function isRiverEntry(entry: IndexEntry): boolean {
  if (entry.kind.toLowerCase() === 'room') return true
  if (entry.title.trim().toLowerCase() === 'river') return true
  const loc = entry.locator
  if ('Freenet' in loc && loc.Freenet.contract_id === RIVER_APP_CONTRACT_ID) return true
  return 'AppResource' in loc && loc.AppResource.app.toLowerCase() === 'river'
}

export function hasAdultSections(entry: IndexEntry): boolean {
  return entry.class?.has_adult_sections ?? false
}

const FREENET_BROWSER_CONTRACT_ID = '2pHmZJo3y4wwqa85ikAqeXQfVHLuiAnEbih1nhwY6Wz3'

export interface PublisherNotice {
  title: string
  detail: string
}

/** Curator publisher notice shown on the Freenet Browser listing and its detail page. */
export function entryWarning(entry: IndexEntry): PublisherNotice | null {
  if ('Freenet' in entry.locator && entry.locator.Freenet.contract_id === FREENET_BROWSER_CONTRACT_ID) {
    return {
      title: 'Unofficial Freenet project',
      detail: 'Not published by the Freenet team.',
    }
  }
  return null
}

export function entryIssue(entry: IndexEntry): string | null {
  if (entry.verified?.status === 'unreachable') return 'unreachable'
  if (!entry.class) return 'unclassified'
  if (hasAdultSections(entry)) return 'adult'
  return null
}
