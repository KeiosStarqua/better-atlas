import { describe, expect, test } from 'bun:test'
import {
  bytesToHex,
  createBackup,
  deriveBookmarkContractKey,
  hexToBytes,
  identityFromSecret,
  parseBackup,
  signBookmarkState,
  verifyBookmarkState,
  type SavedItem,
} from './bookmarks'

const SEED = new Uint8Array(32).fill(7)

describe('bookmark contract state', () => {
  test('signs canonical state and verifies it', () => {
    const identity = identityFromSecret(SEED)
    const items: SavedItem[] = [
      { id: 'zeta', saved_at: 2 },
      { id: 'alpha', saved_at: 1 },
    ]
    const { state, bytes } = signBookmarkState(SEED, 3, items)
    expect(state.items.map((item) => item.id)).toEqual(['alpha', 'zeta'])
    expect(state.owner).toBe(bytesToHex(identity.publicKey))
    const parsed = verifyBookmarkState(bytes, state.owner)
    expect(parsed).toEqual(state)
  })

  test('rejects tampering, wrong owner and non-canonical JSON', () => {
    const { state, bytes } = signBookmarkState(SEED, 1, [{ id: 'alpha', saved_at: 1 }])
    const tampered = new TextEncoder().encode(
      new TextDecoder().decode(bytes).replace('"alpha"', '"gamma"'),
    )
    expect(() => verifyBookmarkState(tampered)).toThrow()
    const other = bytesToHex(identityFromSecret(new Uint8Array(32).fill(9)).publicKey)
    expect(() => verifyBookmarkState(bytes, other)).toThrow()
    const spaced = new TextEncoder().encode(JSON.stringify(state, null, 2))
    expect(() => verifyBookmarkState(spaced)).toThrow()
  })

  test('rejects duplicate or unsorted item input before signing', () => {
    expect(() =>
      signBookmarkState(SEED, 1, [
        { id: 'a', saved_at: 1 },
        { id: 'a', saved_at: 2 },
      ]),
    ).toThrow()
  })
})

describe('bookmark contract key and backup', () => {
  test('derives a deterministic 32-byte contract id', () => {
    const identity = identityFromSecret(SEED)
    const wasm = new TextEncoder().encode('fake wasm bytes')
    const a = deriveBookmarkContractKey(wasm, identity.publicKey)
    const b = deriveBookmarkContractKey(wasm, identity.publicKey)
    expect(a.contractId).toBe(b.contractId)
    expect(a.codeHash.length).toBe(32)
    expect(a.instanceId.length).toBe(32)
  })

  test('backup round-trips secret, items and version', () => {
    const identity = identityFromSecret(SEED)
    const derived = deriveBookmarkContractKey(new TextEncoder().encode('wasm'), identity.publicKey)
    const backup = createBackup(identity, derived.contractId, 4, [
      { id: 'b', saved_at: 2 },
      { id: 'a', saved_at: 1 },
    ])
    const parsed = parseBackup(JSON.stringify(backup))
    expect(parsed.secretKey).toBe(bytesToHex(SEED))
    expect(parsed.contractId).toBe(derived.contractId)
    expect(parsed.stateVersion).toBe(4)
    expect(parsed.items.map((item) => item.id)).toEqual(['a', 'b'])
    expect(() => parseBackup('{"format":"other"}')).toThrow()
    const badKey = { ...backup, publicKey: bytesToHex(identityFromSecret(new Uint8Array(32).fill(3)).publicKey) }
    expect(() => parseBackup(JSON.stringify(badKey))).toThrow()
  })

  test('hex helpers reject malformed input', () => {
    expect(() => hexToBytes('abc')).toThrow()
    expect(() => hexToBytes('zz')).toThrow()
    expect(bytesToHex(hexToBytes('00ff'))).toBe('00ff')
  })
})
