// Per-user Better Atlas bookmark state helpers.
//
// Each user owns an Ed25519 keypair. The public key is the contract parameters,
// so the contract instance is derived only from that key and this app's WASM.
// State is one owner-signed canonical JSON envelope created by `signBookmarkState`
// and checked by `contracts/bookmarks` before merging.

import { ed25519 } from '@noble/curves/ed25519.js'
import { blake3 } from '@noble/hashes/blake3.js'
import bs58 from 'bs58'

export const MAX_BOOKMARK_ITEMS = 5000
export const MAX_BOOKMARK_ID_BYTES = 256
export const BACKUP_FORMAT = 'better-atlas-bookmarks-backup'

export interface SavedItem {
  id: string
  saved_at: number
}

export interface SignedBookmarkState {
  version: number
  owner: string
  items: SavedItem[]
  signature: string
}

export interface BookmarkIdentity {
  secretKey: Uint8Array
  publicKey: Uint8Array
}

export interface BookmarkBackup {
  format: typeof BACKUP_FORMAT
  version: 1
  exportedAt: string
  contractId: string
  publicKey: string
  secretKey: string
  stateVersion: number
  items: SavedItem[]
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (const b of bytes) out += b.toString(16).padStart(2, '0')
  return out
}

export function hexToBytes(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]*$/.test(hex)) {
    throw new Error('Expected lowercase hex')
  }
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function newIdentity(): BookmarkIdentity {
  const secretKey = ed25519.utils.randomSecretKey()
  return { secretKey, publicKey: ed25519.getPublicKey(secretKey) }
}

export function identityFromSecret(secretKey: Uint8Array): BookmarkIdentity {
  if (secretKey.length !== 32) throw new Error('Invalid secret key length')
  return { secretKey, publicKey: ed25519.getPublicKey(secretKey) }
}

function compareUtf8(a: string, b: string): number {
  const ab = encoder.encode(a)
  const bb = encoder.encode(b)
  const len = Math.min(ab.length, bb.length)
  for (let i = 0; i < len; i++) {
    if (ab[i] !== bb[i]) return ab[i] - bb[i]
  }
  return ab.length - bb.length
}

/** Validate and sort items exactly as the contract does (by UTF-8 id bytes). */
export function canonicalItems(items: Array<unknown>): SavedItem[] {
  if (!Array.isArray(items)) throw new Error('Items must be an array')
  if (items.length > MAX_BOOKMARK_ITEMS) throw new Error('Too many saved items')
  const out: SavedItem[] = []
  const seen = new Set<string>()
  for (const raw of items) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new Error('Invalid saved item')
    }
    const item = raw as Record<string, unknown>
    if (typeof item.id !== 'string' || !item.id.length) throw new Error('Invalid saved item id')
    if (encoder.encode(item.id).length > MAX_BOOKMARK_ID_BYTES) {
      throw new Error('Saved item id too long')
    }
    if (
      typeof item.saved_at !== 'number' ||
      !Number.isSafeInteger(item.saved_at) ||
      item.saved_at < 0
    ) {
      throw new Error('Invalid saved item timestamp')
    }
    if (seen.has(item.id)) throw new Error('Duplicate saved item id')
    seen.add(item.id)
    out.push({ id: item.id, saved_at: item.saved_at })
  }
  return out.sort((a, b) => compareUtf8(a.id, b.id))
}

function payloadJson(version: number, owner: string, items: SavedItem[]): string {
  return JSON.stringify({
    version,
    owner,
    items: items.map((item) => ({ id: item.id, saved_at: item.saved_at })),
  })
}

export function signBookmarkState(
  secretKey: Uint8Array,
  version: number,
  items: Array<SavedItem>,
): { state: SignedBookmarkState; bytes: Uint8Array } {
  if (!Number.isSafeInteger(version) || version < 1) throw new Error('Invalid state version')
  const identity = identityFromSecret(secretKey)
  const owner = bytesToHex(identity.publicKey)
  const canonical = canonicalItems(items)
  const payload = encoder.encode(payloadJson(version, owner, canonical))
  const signature = bytesToHex(ed25519.sign(payload, secretKey))
  const state: SignedBookmarkState = { version, owner, items: canonical, signature }
  return { state, bytes: encoder.encode(JSON.stringify(state)) }
}

export function verifyBookmarkState(
  bytes: Uint8Array,
  expectedOwner?: string,
): SignedBookmarkState {
  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(bytes))
  } catch {
    throw new Error('Bookmark state is not valid JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Bookmark state must be an object')
  }
  const obj = parsed as Record<string, unknown>
  if (
    Object.keys(obj).length !== 4 ||
    typeof obj.version !== 'number' ||
    typeof obj.owner !== 'string' ||
    typeof obj.signature !== 'string' ||
    !Array.isArray(obj.items)
  ) {
    throw new Error('Malformed bookmark state')
  }
  if (!Number.isSafeInteger(obj.version) || obj.version < 1) throw new Error('Invalid version')
  if (!/^[0-9a-f]{64}$/.test(obj.owner)) throw new Error('Invalid owner key')
  if (!/^[0-9a-f]{128}$/.test(obj.signature)) throw new Error('Invalid signature encoding')
  if (expectedOwner !== undefined && obj.owner !== expectedOwner) {
    throw new Error('Bookmark state belongs to another owner')
  }
  const rawItems: unknown[] = obj.items
  for (const item of rawItems) {
    if (
      typeof item !== 'object' ||
      item === null ||
      Array.isArray(item) ||
      Object.keys(item).length !== 2
    ) {
      throw new Error('Malformed saved item')
    }
  }
  const items = canonicalItems(rawItems)
  const state: SignedBookmarkState = {
    version: obj.version,
    owner: obj.owner,
    items,
    signature: obj.signature,
  }
  // The contract rejects non-canonical bytes; mirror that check here.
  if (decoder.decode(bytes) !== JSON.stringify(state)) {
    throw new Error('Bookmark state is not canonical JSON')
  }
  const payload = encoder.encode(payloadJson(state.version, state.owner, state.items))
  const valid = ed25519.verify(
    hexToBytes(state.signature),
    payload,
    hexToBytes(state.owner),
    { zip215: false },
  )
  if (!valid) throw new Error('Invalid bookmark state signature')
  return state
}

export interface DerivedContractKey {
  codeHash: Uint8Array
  instanceId: Uint8Array
  contractId: string
}

export function deriveBookmarkContractKey(
  wasmBytes: Uint8Array,
  publicKey: Uint8Array,
): DerivedContractKey {
  if (publicKey.length !== 32) throw new Error('Public key must be 32 bytes')
  const codeHash = blake3(wasmBytes)
  const instanceId = blake3(new Uint8Array([...codeHash, ...publicKey]))
  return { codeHash, instanceId, contractId: bs58.encode(instanceId) }
}

export function createBackup(
  identity: BookmarkIdentity,
  contractId: string,
  stateVersion: number,
  items: Array<SavedItem>,
): BookmarkBackup {
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    contractId,
    publicKey: bytesToHex(identity.publicKey),
    secretKey: bytesToHex(identity.secretKey),
    stateVersion,
    items: canonicalItems(items),
  }
}

export function parseBackup(text: string): BookmarkBackup {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Backup file is not valid JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup file is malformed')
  }
  const obj = parsed as Record<string, unknown>
  if (obj.format !== BACKUP_FORMAT || obj.version !== 1) {
    throw new Error('Not a Better Atlas bookmarks backup (version 1)')
  }
  if (typeof obj.secretKey !== 'string' || !/^[0-9a-f]{64}$/.test(obj.secretKey)) {
    throw new Error('Backup has an invalid secret key')
  }
  if (typeof obj.publicKey !== 'string' || !/^[0-9a-f]{64}$/.test(obj.publicKey)) {
    throw new Error('Backup has an invalid public key')
  }
  if (typeof obj.contractId !== 'string' || !obj.contractId) {
    throw new Error('Backup has no contract id')
  }
  if (
    typeof obj.stateVersion !== 'number' ||
    !Number.isSafeInteger(obj.stateVersion) ||
    obj.stateVersion < 1
  ) {
    throw new Error('Backup has an invalid state version')
  }
  if (!Array.isArray(obj.items)) throw new Error('Backup has no items list')
  const items: unknown[] = obj.items
  const identity = identityFromSecret(hexToBytes(obj.secretKey))
  if (bytesToHex(identity.publicKey) !== obj.publicKey) {
    throw new Error('Backup public key does not match its secret key')
  }
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    contractId: obj.contractId,
    publicKey: obj.publicKey,
    secretKey: obj.secretKey,
    stateVersion: obj.stateVersion,
    items: canonicalItems(items),
  }
}
