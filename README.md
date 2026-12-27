# Better Atlas

A new frontend **contract** for the [Atlas](https://github.com/freenet/atlas) discovery index on Freenet: live, searchable, filterable, and packaged as a static web-container archive. Built with **TanStack Start** (React, SPA mode) and **Tailwind CSS v4**, no backend and no tracking.

Live on the local Freenet node after publishing:

- **Contract key:** `BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy`
- **URL:** `http://127.0.0.1:7509/v1/contract/web/BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy/`

## What it does

- **Reads the real Atlas backend:** resolves the current `atlas.index-contract` instance through its fixed pointer contract (`BwsKx5iDhjBJGDNAPtZbbC9f6twDAUrnb2Yh1D6Wng2K`), derives the index id from the pointer's code hash + Atlas root verifying key + `default` slug, then `GET`s and **subscribes** to the index contract over the local Freenet node's WebSocket command API. Update notifications trigger a re-fetch. Falls back to a baked-in index id only if the pointer cannot be resolved (reported in the UI).
- **Search:** live full-text search over title, snippet, tags and app slug with relevance ranking and highlights. Operators: `kind:room`, `tag:music`, `app:delta`, `is:featured`, `is:live`, `is:adult`, `is:saved`, `is:unclassified`, and `"exact phrases"`. All terms/phrases are ANDed.
- **Filters:** kind, host app (`Delta`, `River`, …), multi-tag AND, featured only, verified live, has adult sections, safe search. Every filter and the search query live in the URL hash (`#/?q=music&kind=room&tags=music,chat`) so links are shareable and browser back/forward works.
- **Sorting & views:** best match, featured first, newest/oldest added, recently verified, title A–Z; grid and list layouts; load-more paging.
- **Safe search:** on by default, persisted in `localStorage`; matches only the exact `general` landing and fails closed on unknown future classifications, while unclassified legacy entries remain visible (same semantics as the official Atlas UI).
- **Entry detail page:** full description, clickable tags, Open link (resolves Freenet contracts and root-signed app-registry resources such as River rooms and Delta sites), safety/classification details, locator inspector with copyable ids, record metadata, `ext` metadata, plain-language “Why am I seeing this?”, raw JSON, related entries, share link, and bookmark.
- **Saved entries, collections, about:** localStorage bookmarks with their own page; Collections page grouping by kind/host app/tag; About page with live connection diagnostics, pointer/root keys, search syntax and shortcuts.
- **UI/UX:** warm paper/ink design with light/dark themes (system-aware, persisted, no flash), responsive sidebar + mobile drawer, keyboard shortcuts (`/` or `Ctrl/⌘ K` to focus search, `Esc` to clear/leave), loading skeletons, empty and error states with retry, accessible labels and focus styles, reduced-motion support.
- **Freenet sandbox resilience:** relative asset paths in the SPA shell (served under `/v1/contract/web/<id>/`), hash-based routing (no server rewrites needed), an explicit empty auth-token string for `freenet-stdlib` so it never touches `document.cookie` inside Freenet's opaque-origin sandboxed iframe, and `data-freenet-no-intercept` on every internal TanStack `<Link>` so the gateway's anchor-click shim doesn't mistake opaque-origin SPA links for cross-origin links (it would swallow clicks / open tabs instead of letting the router navigate).

## Stack / layout

- **TanStack Start** `1.170.3` with its Vite plugin in SPA mode (`spa.enabled` in `vite.config.ts`) and **hash history** (`src/router.tsx`) so the static output works from a Freenet web container at any base path.
- **TanStack Router** file routes: `src/routes/index.tsx`, `entry.$id.tsx`, `saved.tsx`, `collections.tsx`, `about.tsx`.
- **Tailwind CSS v4** via `@tailwindcss/vite`, with CSS-variable theme tokens in `src/styles.css`; local variable fonts via `@fontsource-variable/*` (no external font CDN needed on Freenet).
- **Data layer** (`src/lib/`): `freenet.ts` (WebSocket client, pointer resolution, reconnection, live updates), `atlas.ts` (types, CBOR decode, id derivation, locator resolution, safe-search rule), `search.ts` (query parser, filters, ranking, facets), `store.tsx` (atlas + preference contexts), `format.ts`, `route-search.ts`.
- **CBOR decoding** uses `cbor-x`; key derivation uses `@noble/hashes` BLAKE3 and `bs58`; the Freenet WebSocket framing uses `@freenetorg/freenet-stdlib`.
- **Build finalization** (`scripts/finalize-build.mjs`): rewrites absolute `/./assets/...` preloads in the generated SPA shell to relative `./assets/...`, writes `index.html`, copies the static site to `dist/webapp/`, and creates `dist/webapp.tar.xz`.

## Development

Requirements: Node 20+, npm, a running local Freenet node on `127.0.0.1:7509` (or point `VITE_NODE` elsewhere), and `bun` for the unit tests.

```bash
npm install
npm run dev         # http://localhost:3000, connects to ws://127.0.0.1:7509
VITE_NODE=127.0.0.1:7510 npm run dev   # alternate local node

npm run typecheck   # tsc --noEmit
npm test            # bun test src/lib (13 unit tests: search, filters, identity, decoding)
npm run build       # vite build + finalize -> dist/webapp/ + dist/webapp.tar.xz
```

Environment variables:

- `VITE_NODE` — dev-only node `host:port` (default `127.0.0.1:7509`).
- `VITE_ATLAS_INDEX_ID` — optional explicit index contract id baked at build time. Normally unset so the pointer contract is resolved at runtime. `src/lib/atlas.ts`'s `ATLAS_FALLBACK_INDEX_ID` is the last-resort fallback (`2fX8DTqY59Gi4DhUNUF5WuoKwk9vDQStM4ibaP5wqqCt` at the time of writing).

## Publish / update on Freenet

The published contract was created with `fdev website init better-atlas` (key saved outside the repo at `~/.config/freenet/website-keys/better-atlas.toml` — **back it up**; losing it means the contract can never be updated). The archive contains `index.html` and `assets/` at its root.

```bash
# First publish (creates a new contract and key)
fdev website init <name>
fdev website publish --key <name> dist/webapp

# Update the existing contract with a higher version
npm run deploy   # = npm run build && fdev website update --key better-atlas dist/webapp
```

If you want to publish through the generic River/Atlas web-container contract instead (the format with CBOR metadata + owner signature), `dist/webapp` and `dist/webapp.tar.xz` are exactly the static site archive expected by `atlasctl webapp-sign` / `webapp-put` or River's `web-container-tool`. Copy `dist/webapp.tar.xz` as `webapp.tar.xz` for those flows.

## Limits / notes

- The Atlas index contract is read-only for this frontend and single-writer: only the curator's authorized keys can publish entries. Reviews, ratings, comments, self-submission and cross-device sync are not part of this contract; they would need a separate contract. Bookmarks, theme and safe-search preferences are local to this device only.
- The index is one CBOR document fetched whole; current state is ~155 KB / 299 records (203 live, 96 tombstones). Contract limits are 20,000 records / 50 MiB state, which is fine for now but a future much larger index would need a server-side search layer.
- Search/filtering runs entirely in the browser.
- `dist/` artifacts (including `dist/webapp.tar.xz`) are gitignored; rebuild with `npm run build`.
