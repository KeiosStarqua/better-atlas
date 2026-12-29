import { createHashHistory } from '@tanstack/react-router'
import { stripGatewayParams } from './atlas'

/** Current app base path (`/v1/contract/web/<id>/`) without gateway-internal params. */
export function cleanAppBase(pathname: string, search: string): string {
  return stripGatewayParams(`${pathname}${search}`)
}

export function createAppHashHistory() {
  const history = createHashHistory()
  history.createHref = (href) =>
    `${cleanAppBase(window.location.pathname, window.location.search)}#${href}`
  return history
}

/** TanStack Link hydration keeps prerendered hrefs; rewrite them in place. */
export function fixRenderedHrefs(
  doc: Document,
  createHref: (href: string) => string,
): void {
  for (const el of doc.querySelectorAll<HTMLAnchorElement>('a[data-freenet-no-intercept]')) {
    const attr = el.getAttribute('href')
    if (!attr || attr.includes('#') || /^[a-z][a-z0-9+.-]*:/i.test(attr)) continue
    const fixed = createHref(attr)
    if (fixed !== attr) el.setAttribute('href', fixed)
  }
}
