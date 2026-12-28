// Custom saved links: bookmark a Freenet contract id or URL that is not in
// the Atlas index. Encoded as a `url:`-prefixed bookmark id so the existing
// signed bookmark contract stores and syncs it unchanged.

import bs58 from 'bs58'
import { contractWebHref } from './atlas'
import { MAX_BOOKMARK_ID_BYTES } from './bookmarks'

export const CUSTOM_BOOKMARK_PREFIX = 'url:'

export type CustomBookmarkKind = 'freenet' | 'external'

export interface CustomBookmark {
  id: string
  href: string
  kind: CustomBookmarkKind
  title: string
  detail: string
  /** Freenet contract id, when the link points at a gateway contract page. */
  contractId?: string
}

interface ParsedFreenetPath {
  contractId: string
  suffix: string
}

function isContractId(value: string): boolean {
  if (!value) return false
  try {
    return bs58.decode(value).length === 32
  } catch {
    return false
  }
}

function parseFreenetPath(pathname: string): ParsedFreenetPath | null {
  const match = /^\/v1\/contract\/web\/([^/]+)(\/.*)?$/.exec(pathname)
  if (!match || !isContractId(match[1])) return null
  return { contractId: match[1], suffix: match[2] ?? '/' }
}

function freenetHref(contractId: string, suffix: string): string {
  return contractWebHref(contractId, suffix)
}

function describeHref(href: string): Omit<CustomBookmark, 'id'> | null {
  let url: URL
  try {
    if (/^https?:\/\//i.test(href)) {
      url = new URL(href)
    } else if (href.startsWith('/v1/contract/web/')) {
      url = new URL(href, 'http://relative.invalid')
    } else {
      return null
    }
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  const isRelative = !/^https?:\/\//i.test(href)
  if (isRelative && url.host !== 'relative.invalid') return null
  const parsed = parseFreenetPath(url.pathname)
  if (parsed) {
    const suffix = `${parsed.suffix}${url.search}${url.hash}`
    return {
      href,
      kind: 'freenet',
      contractId: parsed.contractId,
      title: parsed.contractId,
      detail: parsed.suffix === '/' && !url.search && !url.hash
        ? 'Freenet contract'
        : suffix,
    }
  }
  if (isRelative) return null
  return {
    href,
    kind: 'external',
    title: url.hostname,
    detail: url.href,
  }
}

/** Parse pasted user input (contract id or URL) into a bookmark id. */
export function customBookmarkFromInput(raw: string): CustomBookmark {
  const value = raw.trim()
  if (!value) throw new Error('Paste a contract id or URL')

  let href: string
  if (isContractId(value)) {
    href = freenetHref(value, '/')
  } else if (value.startsWith('/v1/contract/web/')) {
    let url: URL
    try {
      url = new URL(value, 'http://relative.invalid')
    } catch {
      throw new Error('Enter a valid contract id or URL')
    }
    const parsed = parseFreenetPath(url.pathname)
    if (!parsed) throw new Error('Enter a valid contract id or URL')
    href = `${freenetHref(parsed.contractId, parsed.suffix)}${url.search}${url.hash}`
  } else {
    let url: URL
    try {
      url = new URL(value)
    } catch {
      throw new Error('Enter a valid contract id or URL')
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('Only http and https URLs can be saved')
    }
    const parsed = parseFreenetPath(url.pathname)
    if (parsed) {
      href = `${freenetHref(parsed.contractId, parsed.suffix)}${url.search}${url.hash}`
    } else {
      href = url.href
    }
  }

  const id = `${CUSTOM_BOOKMARK_PREFIX}${href}`
  if (new TextEncoder().encode(id).length > MAX_BOOKMARK_ID_BYTES) {
    throw new Error('That link is too long to bookmark')
  }
  const described = describeHref(href)
  if (!described) throw new Error('Enter a valid contract id or URL')
  return { id, ...described }
}

/** Decode a stored custom bookmark id; null for non-custom or malformed ids. */
export function parseCustomBookmark(id: string): CustomBookmark | null {
  if (!id.startsWith(CUSTOM_BOOKMARK_PREFIX)) return null
  const href = id.slice(CUSTOM_BOOKMARK_PREFIX.length)
  const described = describeHref(href)
  return described ? { id, ...described } : null
}
