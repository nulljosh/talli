# Talli loop handoff (2026-12-22)

## What the loop is

Talli is a BC disability benefits tracker on web, iPhone and Mac at talli.jaybulb.com. The loop runs forever toward native 5.0, then 10, 50 and 100, one theme per major, per roadmap.md. The name stays Talli everywhere. Keep the UI simple: every tool is one folded line that opens on tap, and Home is one number, one line and one action. A git push deploys nothing; ship the web with `npm run deploy`.

## Where things stand

- iOS 4.0.1 and Mac 4.0.0 are live on the App Store. The 4.1.0 iPhone draft has its pictures, keywords and description; Joshua asked for it to ship on 2026-12-22: attach the next build, check it, submit.
- iPhone: TestFlight has 4.1.0 (202612220754). The next build fixes What's New, the moving amount and the big sign-in button. It comes from `ios-shots/whats-new`, run 51014667367; its `store` job found no Mac, so rerun that job. Then `scripts/sign-ios.sh`, `asc builds upload`, attach it to the draft.
- Mac: 4.1.0 (202612220856) is notarized, on GitHub releases, on TestFlight, and with App Store review since 2026-12-22 (submission ffefe094-7e7c-46a7-97a7-3bd3b6aa6bbd). It goes live by itself once approved.
- Mac store pictures: `node launch/stills/make.mjs <mac shots> <out> only=mac`.
- iPhone and Watch store pictures: 13 wait for Apple on their own (submission 770c6f93-0c8a-434f-bb52-332fb91020d9). Once approved, swap them onto the live page with `asc localizations placements swap`. TestFlight seems to copy that page.
- The App Store header video is approved and live.
- Trailer: approved by Joshua on 2026-12-22 (run 51016458812). A longer recut with the Mac and the Watch is parked on `trailer-recut`.
- Product Hunt: new pictures are in `launch/ph`, not on the page yet.
- 4.1's money log is live on the web and API and in every app: work earnings and expenses, the earnings limit bar, and the tax-time CSV.
- GitHub's Macs can queue for an hour. If a finished run has a usable build, send that one to TestFlight and follow up with the next.
- Apple needs the iOS 27 SDK (Xcode 27) for uploads from April 2027; it only warns today.
- The App Store header, its 3:2 search version and the trailer are drawn by `launch/film/` from the icon's own scene. Push to a `film/` branch and the `film` workflow renders all three; download the artifacts. `asc asset-library videos upload` prints `videoId`, `asc localizations placements swap` puts it on a localization, and a video can go to review on its own with `asc review items add --item-type appAssetLibraryVideos`.
- Roadmap 8.0, 9.0 and 10.0 are done in code: day-1 and day-4 report reminders, the 80 percent earnings warning, the cheque-landed alert, the printable appointment summary, and offline copies of every API read.
- The web side of that work is live. The iPhone and Mac side (sign-in province links, the reminders, the offline copies) ships in the next store builds.
- Alberta AISH earnings follow the official $350 a month from July 2, 2026. Ontario ODSP and report windows are on the server.
- An accessibility audit UI test on the signed-out screens is in progress and not committed yet.
- Open: 5.0 zh and pa review strings and the Watch real-device check; 6.0 Android (blocked on disk and a signing key); 7.0 ADAP has no published rate.

## Next, in order

1. Finish 4.1.0 as listed above (iPhone, Mac, pictures, trailer), then ask Joshua before submitting it. Check the money log on a real device (#131).
2. Accessibility audit fixes: finish the signed-out UI test, then fix what it finds (VoiceOver labels, Dynamic Type at the largest size, contrast).
3. The 11 to 20 depth band in roadmap.md: benefits checker, RDSP planner, housing and shelter rates, appeals helper, then the accessibility audit per major.

When Mac 4.0.0 is approved, flip the GitHub 4.0.0 release to Latest (#62).

## For Joshua

- Check the contribution figures against your real account (#57).
- Real-device checks only you can do: reminders fire on the day, Watch handoff, vault encryption.
- Any new App Store submit waits on your yes.

## Restart prompt

```
/loop Talli to v5, 10, 50, 100, forever: read ~/.claude/loops/talli.md, docs/LOOP-HANDOFF.md and roadmap.md, scan the repo for gaps, run the next item, then re-arm. Never stop.
```
