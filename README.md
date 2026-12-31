# Better Atlas

A new frontend **contract** for the [Atlas](https://github.com/freenet/atlas) discovery index on Freenet: live, searchable, filterable, and packaged as a static web-container archive. Built with **TanStack Start** (React, SPA mode) and **Tailwind CSS v4**, no backend, no accounts, and no personal tracking.

Live on the local Freenet node after publishing:

- **Contract key:** `BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy`
- **URL:** `http://127.0.0.1:7509/v1/contract/web/BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy/`

## What it does

- **Reads the real Atlas backend:** resolves the current `atlas.index-contract` instance through its fixed pointer contract (`BwsKx5iDhjBJGDNAPtZbbC9f6twDAUrnb2Yh1D6Wng2K`), derives the index id from the pointer's code hash + Atlas root verifying key + `default` slug, then `GET`s and **subscribes** to the index contract over the local Freenet node's WebSocket command API. Update notifications trigger a re-fetch. Falls back to a baked-in index id only if the pointer cannot be resolved (reported in the UI).
- **Search:** live full-text search over title, snippet, tags and app slug with relevance ranking and highlights. Operators: `kind:room`, `tag:music`, `app:delta`, `is:featured`, `is:live`, `is:adult`, `is:saved`, `is:unclassified`, and `"exact phrases"`. All terms/phrases are ANDed.
- **Filters:** kind, host app (`Delta`, `River`, …), multi-tag AND, featured only, verified live, has adult sections, safe search. Every filter, the search query, sort, view and the "Show more" count live in the URL hash so links are shareable and browser back/forward works. A single facet gets its own route (`#/kind/room`, `#/app/delta`, `#/tag/music`, `#/featured`); a plain query or several facets use `#/search?q=music&kind=room&tags=music,chat`. Old `#/?kind=room` links redirect to the canonical route. Other pages: `#/collections`, `#/saved`, `#/about`, `#/entry/<id>`.
- **Sorting & views:** best match, featured first, newest/oldest added, recently verified, title A–Z; grid and list layouts; load-more paging.
- **Safe search:** on by default, persisted in `localStorage`; matches only the exact `general` landing and fails closed on unknown future classifications, while unclassified legacy entries remain visible (same semantics as the official Atlas UI).
- **Entry detail page:** full description, clickable tags, Open link (resolves Freenet contracts and root-signed app-registry resources such as River rooms and Delta sites), safety/classification details, locator inspector with copyable ids, record metadata, `ext` metadata, plain-language “Why am I seeing this?”, raw JSON, related entries, share link, and bookmark.
- **Open counts:** an optional shared click-counter contract (`BNXqkM1utkomRyyDmBC2e8HsgYic1CZWFW3TADxWwyyn`, source in `contracts/clicks/`) stores anonymous click events so cards and detail pages can show how many times entries were opened. The sidebar toggle turns the whole feature off: counts are hidden and no click is sent. Same-tab Open waits for the click update to be acknowledged (max 1.5s) before navigating so the click is not lost; counts are a rough popularity signal, not verified analytics.
- **Saved entries, collections, about:** bookmarks are stored in a per-user Freenet contract (`contracts/bookmarks`, parameters = the user's Ed25519 public key, state = one owner-signed canonical JSON envelope with version/items/signature). The secret key and a local cache live in localStorage when the browser allows it; in the published Freenet sandbox (where localStorage is unavailable) the key is kept in the local node's delegate secret store (`contracts/bookmark-key-delegate`, restricted to the Better Atlas website origin) so reloads keep the same contract. The Saved page adds JSON backup/restore (backup contains the secret key needed to keep updating the same contract). Collections page features curated Games (tag `game`, `/tag/game`) and Apps by Keios (explicit contract list, `/collection/keios-apps`) collections and groups by kind/host app/tag. Query params passed into the iframe by the gateway (e.g. `?collection=game`, `?collection=keios-apps`, `?tags=game&sort=newest`) auto-open the matching Explore view and are then cleared from the iframe URL. About page with live connection diagnostics, pointer/root keys, search syntax and shortcuts.
- **UI/UX:** warm paper/ink design with light/dark themes (system-aware, persisted, no flash), responsive sidebar + mobile drawer, keyboard shortcuts (`/` or `Ctrl/⌘ K` to focus search, `Esc` to clear/leave), loading skeletons, empty and error states with retry, accessible labels and focus styles, reduced-motion support.
- **Freenet sandbox resilience:** relative asset paths in the SPA shell (served under `/v1/contract/web/<id>/`), hash-based routing (no server rewrites needed), an explicit empty auth-token string for `freenet-stdlib` so it never touches `document.cookie` inside Freenet's opaque-origin sandboxed iframe, and `data-freenet-no-intercept` on every internal TanStack `<Link>` so the gateway's anchor-click shim doesn't mistake opaque-origin SPA links for cross-origin links (it would swallow clicks / open tabs instead of letting the router navigate).

## Stack / layout

- **TanStack Start** `1.170.3` with its Vite plugin in SPA mode (`spa.enabled` in `vite.config.ts`) and **hash history** (`src/router.tsx`) so the static output works from a Freenet web container at any base path.
- **TanStack Router** file routes: `src/routes/index.tsx`, `entry.$id.tsx`, `saved.tsx`, `collections.tsx`, `about.tsx`.
- **Tailwind CSS v4** via `@tailwindcss/vite`, with CSS-variable theme tokens in `src/styles.css`; local variable fonts via `@fontsource-variable/*` (no external font CDN needed on Freenet).
- **Data layer** (`src/lib/`): `freenet.ts` (WebSocket client, pointer resolution, reconnection, live updates, click-counter connection), `clicks.ts` (click contract id + event codec), `atlas.ts` (types, CBOR decode, id derivation, locator resolution, safe-search rule), `collections.ts` (curated collections + incoming iframe query parsing), `search.ts` (query parser, filters, ranking, facets), `store.tsx` (atlas + preference + clicks contexts), `format.ts`, `route-search.ts` (canonical routes + hash href helper).
- **Click counter contract** (`contracts/clicks/`): Rust/WASM Freenet contract whose state is a bounded set of `(8-byte event id, subject id)` records; merging is a commutative/idempotent set union capped at 50,000 events (largest event ids pruned first). Permissionless updates are accepted by design — anyone can add events, so counts are spoofable.
- **CBOR decoding** uses `cbor-x`; key derivation uses `@noble/hashes` BLAKE3 and `bs58`; the Freenet WebSocket framing uses `@freenetorg/freenet-stdlib`.
- **Build finalization** (`scripts/finalize-build.mjs`): rewrites absolute `/./assets/...` preloads in the generated SPA shell to relative `./assets/...`, writes `index.html`, copies the static site to `dist/webapp/`, and creates `dist/webapp.tar.xz`.

## Development

Requirements: Node 20+, npm, a running local Freenet node on `127.0.0.1:7509` (or point `VITE_NODE` elsewhere), and `bun` for the unit tests.

```bash
npm install
npm run dev         # http://localhost:3000, connects to ws://127.0.0.1:7509
VITE_NODE=127.0.0.1:7510 npm run dev   # alternate local node

npm run typecheck   # tsc --noEmit
npm test            # bun test src/lib (17 unit tests: search, filters, identity, decoding, clicks)
npm run build       # vite build + finalize -> dist/webapp/ + dist/webapp.tar.xz
```

Environment variables:

- `VITE_NODE` — dev-only node `host:port` (default `127.0.0.1:7509`).
- `VITE_ATLAS_INDEX_ID` — optional explicit index contract id baked at build time. Normally unset so the pointer contract is resolved at runtime. `src/lib/atlas.ts`'s `ATLAS_FALLBACK_INDEX_ID` is the last-resort fallback (`2fX8DTqY59Gi4DhUNUF5WuoKwk9vDQStM4ibaP5wqqCt` at the time of writing).

## Data CLI (Blood)

`tools/better-atlas-data` is a [Blood](https://github.com/anomalyco/blood) CLI (`blood 0.0.25`) for your own previews data and bookmarks. Run it from the repo root through `just`:

```bash
just data previews status
just data previews check                 # missing/tiny/orphan images, exits 1 on problems
just data previews list --missing --json
just data previews failures --json
just data previews retry [SUBJECT_ID...] # clear failure backoff so the next pass retries
just data previews remove SUBJECT_ID...  # drop preview(s) from manifest + delete images
just data previews prune                 # delete images not referenced by manifest
just data previews publish               # fdev website update --key "$PREVIEWS_KEY" stage

# Saved page -> export the recovery key; keep it in the env (or pass --key)
export BETTER_ATLAS_BOOKMARK_KEY='<base58 recovery key>'
just data bookmarks list --json
just data bookmarks add 'https://example.com/'
just data bookmarks remove 'https://example.com/'
```

- Preview mutations refuse while a capture pass holds `run.lock`; manifest writes are atomic and bump `version`/`updated_at`. After a local change, the next worker pass republishes the previews contract (or run `previews publish` immediately). Env overrides: `PREVIEWS_STATE_DIR`, `PREVIEWS_KEY`.
- Bookmarks accept the base58 recovery key or the 64-char hex secret, not the 24-word phrase. `bookmarks add/remove` verify the fetched state signature, bump the version, re-sign canonical JSON and push with `fdev execute update ... --as-state`. The contract id is derived from `src/contracts/bookmarks-contract.wasm` (override with `--wasm` or `BOOKMARKS_WASM`) and `fdev` is used for node access (override with `FDEV`).
- Build/tests: `cd tools/better-atlas-data && blood test && blood check && blood lint && blood build atlas_data.main -o bin/better-atlas-data`.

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

### Click-counter contract

The click counter is content-addressed (key = hash of WASM + empty params); no owner key is needed, but changing its code changes the contract id. `src/lib/clicks.ts` pins the current id, `BNXqkM1utkomRyyDmBC2e8HsgYic1CZWFW3TADxWwyyn`.

```bash
# Build (this machine's justrust toolchain needed the rustup stable rustc for the wasm target)
cd contracts/clicks
JUSTRUST_TOOLCHAIN=system RUSTC="$HOME/.rustup/toolchains/stable-x86_64-unknown-linux-gnu/bin/rustc" \
  /nix/store/qbij52iqp907k5skhw3vln1s5pwb42fz-justrust-0.1.119/bin/justrust build --release --target wasm32-unknown-unknown

# Publish with empty initial state; prints the new contract id
: > /tmp/empty-state.bin
fdev publish --code target/wasm32-unknown-unknown/release/better_atlas_clicks.wasm contract --state /tmp/empty-state.bin
```

Update `CLICK_CONTRACT_ID` in `src/lib/clicks.ts` (and the README key) if republishing, then rebuild/deploy the site.

### Preview images contract

Entry cards/detail heroes show a captured preview image when available, falling back to the
generated gradient plate. Previews live in a separate static website contract
(`better-atlas-previews`, key `Cz2LGzZ2RKFz8Ve77yL68DxZ6p15MxjCVorsgC6rPCm`) containing
`manifest.json` + `p/<subject_id>-<fingerprint>.jpg`; the frontend pins the id in
`src/lib/previews.ts` (`VITE_PREVIEWS_CONTRACT_ID` can override at build time).

The collector worker (`scripts/previews.ts`, requires Node 22+, `playwright-core` and a
Chromium binary via `CHROMIUM_PATH` or `/home/keios/.nix-profile/bin/chromium`) resolves the Atlas
index through the local Freenet node, screenshots new/changed live non-adult entries at 640×400,
and publishes the staged site with `fdev website update --key better-atlas-previews` only when the
manifest changed. State/staging lives in `~/.local/state/better-atlas-previews/`.

```bash
just previews-run       # one capture pass (then publish if changed)
just previews-start     # background loop, every 10 min (PREVIEWS_INTERVAL_MS)
just previews-stop      # stop the worker now
just previews-pause     # pause captures without killing the loop
just previews-resume    # resume captures
just previews-status    # worker state, preview count, last run
just previews-logs      # tail -f worker.log
```

Useful env vars: `PREVIEWS_CONCURRENCY` (default 2), `PREVIEWS_LIMIT`, `PREVIEWS_INTERVAL_MS`,
`PREVIEWS_TIMEOUT_MS`, `PREVIEWS_STATE_DIR`, `FREENET_NODE`, `CHROMIUM_PATH`.

## Limits / notes

- The Atlas index contract is read-only for this frontend and single-writer: only the curator's authorized keys can publish entries. Reviews, ratings, comments, self-submission and cross-device sync are not part of this contract; they would need a separate contract. Bookmarks use their own per-user contract (same backup key anywhere reads/writes the same state); theme, safe-search and click-count preferences stay local to the device. Bookmark contract state is public plaintext on Freenet — anyone who knows a contract id can read its bookmarks, only the holder of the Ed25519 secret key can update it. Inside the published Freenet sandbox iframe browser storage is unavailable (opaque origin), so the signing key is stored in the local node's delegate secret store and recovered on reload; download a backup to move the key between devices or survive a node reset.
- Open counts come from a separate permissionless Freenet contract: they count Open clicks from Better Atlas users, not unique people or actual site visits, and anyone can inflate them. State is capped at 50,000 events; past the cap new events only replace larger ids, so counts are approximate. Turning the sidebar "Open counts" toggle off hides counts and stops sending events.
- The index is one CBOR document fetched whole; current state is ~155 KB / 299 records (203 live, 96 tombstones). Contract limits are 20,000 records / 50 MiB state, which is fine for now but a future much larger index would need a server-side search layer.
- Search/filtering runs entirely in the browser.
- `dist/` artifacts (including `dist/webapp.tar.xz`) are gitignored; rebuild with `npm run build`.
