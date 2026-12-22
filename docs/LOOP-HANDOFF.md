# Talli loop handoff (2026-12-22)

## What the loop is

Talli is a BC disability benefits tracker on web, iPhone and Mac at talli.jaybulb.com. The loop runs forever toward native 5.0, then 10, 50 and 100, one theme per major, per roadmap.md. The name stays Talli everywhere. Keep the UI simple: every tool is one folded line that opens on tap, and Home is one number, one line and one action. A git push deploys nothing; ship the web with `npm run deploy`.

## Where things stand

- iPhone 4.1.0 is live on the App Store since 2026-12-22. Mac 4.1.0 waits for App Store review and goes live by itself.
- 4.2.0 is on TestFlight for iPhone and Mac (2026-12-22): which assistance you are on, the real monthly report form, no SIN, phone or PIN, and signing out clears everything on every device. It waits for Joshua's yes before the App Store. `ios-shots/` and `mac-shots/` branches build the next one.
- 4.3.0 is on branch `ios-4.3`: What changed, the dental reminder, and no more built-in figures (the Mac's tax and apply pages, the iPhone's fixed GST credit and the Watch's benefit list all went stale). `ios-shots/4.3` and `mac-shots/4.3` build it.
- Don't put a dollar figure in the apps. The server has them, and `check-figures` reads their official pages.
- `npm run check-figures` reads the 40 official pages behind the benefit finder. Run it before each release, and in January and July when rates change.
- January 2027: when BC posts the 2027 earnings limit, add it to `EARNINGS_EXEMPTION` in `src/programs/profiles.js`. Until then Talli uses the 2026 one and says so. `check-figures` complains from January 1.
- Android and Linux are one Compose project in `kmp/` (see `docs/ARCHITECTURE.md`). There is no Java on the iMac: GitHub builds them and `kmp/qa/drive.py` uses the real app against a pretend server. A public Android download still needs a signing key.
- Talli never filed the monthly report on the live server, so every client now opens the real form. Don't bring automatic filing back: it would have declared $0 without asking.
- Mac store pictures: `node launch/stills/make.mjs <mac shots> <out> only=mac`.
- The App Store header video is approved and live.
- Trailer: approved by Joshua on 2026-12-22 (run 51016458812). A longer recut with the Mac and the Watch is parked on `trailer-recut`.
- Product Hunt has the new icon, pictures and text.
- 4.1's money log is live on the web and API and in every app: work earnings and expenses, the earnings limit bar, and the tax-time CSV.
- GitHub's Macs can queue for an hour. If a finished run has a usable build, send that one to TestFlight and follow up with the next.
- Apple needs the iOS 27 SDK (Xcode 27) for uploads from April 2027; it only warns today.
- The App Store header, its 3:2 search version and the trailer are drawn by `launch/film/` from the icon's own scene. Push to a `film/` branch and the `film` workflow renders all three; download the artifacts. `asc asset-library videos upload` prints `videoId`, `asc localizations placements swap` puts it on a localization, and a video can go to review on its own with `asc review items add --item-type appAssetLibraryVideos`.
- Roadmap 8.0, 9.0 and 10.0 are done in code: day-1 and day-4 report reminders, the 80 percent earnings warning, the cheque-landed alert, the printable appointment summary, and offline copies of every API read.
- The web side of that work is live. The iPhone and Mac side (sign-in province links, the reminders, the offline copies) ships in the next store builds.
- Alberta AISH earnings follow the official $350 a month from July 2, 2026. Ontario ODSP and report windows are on the server.
- An accessibility audit UI test on the signed-out screens is in progress and not committed yet.
- Open: 5.0 zh and pa review strings and the Watch real-device check; 6.0 Android (needs a signing key); 7.0 ADAP has no published rate.

## Next, in order

1. Submit 4.2.0 once Joshua says yes. Check the money log on a real device (#131).
2. Accessibility audit fixes: finish the signed-out UI test, then fix what it finds (VoiceOver labels, Dynamic Type at the largest size, contrast).
3. The 11 to 20 depth band in roadmap.md: benefits checker, RDSP planner, housing and shelter rates, appeals helper, then the accessibility audit per major.

## For Joshua

- Check the contribution figures against your real account (#57).
- Real-device checks only you can do: reminders fire on the day, Watch handoff, vault encryption.
- Any new App Store submit waits on your yes.

## Restart prompt

```
/loop Talli to v5, 10, 50, 100, forever: read ~/.claude/loops/talli.md, docs/LOOP-HANDOFF.md and roadmap.md, scan the repo for gaps, run the next item, then re-arm. Never stop.
```
