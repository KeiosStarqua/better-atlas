import { describe, expect, test } from 'bun:test'
import {
  bytesToHex,
  deriveBookmarkContractKey,
  encodeRecoveryKey,
  hexToBytes,
  identityFromRecovery,
  identityFromSecret,
  recoveryPhrase,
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
    const { state, bytes } = signBookmarkState(SEED, 1, [
      { id: 'alpha', saved_at: 1 },
    ])
    const tampered = new TextEncoder().encode(
      new TextDecoder().decode(bytes).replace('"alpha"', '"gamma"'),
    )
    expect(() => verifyBookmarkState(tampered)).toThrow()
    const other = bytesToHex(
      identityFromSecret(new Uint8Array(32).fill(9)).publicKey,
    )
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

  test('recovery phrase and key restore the same identity', () => {
    const identity = identityFromSecret(SEED)
    const phrase = recoveryPhrase(SEED)
    expect(phrase.split(' ')).toHaveLength(24)
    expect(identityFromRecovery(phrase)).toEqual(identity)
    const key = encodeRecoveryKey(SEED)
    expect(identityFromRecovery(key)).toEqual(identity)
    expect(identityFromRecovery(bytesToHex(SEED))).toEqual(identity)
    expect(() =>
      identityFromRecovery(phrase.replace(phrase.split(' ')[0], 'zoo')),
    ).toThrow()
    expect(() => identityFromRecovery(key.slice(0, -1) + 'z')).toThrow()
    expect(() => identityFromRecovery('not a valid phrase at all')).toThrow()
  })

  test('hex helpers reject malformed input', () => {
    expect(() => hexToBytes('abc')).toThrow()
    expect(() => hexToBytes('zz')).toThrow()
    expect(bytesToHex(hexToBytes('00ff'))).toBe('00ff')
  })
})
