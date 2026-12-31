# Better Atlas — agent notes

## Deploy rule (Keios, 2026-12-27)

- When a feature or fix is finished and verified, **automatically deploy to Freenet** without asking:
  `npm run deploy` (= `npm run build && fdev website update --key better-atlas dist/webapp`).
- Deploy only after `npm run typecheck` / `npm test` / `npm run build` pass. If deploy fails, report the
  error and leave the work uncommitted/blocked rather than claiming success.
- Use the existing `better-atlas` website key (`~/.config/freenet/website-keys/better-atlas.toml`);
  never print or commit the key.
- Report the deployed contract key and URL in the final reply:
  - key: `BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy`
  - URL: `http://127.0.0.1:7509/v1/contract/web/BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy/`
- Once the previews contract exists, refresh/publish it (`fdev website update --key better-atlas-previews ...`)
  before updating the frontend contract so new previews and UI ship together; update this note with its key.
- Deploying is part of "done": commit the feature, then deploy (or deploy then commit), and include the
  deployment result in the summary.

## Open counts (Keios, 2026-12-27)

- Per-entry open counts use a separate permissionless Freenet contract, source in `contracts/clicks/`:
  key `BNXqkM1utkomRyyDmBC2e8HsgYic1CZWFW3TADxWwyyn` (empty params, content-addressed — editing the
  contract code changes the key, so republish and update `CLICK_CONTRACT_ID` in `src/lib/clicks.ts`).
- State is a bounded set of `[event_id: 8][subject_len: u16 BE][subject utf-8]` records (max 50,000);
  `8`-byte random event ids keep retries idempotent; merge is union + prune-largest-id. Summary is the
  sorted event ids; counts are derived in the client by `decodeClickCounts` (`src/lib/clicks.ts`).
- Frontend: `connectClicks` in `src/lib/freenet.ts` (separate WS connection, GET+SUBSCRIBE, UPDATE
  deltas, queued until key known) and `ClicksProvider`/`useClicks` in `src/lib/store.tsx`.
- Sidebar "Open counts" toggle (`clickCounts` pref, `localStorage` key `better-atlas.click-counts`,
  default on) controls the whole feature: off = no click contract connection, counts hidden, no
  updates sent. Treat counts as spoofable popularity, not analytics.
- Contract build/test on this machine (the justrust toolchain lacks wasm std; use the rustup stable
  rustc for both native tests and wasm build):
  `JUSTRUST_TOOLCHAIN=system RUSTC="$HOME/.rustup/toolchains/stable-x86_64-unknown-linux-gnu/bin/rustc" /nix/store/qbij52iqp907k5skhw3vln1s5pwb42fz-justrust-0.1.119/bin/justrust test` (or `build --release --target wasm32-unknown-unknown`).
  Publish: `fdev publish --code contracts/clicks/target/wasm32-unknown-unknown/release/better_atlas_clicks.wasm contract --state <empty-file>`.
- Verified end to end against local node: GET empty state -> UPDATE delta -> UPDATE notification fires -> GET shows 18-byte record for `__test__` (one test event remains in production click state; harmless).
- Click gotcha (fixed 2026-12-27): same-tab Open navigates away and could drop the WS UPDATE before it reached the node, so the count bounced back to 0 after reload. `recordClick` now returns a promise resolved on node ACK (or 1.5s timeout) and Open anchors `preventDefault()` then navigate after it; queued retries reuse the same event id (previously each retry minted a new id). Verified with Playwright on the deployed site: card Open and detail Open each persisted (`0 opens` -> `1 open` -> `2 opens` after reload), including navigating to the target contract before returning.
- Click UPDATE key (fixed 2026-12-28): the node rejects `UPDATE` addressed by instance id alone (`ContractKey.code` must be the 32-byte code hash), so updates waited on the initial GET; clicking right after a reload before that GET returned showed the optimistic count then lost the click (no UPDATE reached the node). `CLICK_CONTRACT_CODE_HASH` in `src/lib/clicks.ts` now builds the full `ContractKey` up front and pending clicks flush immediately on socket open. Republish the clicks contract -> update both `CLICK_CONTRACT_ID` and `CLICK_CONTRACT_CODE_HASH`.

## Preview images contract (Keios, 2026-12-27)

- Site preview screenshots live in a separate static website contract, key
  `Cz2LGzZ2RKFz8Ve77yL68DxZ6p15MxjCVorsgC6rPCm` (signing key `better-atlas-previews` at
  `~/.config/freenet/website-keys/better-atlas-previews.toml`, back it up). `src/lib/previews.ts` pins
  `PREVIEWS_CONTRACT_ID` (overridable with `VITE_PREVIEWS_CONTRACT_ID`).
- Worker `scripts/previews.ts` (Node 22 runs TS directly; `playwright-core` devDep + system Chromium)
  resolves the Atlas pointer/index over WS, skips adult/unresolvable entries, captures each entry in a
  fresh headless Chromium context at 640×400 JPEG q70 through the local gateway
  (`?__sandbox=1`, external requests blocked for Freenet entries), and stores images + `manifest.json`
  under `~/.local/state/better-atlas-previews/stage/`. Fingerprint = version/added_at/title/locator;
  unchanged entries are skipped, failures back off 30m..24h in `state.json`, tombstoned/adult entries
  are pruned, and `fdev website update --key better-atlas-previews <stage>` runs only when the manifest
  hash changed. `index.html` is a placeholder (website publish requires it).
- River rooms (`kind` Room or `AppResource.app` = river) and the River app itself (title "River" or contract `raAqMh…`) are never captured or shown: `isRiverEntry`
  in `src/lib/atlas.ts` is checked by the worker (eligibility, so old River previews get pruned on the
  next pass) and by `usePreview` (UI), to avoid exposing chat messages.
- Control via `justfile` (state dir `~/.local/state/better-atlas-previews/`): `just previews-run`
  (one pass), `just previews-start` (background loop, interval 10 min, log in `worker.log`),
  `just previews-stop` (SIGTERM, closes Chromium, immediate off), `just previews-pause`/`resume`
  (flag file; loop waits paused), `just previews-status`, `just previews-logs`. Env overrides:
  `PREVIEWS_STATE_DIR`, `PREVIEWS_INTERVAL_MS`, `PREVIEWS_CONCURRENCY` (default 2), `PREVIEWS_LIMIT`,
  `PREVIEWS_TIMEOUT_MS`, `PREVIEWS_SETTLE_MS`, `CHROMIUM_PATH`, `FREENET_NODE`.
- Frontend: `CoverPlate` in `src/components/ui.tsx` uses `usePreview(entry)` (manifest fetched once
  per 5 min, cached module-level, `cache: 'no-store'`); missing/errored images or adult entries fall
  back to the existing gradient plate with no layout change. Dev uses `http://${VITE_NODE}` as gateway
  origin; production uses relative `/v1/contract/web/<previews-id>/...`.
- Verified: capture + publish for live entries via local node; gateway serves manifest 200 JSON and
  images 200 image/jpeg; `just previews-pause/run/resume/status` and `start/stop` lifecycle tested.

## Custom saved links (Keios, 2026-12-28)

- Saved page has a paste field for a Freenet contract id or HTTP(S) URL that is not in Atlas.
  `src/lib/custom-bookmarks.ts` encodes the target as a `url:`-prefixed bookmark id (so the signed
  bookmark contract needs no change), normalizes gateway `/v1/contract/web/<id>/…` URLs to relative
  gateway paths, rejects non-http(s) schemes and ids over 256 bytes. Hash routes from Freenet SPA
  apps (`#/tools/json-to-yaml`, `#/category/office`) are kept; gateway-internal `?__sandbox=1` /
  `authToken` params are stripped while other query params stay (`stripGatewayParams` in
  `src/lib/atlas.ts`, also applied by `resolveLocator`/`contractWebHref`). `parseCustomBookmark`
  decodes stored ids for the "Saved links" cards (no previews, no Atlas search/safe-search filtering).
- Freenet saved-link cards fetch the page title at display time via `fetchPreviewTitle` in
  `src/lib/link-preview.ts` (same approach as better-river's link preview): raw HTML through the
  same-origin `?__sandbox=1` gateway route, head prefix only (128 KB), parsed as text without
  executing scripts, in-memory cache (10 min success / 30 s failure). Falls back to the contract id
  if the fetch fails; external links keep the hostname. Dev uses `VITE_NODE` as gateway origin.

## Saved bookmarks contract (Keios, 2026-12-27)

- Per-user bookmarks live in `contracts/bookmarks/` (params = 32-byte Ed25519 public key, so each
  user gets their own contract; no fixed shared key). State is canonical JSON
  `{version,owner,items:[{id,saved_at}],signature}`; owner signs payload JSON with Ed25519, items
  sorted by UTF-8 id, max 5000 items; merge picks highest valid version, then lexicographically
  highest state bytes. Summary = tag + version + first 16 signature bytes; delta = full state unless
  summaries match. WASM in `src/contracts/bookmarks-contract.wasm` (rebuilt from the crate; changing it
  changes every user's contract id, so treat upgrades as a migration).
- Frontend: pure state/crypto/key/backup helpers in `src/lib/bookmarks.ts` (+ tests in
  `bookmarks.test.ts`), contract client in `src/lib/bookmarks-sync.ts`, wired through
  `PreferencesProvider` (`usePreferences` exposes status/contractId/export/restore). localStorage keys:
  `better-atlas.bookmark-identity` (secret) and `better-atlas.bookmark-cache` (items/version); old
  `better-atlas.saved` array is migrated on first load. Saved page exports a 24-word BIP39 recovery
  phrase (`entropyToMnemonic(secretKey)`, so the same 256-bit secret maps 1:1 to 24 BIP39 words)
  and a base58 recovery key (`[1, ...secretKey, blake3(payload)[0..4]]`); Restore accepts either
  plus the legacy hex secret, fetches the existing contract by the derived key before swapping
  identity (so network failure keeps the current identity), and never overwrites remote state.
  Contract state itself is public plaintext on Freenet; JSON export/import was removed.
- In the published gateway iframe localStorage throws (opaque origin). There the app uses
  `contracts/bookmark-key-delegate` (`src/contracts/bookmark-key-delegate.wasm`, delegate key
  `f030ef133a3753c42b22ee19ec2dd63ace4cdec55072e2c6b215f510eb5f8fed`): it stores the bookmark secret in
  the node's delegate secret store and returns it on reload; it only authorizes
  `MessageOrigin::WebApp(BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy)` (the website contract id is
  hardcoded; rebuilding/changing the delegate or website contract id re-keys/breaks the secret store).
  UI talks to the delegate through raw flatbuffers `DelegateRequest`s on the same FreenetWsApi socket
  (JS stdlib has no delegate helpers; `sendRequest` is private). Fresh identities PUT directly instead
  of waiting on a network GET for a contract that cannot exist yet. Fallback/backup restore still
  works; restore replaces the contract state and updates the delegate secret.
- Verified: Rust tests via pueue rust group, real-node PUT/GET/UPDATE/replay merge, Node delegate
  register/get/set test, and Playwright on the deployed sandbox: fresh save -> reload auto-restores
  saved items via delegate; clear -> reload stays empty; restore backup -> reload persists again.
  Node should include `@noble/curves` (added for Ed25519).

## Routes (Keios, 2026-12-27)

- Internal `<Link>` hrefs must be full hash URLs at the current contract path
  (`/v1/contract/web/<id>/#/saved`) rather than bare `/saved` (which resolves to
  `http://host/saved` outside the app). `createAppHashHistory` + `fixRenderedHrefs`
  (`src/lib/app-history.ts`, used in `router.tsx` / `__root.tsx`) add the clean contract
  base (gateway `?__sandbox=1` stripped) and rewrite prerendered SSR link hrefs after
  hydration (TanStack Link leaves stale SSR attrs). Entry detail `Copy link` also strips
  gateway params.
- Every page has its own route and all filter state lives in the URL (hash history): `/`, `/search`,
  `/kind/$kind`, `/app/$app`, `/tag/$tag`, `/featured` (all render `ExplorePage`), plus `/collections`,
  `/saved`, `/about`, `/entry/$id`. Query params: `q kind app tags featured live adult sort view show`.
- `exploreLocation` (`src/lib/route-search.ts`) is the single mapping from filters to the canonical
  route: one facet -> its path, none -> `/` (`/search` if `q`), several -> `/search?...`. Each Explore
  route calls `enforceCanonical` in `beforeLoad`, so legacy `/?kind=x` links redirect. Navigate with
  `useExploreNav`, never `navigate({ to: '/', search })`; link to facets with `/kind/$kind` etc.
- Explore hero ("Discover. Today.", intro copy, inline stats, quick filters) renders only on the
  home Explore route (no query/filters, `showHero` in `ExplorePage.tsx`). Other Explore routes
  (search, kind, tag, app, collection, featured, live) show one compact header instead: the
  results heading is contextual (`pageTitle`: Search “…”, app name, collection title, kind label,
  #tags, Featured, Verified live), with sort/view controls and active filter chips.
- Safe search and Open counts remain per-device preferences (localStorage), not URL state.
- Browser tab URL sync: `RootComponent` (`src/routes/__root.tsx`) calls `setHash(window.location.hash)` from `freenet-shell-bridge` (npm, adds `__freenet_shell__` + `type: 'hash'`; shell uses `replaceState` on the top-level tab) on every `onResolved` route change when framed. It also listens via `onShellMessage` for the shell's `hash` messages (same-tab top URL hash edits, back/forward to hash-only entries) and `router.navigate({ href, replace: true })` to the new hash; without that, pasting `#/about` into an already-open tab did nothing because the shell does not reload the iframe. `navigateSameTab` in `src/lib/clicks.ts` uses the same package's `navigate()`.
- `src/routeTree.gen.ts` is tracked and regenerated by `npm run build`; commit it with route changes.
- Sidebar nav active state: `/collection/$slug` belongs to Collections (not Explore), so `navItems` in `Sidebar.tsx` carries explicit `active` flags instead of `pathname.startsWith(item.to)` (which missed `/collection/...`).
- The SPA shell is prerendered at `/`, so any route-dependent markup in `RootComponent` (sidebar
  active states, `<Link>` active attrs/hrefs) hydrates stale on hash deep links (`#/saved`,
  `#/kind/room`) with React not patching mismatched attributes. `RootComponent` renders after mount
  (`mounted` state) so the shell is hydrated empty and every deep link gets the right active menu.
- In the gateway iframe `location.search` is `?__sandbox=1`; TanStack's hash history appends it to
  every parsed hash route, which corrupted queries (`#/search?q=music` read `q=music?__sandbox=1`).
  `consumeIncomingSearch` now strips gateway params from `location.search` at boot even when no
  incoming filters are present.

## Collections and iframe query params (Keios, 2026-12-27)

- Curated collections live in `src/lib/collections.ts` (`COLLECTIONS`); each has either a `tag`
  (Games, `slug: game` -> `/tag/game`) or an explicit list of Freenet `contracts` (Apps by Keios,
  `slug: keios-apps` -> `/collection/keios-apps`; all apps in `~/repos/mein/my-freenet`). Tag
  collections filter by tag; contract collections match `locator.Freenet.contract_id` via
  `collectionMatches` and use the `collection` Explore search param (`validateHomeSearch`,
  `exploreLocation` / `parseExplorePath`, `/collection/$slug` route, chip in `ExplorePage`).
  FreeHistory and FreePass are listed but show only once they have an Atlas index entry.
- The Freenet gateway forwards outer `?`/`&` query params into the iframe's `location.search`.
  `consumeIncomingSearch()` in `src/router.tsx` turns them into the canonical hash route once at
  boot (`?collection=game`, `?tags=game&sort=newest`, `?tag=game`, `?q=...&kind=...`) via
  `incomingSearch` (`src/lib/collections.ts`) and `exploreHash` (`src/lib/route-search.ts`), then
  removes the query from the iframe URL so filters do not stick on later navigation. Unknown
  params are ignored; an existing non-root hash route is merged for Explore routes.

## Pinned entries (Keios, 2026-12-31)

- Better Atlas pins Better River and unpins the retired River app locally in `decodeAtlasState`
  (`src/lib/atlas.ts`, `PINNED_CONTRACT_IDS` / `UNPINNED_CONTRACT_IDS`), because the shared Atlas
  index still marks the old River contract `raAqMhMG7KUpXBU2SxgCQ3Vh4PYjttxdSWd9ftV7RLv` as
  `featured` and the Atlas curator key is not on this machine.

## Entry warnings (Keios, 2026-12-28)

- `entryWarning(entry)` in `src/lib/atlas.ts` returns a `PublisherNotice` for a specific listing;
  currently the "Freenet Browser" site contract `2pHmZJo3y4wwqa85ikAqeXQfVHLuiAnEbih1nhwY6Wz3`
  ("Unofficial Freenet project / Not published by the Freenet team."). Rendered by
  `PublisherNoticeBar` (full-width bar, `notice-*` color tokens in `styles.css`, Lucide `Info` icon)
  between cover and content on all card variants and on the `/entry/$id` detail page. Add new
  publisher notices there; keep it informational — no danger styling.

## Source link (Keios, 2026-12-28)

- About page ("Credits & links") links the Better Atlas source repository on Tangled:
  `https://tangled.org/taquangkhoi.tngl.sh/better-atlas` (git remote `tangled`).

## FreeHop promo (Keios, 2026-12-27)

- Sidebar (`src/components/Sidebar.tsx`) has a "FreeHop — Take me to a random site" button under the primary nav,
  a plain relative link (`FREEHOP_HREF`) to the FreeHop website contract
  `A3DVuAFRn9jmG9rR6JEDQjM7TwQMHt2btZXmbHXNbrp1`. If FreeHop is republished under a new key, update that constant.

## Feedback room (2026-12-31)

- Better Atlas feedback room (Better River contract `HY5wV8vCmrUbdsDSyyfoUA3P3eiGLi1Wwo2hVVETzQUF`, room `9LCoXgEBcSn1JjueUaX3J2gLKeiViCKgdW63k9MePwGH`):
  `/v1/contract/web/HY5wV8vCmrUbdsDSyyfoUA3P3eiGLi1Wwo2hVVETzQUF/#/room/9LCoXgEBcSn1JjueUaX3J2gLKeiViCKgdW63k9MePwGH`
  Pinned in `src/lib/links.ts` (with `FREEHOP_HREF`) and linked from the sidebar button and the About page "Credits & links".

## Preview recapture after gateway/node changes (2026-12-28)

- The previews worker only recaptures an entry when its fingerprint
  (`version/added_at/title/locator`) changes. If the gateway renders wrongly during a pass
  (e.g. captures unstyled HTML right before a `freenet-node` restart at 18:51:58 on 2026-12-28
  left 17 broken previews from 18:50), the broken image sticks forever. Fix: delete those
  `subject_id`s from `~/.local/state/better-atlas-previews/stage/manifest.json` and run
  `just previews-run`; it recaptures only the missing ones and republishes the previews contract.
- Click vs shell interceptor (fixed 2026-12-29): the gateway injects a capture-phase `click` listener into the iframe that `preventDefault`s same-origin anchors and posts `navigate` to the shell immediately, so the page was replaced before our `onClick` could send the UPDATE (real browsers lost the click; headless raced and passed). Open anchors now carry `data-freenet-no-intercept`, and after the node ACK `navigateSameTab` (`src/lib/clicks.ts`) posts the same `navigate` message to the shell. Any new link that must do async work before navigating needs the same attribute.

## Data CLI in Blood (`tools/better-atlas-data`, 2026-12-29)

- `tools/better-atlas-data` is a Blood (`0.0.25`) CLI for your own previews data and bookmarks, run via `just data ...` (which does `cd tools/better-atlas-data && blood run atlas_data.main -- ARGS`).
- Previews commands read/write `PREVIEWS_STATE_DIR` (default `~/.local/state/better-atlas-previews`): `status`, `list [--missing] [--json]`, `failures [--json]`, `retry [SUBJECT_ID...]`, `remove SUBJECT_ID...`, `prune`, `check`, `publish`. Mutations are refused while `run.lock` is held by a live capture pass; manifest writes are atomic, bump `version`/`updated_at`, delete unreferenced images, and leave publication to the next worker pass or `previews publish` (`PREVIEWS_KEY`, default `better-atlas-previews`).
- Bookmarks commands operate on the user's own signed bookmark contract and accept the Saved-page base58 recovery key or 64-hex secret via `BETTER_ATLAS_BOOKMARK_KEY` or `--key` (the 24-word phrase is not parsed yet): `bookmarks list [--json]`, `bookmarks add <ID>`, `bookmarks remove <ID>`. Contract id = base58(blake3(blake3(bookmarks-contract.wasm) || pubkey)); wasm defaults to `src/contracts/bookmarks-contract.wasm` from the repo cwd and can be overridden with `--wasm`/`BOOKMARKS_WASM`. State is fetched with `fdev execute get -o`, verified against the owner key and Ed25519 signature, re-signed as canonical compact JSON matching `src/lib/bookmarks.ts`, and pushed with `fdev execute update ... --as-state` (`FDEV` overrides the binary).
- Tests/checks: `cd tools/better-atlas-data && blood test && blood check && blood lint` (pure tests cover base58, key parsing, canonical signing fixture matching the web app, sorting and manifest helpers). Blood std crypto is pre-1.0/unaudited; the CLI only signs the local bookmark payload.
