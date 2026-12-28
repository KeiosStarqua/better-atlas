/**
 * Shared click counter contract helpers.
 *
 * The contract (`contracts/clicks`) stores a bounded set of click events:
 * `[event_id: 8 bytes][subject_len: u16 BE][subject utf-8]`. Counts are derived
 * client-side by counting events per subject id.
 */

export const CLICK_CONTRACT_ID = 'BNXqkM1utkomRyyDmBC2e8HsgYic1CZWFW3TADxWwyyn'
// Code hash of the published clicks contract. UPDATE requests must carry the
// full key (instance id + code hash); without it the node rejects the update
// until an initial GET returns the key, dropping fast clicks after reload.
export const CLICK_CONTRACT_CODE_HASH =
  '6QzaZMFJhx57ejewYcR7zmJAbiBbbUUJqqpW3qLcbVtz'
export const CLICK_EVENT_ID_BYTES = 8
const MAX_SUBJECT_BYTES = 128

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function newClickEventId(): Uint8Array {
  const id = new Uint8Array(CLICK_EVENT_ID_BYTES)
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    crypto.getRandomValues(id)
  } else {
    for (let i = 0; i < id.length; i++) id[i] = Math.floor(Math.random() * 256)
  }
  return id
}

export function encodeClickDelta(
  subjectId: string,
  eventId: Uint8Array,
): Uint8Array {
  const subject = encoder.encode(subjectId)
  if (eventId.length !== CLICK_EVENT_ID_BYTES) {
    throw new Error(`click event id must be ${CLICK_EVENT_ID_BYTES} bytes`)
  }
  if (subject.length === 0 || subject.length > MAX_SUBJECT_BYTES) {
    throw new Error('invalid subject id for click counter')
  }
  const out = new Uint8Array(CLICK_EVENT_ID_BYTES + 2 + subject.length)
  out.set(eventId, 0)
  out[CLICK_EVENT_ID_BYTES] = subject.length >>> 8
  out[CLICK_EVENT_ID_BYTES + 1] = subject.length & 0xff
  out.set(subject, CLICK_EVENT_ID_BYTES + 2)
  return out
}

export function decodeClickCounts(bytes: Uint8Array): Map<string, number> {
  const counts = new Map<string, number>()
  const seen = new Set<string>()
  let offset = 0
  while (offset < bytes.length) {
    if (bytes.length - offset < CLICK_EVENT_ID_BYTES + 2) {
      throw new Error('truncated click record')
    }
    let eventKey = ''
    for (let i = 0; i < CLICK_EVENT_ID_BYTES; i++) {
      eventKey += bytes[offset + i].toString(16).padStart(2, '0')
    }
    const len =
      (bytes[offset + CLICK_EVENT_ID_BYTES] << 8) |
      bytes[offset + CLICK_EVENT_ID_BYTES + 1]
    offset += CLICK_EVENT_ID_BYTES + 2
    if (len === 0 || len > MAX_SUBJECT_BYTES || bytes.length - offset < len) {
      throw new Error('invalid click record')
    }
    const subject = decoder.decode(bytes.subarray(offset, offset + len))
    offset += len
    if (seen.has(eventKey)) continue
    seen.add(eventKey)
    counts.set(subject, (counts.get(subject) ?? 0) + 1)
  }
  return counts
}

/**
 * Same-tab navigation that mirrors the Freenet shell's own anchor handling:
 * ask the shell to navigate (the sandboxed iframe cannot), and fall back to a
 * plain assign when not framed. Called after a click is persisted, because the
 * shell's capture-phase interceptor would otherwise navigate away first.
 */
export function navigateSameTab(href: string): void {
  const absolute = new URL(href, window.location.href).href
  if (window.parent !== window) {
    window.parent.postMessage(
      { __freenet_shell__: true, type: 'navigate', href: absolute },
      '*',
    )
    return
  }
  window.location.assign(absolute)
}
