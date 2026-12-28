# Talli Roadmap

Talli is free and stays free. The job is accuracy: what lands, when, and what you may still earn. History lives in git, and store state comes from `asc versions list --app 6782366555`, never from this file.

**How the numbers work.** Each number is a step with one theme. Steps are not store versions: an app gets a new version when its own code changes. A step counts as done only when it is live, has a test, and somebody used it on the real thing (QA: the page or app opened, photographed, and tried, not only the tests). Nothing goes in that shows a guess as a fact.

## Done
- [x] 4.2: a cheque calendar anyone can subscribe to, Home asks which assistance you are on, the real monthly report form, no SIN, phone or PIN kept, and signing out clears everything on every device.
- [x] Android and Linux apps, tested on GitHub on every change (`kmp/`).
- [x] A BCeID password BC has refused is never sent again by itself, so Talli can't get an account locked (2026-12-22).

## Now, before 5
- [ ] 4.1: money log, new icon and look. iPhone 4.1.0 is live on the App Store (2026-12-22, #144). Mac 4.1.0 is rejected by App Store review; Mac 4.0.0 is still the live version (#131). Not done until Mac 4.1.0 is live and the money log has been tried on a real device.
- [ ] 4.3 and 4.4 in the App Store: "What changed", the monthly report filled in from the money log, reminders for people on PWD after a month with pay, and no dollar figures built into the apps. iPhone first, then Mac once 4.1.0 is out of review. Live on the web since 2026-12-22.
- [ ] App Store text and keywords, the landing page, search and Product Hunt all say what Talli does today.
- [ ] Android signed and on the GitHub release (#129). The key is made (2026-12-22).

## 5: your password stays with you
- [ ] Sign in to My Self Serve from the phone or Mac itself, so the BCeID password never reaches Talli's server. Today the server signs in, with the password encrypted in the session cookie (`src/api.js`). Done when the server has no code that can read a password for an app that has moved over.
- [ ] French, Chinese and Punjabi complete, with a test that fails on a missing phrase (#91). The benefit words checked by a person.
- [ ] A new trailer: the report, "What changed", the Mac, the Watch and Android.
- [ ] Reminders fire on the day, Watch handoff, the locked papers, tested in the simulator as far as it goes (#94). `ios/Tests/TallyTests.swift` checks the reminder days, the locking, that signing out removes opened papers, and what the Watch does with the iPhone's sign-in and sign-out. Tick it once an `ios-shots/` run passes. Not tried on real devices.

## 7: Alberta and Ontario at home
- [ ] A real Home for AISH and ODSP. Their rules and dates are in already; their accounts can't be read yet, so it starts with a cheque amount you type in (#128). Written for iPhone and Mac; tick it once it is live and tried.

## 8 to 10: nothing missed
- [x] 8: every program in the finder has the day it was last checked, and `npm run check-figures` reads all 40 official pages for the figures Talli quotes (2026-12-22). Run it before each release.
- [x] 9: "What changed": when a rate or rule moves, Talli says what it does to your own money (2026-12-22, on the web, and in 4.3 on iPhone and Mac). Add one to `src/programs/changes.js` with its official page, and `check-figures` reads it too.
- [x] 10: the monthly report filled in from the money log, ready for you to read and send (2026-12-22, `src/programs/report.js`). On PWD there is one for any month you earn.

## 11 to 20: depth in BC
- [ ] 11 to 13: RDSP planner, housing and shelter, moving and crisis help.
- [ ] 14 to 16: denied, late or cut off: dates, forms and what to say, read by an advocate.
- [ ] 17 and 18: medical and dental coverage, and what is left of it this year.
- [ ] 19 and 20: a helper's view for family and caseworkers, and one page to print for an appointment.

Done when a BC advocate has used it on ten real cases and found nothing wrong.

## 21 to 30: taxes
- [ ] The slips you should have, what to claim (disability tax credit, medical costs), and a check that nobody loses a credit by not filing (#142). In the web, iPhone and Mac code (`src/programs/taxes.js`, `ios/Views/TaxesView.swift`), with links to filing software and the IRS rules for US citizens; Android next.
- [ ] A tax estimate, never a filing (#142). Federal and BC tax, with CPP and EI credits, is in the web, iPhone, Mac, Android and Linux code. Next: tax already taken off, so it can say refund or owing. Run `npm run check-figures` before it goes live.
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

## Ingested 2026-12-14 and 2026-12-17 (carried over 2026-12-25)
These sat on the Mac Mini and never reached GitHub. Some may be done already, check first (the font is closed as #126 and #144).
- [ ] (Note "Talli") "Font still weird. Too big too. Maybe we fixed locally, but App Store is still behind." Screenshot of the iPhone Home screen: the next payment amount is a huge condensed face that fills the width. Check whether the fix is in the repo and which build the store has. ~/Documents/Code/notes/attachments/2026-12-14/24179-1.png
- [ ] (Note "Talli") Fix huge text and font. Raised again, same as the 2026-12-14 item.
- [ ] (Note "Talli") Remove "not up to date" at the top. Make it stay synced.
- [ ] (Note "Talli") QA the Mac app.
- [ ] (Note "Talli") Create a skill for finding more benefits that can stack. Loop toward a target total (number is in the vault) and keep growing recursively. Also "Ftp". (Question: what is Ftp here?)
