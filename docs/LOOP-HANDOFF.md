# Talli loop handoff (2026-11-15, 18:42)

## What the loop is

Talli is a BC disability benefits tracker on web, iPhone and Mac at talli.jaybulb.com. The loop runs forever toward native 5.0, then 10, 50 and 100, one theme per major, per roadmap.md. The name stays Talli everywhere. Keep the UI simple: every tool is one folded line that opens on tap, and Home is one number, one line and one action. A git push deploys nothing; ship the web with `npm run deploy`.

## Where things stand

- 4.1 money log is built and live on the web and API. Work earnings and expenses log through /api/money-log on iPhone, Mac and web, with every save checked and cleaned. Home has the earnings limit bar, and expenses ride the tax-time CSV export. iPhone and Mac are not on TestFlight yet.
- iOS 4.0.1 (header and search videos, six iPhone shots) and Mac 4.0.0 (build 202610201455, with the federal finder link) are both Waiting for Review. iOS 4.0.0 is live. Apple allows 5 open review submissions per app; empty drafts count, so reuse one with `asc review items-add` and `submissions-submit`.
- The App Store header, its 3:2 search version and the trailer are drawn by `launch/film/` from the icon's own scene. Push to a `film/` branch and the `film` workflow renders all three; download the artifacts. `asc asset-library videos upload` prints `videoId`, `asc localizations placements swap` puts it on a localization, and a video can go to review on its own with `asc review items add --item-type appAssetLibraryVideos`.
- Roadmap 8.0, 9.0 and 10.0 are done in code: day-1 and day-4 report reminders, the 80 percent earnings warning, the cheque-landed alert, the printable appointment summary, and offline copies of every API read.
- The web side of that work is live. The iPhone and Mac side (sign-in province links, the reminders, the offline copies) ships in the next store builds.
- Alberta AISH earnings follow the official $350 a month from July 2, 2026. Ontario ODSP and report windows are on the server.
- An accessibility audit UI test on the signed-out screens is in progress and not committed yet.
- Open: 5.0 zh and pa review strings and the Watch real-device check; 6.0 Android (blocked on disk and a signing key); 7.0 ADAP has no published rate.

## Next, in order

1. Ship 4.1.0 to TestFlight (iPhone and Mac) and check the money log on a real device (#131).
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
