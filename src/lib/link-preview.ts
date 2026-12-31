// Title preview for custom saved Freenet links, following better-river's
// link-preview: fetch the raw page through the `?__sandbox=1` gateway route and
// parse its <head> as text (untrusted contract HTML is never executed).

const MAX_TITLE_LEN = 200
const MAX_HEAD_BYTES = 128 * 1024
const TIMEOUT_MS = 8000
const SUCCESS_TTL_MS = 10 * 60_000
const FAILURE_TTL_MS = 30_000
const MAX_CACHE_ENTRIES = 200

/** Same-origin fetch path for a stored Freenet bookmark: no hash, sandboxed raw HTML. */
export function previewFetchPath(href: string): string {
  const withoutHash = href.split('#', 1)[0] ?? href
  if (/[?&]__sandbox=/.test(withoutHash)) return withoutHash
  return `${withoutHash}${withoutHash.includes('?') ? '&' : '?'}__sandbox=1`
}

function gatewayOrigin(): string {
  if (import.meta.env.DEV) {
    const node =
      (import.meta.env.VITE_NODE as string | undefined) ?? '127.0.0.1:7509'
    return `http://${node}`
  }
  return ''
}

function decodeEntities(value: string): string {
  return value.replace(
    /&(?:#(\d+)|#x([0-9A-Fa-f]+)|([a-zA-Z]+));/g,
    (entity, dec?: string, hex?: string, named?: string) => {
      if (dec) {
        const code = Number.parseInt(dec, 10)
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
      }
      if (hex) {
        const code = Number.parseInt(hex, 16)
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity
      }
      switch (named?.toLowerCase()) {
        case 'amp':
          return '&'
        case 'lt':
          return '<'
        case 'gt':
          return '>'
        case 'quot':
          return '"'
        case 'apos':
          return "'"
        case 'nbsp':
          return ' '
        case 'mdash':
          return '—'
        case 'ndash':
          return '–'
        case 'hellip':
          return '…'
        case 'rsquo':
          return '’'
        case 'lsquo':
          return '‘'
        case 'ldquo':
          return '“'
        case 'rdquo':
          return '”'
        default:
          return entity
      }
    },
  )
}

function normalizeTitle(raw: string): string | null {
  const flat = decodeEntities(raw).replace(/\s+/g, ' ').trim()
  if (!flat) return null
  const chars = [...flat]
  return chars.length > MAX_TITLE_LEN
    ? `${chars.slice(0, MAX_TITLE_LEN - 1).join('')}…`
    : flat
}

function parseMetaTags(html: string): Map<string, string> {
  const metas = new Map<string, string>()
  const tagRe = /<meta\b[^>]*>/gi
  let tag: RegExpExecArray | null
  while ((tag = tagRe.exec(html)) !== null) {
    const attrs = new Map<string, string>()
    const attrRe =
      /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
    let attr: RegExpExecArray | null
    while ((attr = attrRe.exec(tag[0])) !== null) {
      attrs.set(attr[1]!.toLowerCase(), attr[2] ?? attr[3] ?? attr[4] ?? '')
    }
    const key = (attrs.get('name') ?? attrs.get('property') ?? '').toLowerCase()
    const content = attrs.get('content')
    if (key && content !== undefined && !metas.has(key)) metas.set(key, content)
  }
  return metas
}

/** Extract a page title from raw contract HTML; null when none/gateway shell. */
export function parsePreviewTitle(html: string): string | null {
  if (/<iframe\b[^>]*\bid=["']app["']/i.test(html)) return null
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(cleaned)
  const metas = parseMetaTags(cleaned)
  return (
    normalizeTitle(titleMatch?.[1] ?? '') ??
    normalizeTitle(metas.get('og:title') ?? '')
  )
}

async function readHeadPrefix(response: Response): Promise<string | null> {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
  if (
    !contentType.includes('text/html') &&
    !contentType.includes('application/xhtml+xml')
  ) {
    return null
  }
  const body = response.body
  if (!body) return (await response.text()).slice(0, MAX_HEAD_BYTES)
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let text = ''
  let bytes = 0
  try {
    while (bytes < MAX_HEAD_BYTES) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      text += decoder.decode(value, { stream: true })
      if (/<\/head\s*>|<body[\s>]/i.test(text)) break
    }
  } finally {
    try {
      await reader.cancel()
    } catch {
      // The stream may already be closed.
    }
  }
  return text.slice(0, MAX_HEAD_BYTES)
}

interface CacheEntry {
  title: string | null
  expires: number
}

const cache = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<string | null>>()

function remember(key: string, title: string | null): void {
  if (cache.has(key)) cache.delete(key)
  cache.set(key, {
    title,
    expires: Date.now() + (title ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
  })
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

async function requestTitle(fetchPath: string): Promise<string | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(`${gatewayOrigin()}${fetchPath}`, {
      signal: controller.signal,
      headers: { Accept: 'text/html' },
      cache: 'no-store',
    })
    if (!response.ok) return null
    const head = await readHeadPrefix(response)
    return head ? parsePreviewTitle(head) : null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

/** Fetch (cached) the HTML title of a Freenet bookmark href; null on failure. */
export function fetchPreviewTitle(href: string): Promise<string | null> {
  const key = previewFetchPath(href)
  const cached = cache.get(key)
  if (cached && cached.expires > Date.now()) {
    return Promise.resolve(cached.title)
  }
  const running = inflight.get(key)
  if (running) return running
  const task = requestTitle(key).then((title) => {
    remember(key, title)
    inflight.delete(key)
    return title
  })
  inflight.set(key, task)
  return task
}
