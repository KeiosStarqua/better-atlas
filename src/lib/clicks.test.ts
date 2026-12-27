import { describe, expect, test } from 'bun:test'
import {
  CLICK_EVENT_ID_BYTES,
  decodeClickCounts,
  encodeClickDelta,
  newClickEventId,
} from './clicks'

function eventId(n: number): Uint8Array {
  const id = new Uint8Array(CLICK_EVENT_ID_BYTES)
  id[CLICK_EVENT_ID_BYTES - 1] = n
  return id
}

describe('click counter codec', () => {
  test('counts events per subject', () => {
    const bytes = new Uint8Array([
      ...encodeClickDelta('alpha', eventId(1)),
      ...encodeClickDelta('beta', eventId(2)),
      ...encodeClickDelta('alpha', eventId(3)),
    ])
    const counts = decodeClickCounts(bytes)
    expect(counts.get('alpha')).toBe(2)
    expect(counts.get('beta')).toBe(1)
    expect(counts.get('missing')).toBeUndefined()
  })

  test('same event id is idempotent', () => {
    const bytes = new Uint8Array([
      ...encodeClickDelta('alpha', eventId(1)),
      ...encodeClickDelta('alpha', eventId(1)),
    ])
    expect(decodeClickCounts(bytes).get('alpha')).toBe(1)
  })

  test('generated event ids are 8 bytes and vary', () => {
    const a = newClickEventId()
    const b = newClickEventId()
    expect(a.length).toBe(8)
    expect(Array.from(a)).not.toEqual(Array.from(b))
  })

  test('rejects truncated/malformed payloads and bad subject ids', () => {
    expect(() => decodeClickCounts(new Uint8Array([1, 2, 3]))).toThrow()
    const badLen = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 1, 0, 5, 65])
    expect(() => decodeClickCounts(badLen)).toThrow()
    expect(() => encodeClickDelta('', eventId(1))).toThrow()
    expect(() => encodeClickDelta('x', new Uint8Array(4))).toThrow()
  })
})
