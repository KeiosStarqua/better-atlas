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
