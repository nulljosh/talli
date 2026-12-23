# Talli Roadmap

Talli is free and stays free. The job is accuracy: what lands, when, and what you may still earn. History lives in git, and store state comes from `asc versions list --app 6782366555`, never from this file.

**How the numbers work.** Each number is a step with one theme. Steps are not store versions: an app gets a new version when its own code changes. A step counts as done only when it is live, has a test, and somebody used it on the real thing (QA: the page or app opened, photographed, and tried, not only the tests). Nothing goes in that shows a guess as a fact.

## 4.1
- [x] iPhone 4.1.0 on the App Store (2026-12-22, #144). [ ] Mac 4.1.0, with App Store review (#131).
- [ ] Joshua: check the account contribution figures against the real account (#57).

## 4.2 Cheque days, everywhere
- [x] A calendar anyone can subscribe to, no account: `/api/open/pay-dates.ics`, with a button on the pay dates page (2026-12-22).
- [x] The same button in Paydays on iPhone and Mac (4.2).
- [x] No "Not up to date" bar. The apps sync by themselves when opened, and speak up only after a week without a good read (4.2).
- [x] Home asks which assistance you are on, on the web (2026-12-22). [x] The same on iPhone, Mac, Android and Linux (4.2).
- [x] The monthly report opens the real form in My Self Serve, on the web (2026-12-22). Filing it for you never worked on the live server and would have declared $0. [x] The same in the apps, with the SIN, phone and PIN boxes gone (4.2).
- [x] Mac: how many messages are new, the same on every device (4.2). [x] Mac: your picture, and signing out clears everything about you on every device (4.2, #136).

## 5: your password stays with you
- [ ] Sign in to My Self Serve from the phone or Mac itself, so the BCeID password never reaches Talli's server. Today the server signs in, with the password encrypted in the session cookie (`src/api.js`). Done when the server has no code that can read a password for an app that has moved over.
- [ ] French, Chinese and Punjabi complete, the benefit words checked by a person (#91).
- [ ] On real devices: reminders fire on the day, Watch handoff, the locked papers (#94).

## 6: Android
- [ ] `kmp/` as a signed app on the GitHub release: the same four tabs, the same API (#129).

## 7: Alberta and Ontario at home
- [ ] A real Home for AISH and ODSP. Their rules and dates are in already; their accounts can't be read yet, so it starts with a cheque amount you type in (#128). Written for iPhone and Mac; tick it once it is live and tried.

## 8 to 10: nothing missed
- [x] 8: every program in the finder has the day it was last checked, and `npm run check-figures` reads all 40 official pages for the figures Talli quotes (2026-12-22). Run it before each release.
- [x] 9: "What changed": when a rate or rule moves, Talli says what it does to your own money (2026-12-22, on the web, and in 4.3 on iPhone and Mac). Add one to `src/programs/changes.js` with its official page, and `check-figures` reads it too.
- [ ] 10: the monthly report filled in from the money log, ready for you to read and send. On the web 2026-12-22 (`src/programs/report.js`); iPhone, Mac and Android next. People on PWD report too, for any month they earn.

## 11 to 20: depth in BC
- [ ] 11 to 13: RDSP planner, housing and shelter, moving and crisis help.
- [ ] 14 to 16: denied, late or cut off: dates, forms and what to say, read by an advocate.
- [ ] 17 and 18: medical and dental coverage, and what is left of it this year.
- [ ] 19 and 20: a helper's view for family and caseworkers, and one page to print for an appointment.

Done when a BC advocate has used it on ten real cases and found nothing wrong.

## 21 to 30: taxes
- [ ] The slips you should have, what to claim (disability tax credit, medical costs), and a check that nobody loses a credit by not filing (#142). In the web, iPhone and Mac code (`src/programs/taxes.js`, `ios/Views/TaxesView.swift`), with links to filing software and the IRS rules for US citizens; Android next.
- [ ] Hand the numbers to free filing software. Talli does not file for you: that needs CRA certification.

## 31 to 50: all of Canada
- [ ] Every province and territory, one data file each, every figure linked to its source and tested.
- [ ] Income that isn't provincial: CPP disability, EI sickness, OAS and GIS, the child benefit.
- [ ] Legal and advocate directory by city. A plain-language mode for every screen.

## 51 to 100: the standard
- [ ] 51 to 70: rules kept by the people who know them. An advocate suggests a change, a test proves it, and it is live the same day.
- [ ] 71 to 90: other people's tools run on Talli's open data: libraries, clinics, food banks.
- [ ] 91 to 99: twelve months with no wrong pay date and no wrong amount.
- [ ] **100: anyone in Canada on assistance can open Talli, in their language, and see what they are owed, when it comes and what they are missing.**

## 101 to 1000: the long road
One band at a time, and none starts before the one above is true.
- [ ] 101 to 200: everyone living on a small income in Canada: seniors, students, newcomers, low-wage workers.
- [ ] 201 to 400: the United States, one state at a time: SSI, SSDI, SNAP, Medicaid, and state tax credits.
- [ ] 401 to 600: other countries with open rules, starting with the UK, Australia and New Zealand, each run by people who live there.
- [ ] 601 to 800: from telling to doing. Fill in the form, send it with your yes, and follow it until there is an answer.
- [ ] 801 to 999: built to last without its maker: a foundation or co-op, public finances, and rule tables any government can publish straight into.
- [ ] **1000: nobody misses money they are owed because they did not know.**

## Joshua decides
- Rename to "Tali" (#143). The standing answer is no: the name stays Talli.

## Not Talli
- Animated store headers for the other apps (#130). Waiting on Apple for Doorstock, Hamurapi and Toroid. Horula, Atlin, Plain, Scrounger, Airwell and Blackcomb get theirs with their next version. Rerun `_attic/store-headers/place.py --go`.
