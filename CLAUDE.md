# Talli

BC income-assistance tracker. Free. Web, iOS, macOS and watchOS. Versions live in App Store Connect (`asc versions list --app 6782366555`), not in this file.

## Rules
- No emojis anywhere.
- Live at talli.jaybulb.com. `heyitsmejosh.com` lapsed on purpose; never reference it.
- Runs on Cloudflare Workers (`wrangler.jsonc`, `worker/index.mjs`). Deploy with `npm run deploy`. **A git push deploys nothing.**
- Storage is Workers KV (`src/_blob.js`). `web/` is served by the assets binding; only `/` runs the Worker first.
- Four tabs on every platform: Home, Status, Messages, Settings (a floating glass nav bar on Mac, Cmd-1 to 4). No avatar button; the avatar lives in Settings (Joshua, 2026-10-20). Each tab owns its NavigationStack, or toolbar items vanish. Tab roots have no title; the tab bar already names them. Home is two cards: the payment with the benefits that add up to it, then rows (tick off this month's cheque, Paydays, Details). No full-width button (iPhone and Mac, 2026-12-22; web still has the old Home). Status fits one screen: the amounts, then one row per group (Money tools, Help and papers); each group opens a plain list of tools. The amount never moves: no count-up, no breathing.
- Native look: Liquid Glass on 26+ via `View+Glass.swift` (`liquidGlass`, `capsuleAction`), one radius set (cards and groups 20), 48 point capsule actions, grouped background behind cards.
- The look is the icon made wide: `tools/icon.mjs` draws the sky, range and hills for the icon, site, apps, film and store pictures. Dawn in light, night in dark. Blue is for actions; gold `#FFBC2F` means counted and is never a button.
- Design: `web/brand.html` (live at /brand) is the kit, `brand/tokens.css` the tokens, `web/landing.css` the landing styles. Padding, margin and gap come only from the space scale (4, 8, 12, 16, 24, 32, 48). Side margin 20, controls 48 tall, system font everywhere; the Home amount is SF Pro Rounded bold, 56pt at most, never screen-filling (Joshua 2026-11-20).
- `web/tokens.css` imports the canonical `jaybulb.com/tokens.css` and only aliases. Accent is Talli blue `#5B9BD5`. Talli overrides only the accent and the surfaces (cool greys, no beige, Joshua 2026-11-20); never redeclare any other canonical colour.
- The CSP lives in `web/_headers`. A new external host must be added there or the browser blocks it.
- Poll with `visibilityInterval()`, never a raw `setInterval`.

## Run
```bash
npm install
npm start      # localhost:3000
npm test       # full suite, also runs in CI
```

## Key files
- `worker/index.mjs`, `src/api.js` -- Worker entry and the API
- `src/http-scraper.js` -- BC Self-Serve login and scrape (HTTP only)
- `src/parse-messages.js` -- the message parser; `/api/mobile` serves it to every client
- `web/unified.html` -- the dashboard; `web/landing.html` -- public page
- `ios/`, `macos/`, `watchos/`, `widgets-*` -- native apps (xcodegen `project.yml`)

## Login
BCeID locks after a few wrong passwords. Never retry a failed login in a loop. Credentials for testing are in the gitignored `.env`.

## Ship
The iMac can't build for the store. Push to an `ios-shots/` or `mac-shots/` branch: GitHub takes the test pictures and makes an unsigned build. Then `scripts/sign-ios.sh` or `scripts/sign-mac.sh` signs it here (`NOTARIZE=1` for a GitHub release) and `asc builds upload` sends it to TestFlight. Don't push that branch again until the run ends. Submitting a new version waits for Joshua's yes.

- TestFlight opens on the highest version number, so expire any build numbered above the current one.
- Store pictures: `node launch/stills/make.mjs <shots> <out>`. README GIFs: the same with `only=readme`, then `launch/stills/gif.sh`. Banner and trailer: push `launch/film/` to a `film/` branch.
- On a live version only the banner video can change (`asc review items add --item-type appAssetLibraryVideos`, then `asc localizations placements swap`). New store pictures need a new version.

## The loop
`docs/LOOP-HANDOFF.md` says where things stand. Open work is in `roadmap.md`.
