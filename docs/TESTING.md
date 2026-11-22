# Freerange test coverage

Four layers, from fastest to slowest. Pure logic is tested in unit tests; every
SQL rule (row-level security, RPC guards) in server tests against the local
Supabase stack; real user journeys in browser e2e tests at desktop (1280×900)
and phone (390×844) sizes. Tests compute dates from today and create their own
users and families, so they can run in any order, on any day.

## How to run

| Suite | Command | Needs |
| --- | --- | --- |
| Unit (vitest) | `npm test` | nothing |
| Unit + coverage | `npm run test:coverage` (text summary in the terminal, HTML in `coverage/`) | nothing |
| Typecheck / lint | `npm run typecheck` · `npm run lint` | nothing |
| Server (RLS, RPCs) | `npm run test:cloud` | `npm run db:start` (local Supabase on 5542x) and `.env.local` |
| Browser e2e, local-only | `npm run test:e2e` | `npm run web:local` on :8082, Chrome (or `CHROME_PATH`) |
| Browser e2e, cloud | `npm run test:e2e:cloud` | the local Supabase stack, `npm run web` on :8081 |

| Roadmap fixes (browser) | `node e2e/roadmap-fixes.mjs` and `W=390 H=844 node e2e/roadmap-fixes.mjs` (part of `npm run test:e2e`) | a local-only web server (`EXPO_PUBLIC_FREERANGE_LOCAL_ONLY=1`) |
| Explicit grants | `npm run test:cloud` (`supabase/tests/grants.test.ts`) | the local stack; builds and drops a scratch database `grants_check_*` |

Any e2e file runs on its own against another server with `BASE_URL=http://localhost:<port> node e2e/<file>.mjs`;
add `W=390 H=844` for the phone size. Screenshots land in `e2e/screenshots/`.

## Explicit grants (auto-expose off)

`supabase/tests/grants.test.ts` builds a scratch database in the local stack from Supabase's own
schemas (auth, storage, extensions) plus every migration, with no default privileges for new
objects and no EXECUTE for PUBLIC (stricter than production with "Automatically expose new
tables and functions" off). It checks: RLS on every public table; every anon/authenticated
privilege is backed by a policy (least privilege) and every policy has its privilege; every
table and RPC the app (`src/`) and edge functions call is reachable by the right role, and the
payment functions only by the service role; and real requests as anon and as a signed-in parent.
A new table without grants fails it. Server tests that read a table a role has no grant for
accept "permission denied" as "can't see it" (`seen()`).

## Compass & kid mode

Onboarding, the Flight Deck (Today), the weekly rhythm, curriculum pacing and plan
updates, kid mode, compliance and records, settings, backups, accounts and sync,
and the parent's notifications from this device.

Files: unit `src/lib/__tests__/compass-schedule.test.ts`, `compass-records.test.ts`,
`compass-onboarding.test.ts`, `src/store/__tests__/useStore.test.ts` (store actions,
AsyncStorage mocked), plus the older `engines`, `curriculum`, `planUpdate`, `standards`,
`sync`, `notifications`, `worksheet` tests; server `supabase/tests/compass.test.ts`
(plus `cloud.test.ts`); e2e `e2e/compass-kid.mjs`, `e2e/compass-records.mjs` (local-only,
shared seed in `e2e/compass-helpers.mjs`), `e2e/compass-cloud.mjs` (accounts), plus
`scenarios.mjs`, `onboarding.mjs`, `cloud.mjs`.

| Feature | Covered by | Known gaps |
| --- | --- | --- |
| Dates (DST, leap days, school year, day stepping) | compass-schedule: *dates* | Time zones other than the machine's |
| Onboarding: family, kids, quiz, results | scenarios.mjs *Onboarding*, onboarding.mjs; compass-onboarding: *style quiz*, *recommended rhythm* (no parent or child double-booking for 1–4 kids × every style); useStore: *completeOnboarding* | ZIP → state picker UI edge cases beyond the lookup table |
| Rhythm → daily tasks, block edits | compass-schedule: *rhythm → tasks*; useStore: *ensureTasks*, *editing a block re-plans…*, *removing a block…*; scenarios *Rhythm builder* | |
| Parent conflicts + auto-stagger | compass-schedule: *parent conflicts*, *auto-stagger* (done work, groups, end of day, solo push, 3 kids); useStore *staggerDay*; compass-kid *Flight Deck: conflict*; scenarios | Stagger across a lunch break (no notion of breaks) |
| Gentle bump + targets | compass-schedule: *gentle bump*, *bump targets*; useStore *bumpDay*; compass-kid *Gentle bump*, *Bump with no school days (regression)*; compass-cloud *Concurrent offline edits* | |
| Help queue (+ while-you-wait) | useStore *help queue*; compass-schedule *timeline + help queue filler*; compass-kid *Help queue*, *Grown-up exit*; compass-cloud *Kid mode is per device…* | |
| Curriculum pacing | compass-schedule *pacing* (not started/ahead/on track/behind/done, breaks, no school days; **past the end date** keeps the usual pace and projects a new end, last day vs day after, breaks, slow plans, no school days); engines; roadmap-fixes.mjs *Curriculum past its end date* ("Behind schedule — extend the end date?", Extend moves it) | — |
| Lesson-by-lesson plans, versions, plan updates | compass-onboarding *lesson-by-lesson plans*; planUpdate, curriculum tests; useStore *updatePlan…* | Plan-update UI (covered by studio/insights e2e, not here) |
| Kid mode: picker, kid + parent PINs | compass-kid *Kid picker + PINs*, *Grown-up exit*; scenarios *Kid mode* | — |
| Wrong-PIN throttling (kid + parent) | `pinLock.test.ts` (5 free tries, doubling breaks up to 15 min, taps during a break ignored, clock-jump cap, countdown words, per-person store, unlock); roadmap-fixes.mjs *Kid PIN*, *Parent PIN*, *Settings: a grown-up unlocks a kid* (countdown, keys disabled, survives a reload) | Native (AsyncStorage) persistence is web-tested only |
| Kid mode lock (no parent screens by URL/deep link, no other kid's day/mission) | compass-kid *Kid lock* (regression), compass-records *Kids are never in the records* | Native deep links (web only here) |
| Missions: steps, timer, tricky, sparks, reflections | useStore *kid missions…*; compass-kid *Mission: steps, tricky…* (blank reflection = +10, regression); compass-cloud (tricky syncs) | Pomodoro end-of-timer speech |
| Days: past, upcoming, start early | useStore *working ahead*; compass-kid *Days: looking back*, *Days: start early* | |
| Worksheets + answer key hiding | compass-records *answer keys stay with the grown-ups* (per-version answers); worksheet tests; compass-kid *lesson card hides the answer key*, *Answer key for grown-ups* | |
| Compliance radar (notice, days, hours, testing, subjects, portfolio) | compass-records *compliance radar* (CO, TX, PA, AK; logic now in `src/lib/compliance.ts`); e2e compass-records | Only the hand-compiled state table is tested, not its legal accuracy |
| State law directory, ZIP lookup, standards coverage | compass-records *state law directory*, *standards coverage*; standards tests | |
| Hours & attendance | compass-records *hours & attendance*; useStore *records*; compass-records e2e *Hours* | |
| NOI, evaluator packet, expense report (escaping, totals) | compass-records *Notice of Intent*, *evaluator packet & expense report*; compass-records e2e *NOI: sign, mail, unsign*; scenarios *Records* | PDF rendering on native |
| Expenses, ESA award, portfolio | useStore *records*; scenarios *Records: expenses/portfolio* | Receipt upload to storage from the app (server side covered in compass.test.ts) |
| Settings (children, school days, PIN) | useStore *settings: children* (remove child clears help/moods/curriculum seats, regression); compass-kid *Removing a child…*; scenarios *Settings* | |
| Backups (export/import/reset) | useStore *backups* (rejects malformed files, regression); compass-kid *Backups* | Very old backup versions |
| Account + family (create, invite, join, leave) | compass.test.ts *creating a family*, *invites*, *leaving*; compass-cloud *First device*, *Second parent joins*, *Erase…sign back in* | Invite expiry after 7 days (can't age rows from the client) |
| Workspace sync RLS + versioning | compass.test.ts *workspace sync* (stale pushes, non-object workspaces rejected — regression, no direct writes, outsiders/anon), *the family row* (owner/creation date locked — regression) | Realtime channel authorization; 8 MB size limit |
| Merge (multi-device, offline) | compass-onboarding *multi-device merge* (finished work keeps its day when another device bumped it — regression); sync tests; compass-cloud *Concurrent offline edits merge*, *Removing a child reaches every device*; cloud.mjs | Three or more devices editing the same record at once |
| "Which family?" on a device that has one | compass-cloud *A device that already has its own family…* | "Upload this device's family" branch |
| Family media storage | compass.test.ts *family media* | |
| Notifications from this device (help, trips, plan updates) | compass-onboarding *notifications from this device*; notifications tests; scenarios *Notifications* | |

Bugs these tests found (all fixed, each with a regression test):

1. Kid mode could reach Settings, Account, onboarding, Studio, the marketplace and other parent screens by URL, and open another kid's day or mission without their PIN (`src/app/_layout.tsx` now guards those routes with `Stack.Protected`; the kid screens check whose session it is).
2. Removing a child left their open help request in the parent's queue forever (a nameless "needs help"), plus their check-ins and curriculum seats (`removeChild`).
3. Importing a malformed backup (`{"tasks":"x"}`, or not JSON) replaced everything and broke every screen, or showed a raw JSON error (`importData` now validates).
4. With no school days set, "Bump remaining → Only tasks from now on" crashed the Flight Deck.
5. A blank reflection showed "+15 Sparks" but awarded 10.
6. Work a kid finished offline while a parent bumped it on another device was filed under the bump's day (hours on a future date) after the merge (`mergeWorkspace`).
7. Server: family members could rewrite `families.created_by` / `created_at`, and `push_workspace`/`create_family` accepted non-object workspaces (migration `20261115000010_compass_fixes.sql`).

## Marketplace & payments

**Run:**

```bash
npx vitest run                                    # unit: marketplace.test.ts, pricing.test.ts, market.test.ts, payments.test.ts, library*.test.ts
node --env-file=.env.local ./node_modules/.bin/vitest run --config vitest.cloud.config.mts supabase/tests/market.test.ts   # server (local Supabase)
EXPO_PUBLIC_FREERANGE_LOCAL_ONLY=1 npx expo start --web --port 8093
BASE_URL=http://localhost:8093 node e2e/market-local.mjs && BASE_URL=http://localhost:8093 W=390 H=844 node e2e/market-local.mjs
npx expo start --web --port 8094
BASE_URL=http://localhost:8094 node e2e/market-cloud.mjs && BASE_URL=http://localhost:8094 W=390 H=844 node e2e/market-cloud.mjs
```

Server tests make their own users, families, creators, listings, and coupons per run. They use `docker exec … psql` (as in `moderation.test.ts`) for the service-role-only functions the payment webhook calls (`checkout_record`, `settle_order`) and to set up timing for the overlapping-checkout test. `market-cloud.mjs` rewrites checkout's return address to `http://localhost:8081` (the allowed dev origin), because the app runs on another port.

| Feature | Covered by | Known gaps |
| --- | --- | --- |
| Catalog loading, local | `market-local.mjs` *Browse* (Library catalog banner, all 48 curricula); `library.test.ts`, `libraryIntegrity.test.ts` (catalog matches lesson files) | Loading failure banner when the live catalog can't be reached isn't tested |
| Catalog loading, cloud | `market.test.ts` *catalog* (anon sees every Library listing with title, seller, lessons, version, license, grades; release lesson counts match); `market-cloud.mjs` *Live catalog* (no local banner, new creator listing and sale price appear) | 1000-listing page limit in `refreshMarketplace()` |
| Search, subject chips, filters, sort | `marketplace.test.ts` *search and filters*, *sorting* (multi-word, case, sale-aware price bands, used/new by seller kind, empty filters, ties, input not mutated); `market.test.ts` (unit, existing); `market-local.mjs` *Browse*, *Filters and sorting* (empty state + clear, filter count chip, ESA, rating, price) | Grade filter for a family with no kids |
| Matching ("Best match") | `marketplace.test.ts` *matching a family* (style share, kids at level, family-style bonus only for 2+ fitting kids, unknown grade labels); `market-local.mjs` ranking text | — |
| Free & open curricula: build & seed integrity | `libraryIntegrity.test.ts` (every DB column limit, subjects/styles known, unique keys/titles, loaders = content files, seed has every listing + release as upserts, seeded release JSON equals the app's lessons); `library.test.ts` (existing); `market.test.ts` *catalog* (live DB matches catalog.json, nobody but the seed can add or edit `open` listings) | The seed isn't re-applied by the tests: after `npm run library:gen`, load `supabase/seed.sql` or the catalog test fails (on purpose) |
| Free & open: attribution, licenses | `libraryIntegrity.test.ts` (license evidence recorded, only PD/CC0/CC BY/CC BY-SA, CC version present, credit names author, source title, URL, and Freerange; plan carries the same credit); `market-local.mjs` *Listing page* (license card, credit line, source link, "not affiliated") | — |
| Free & open: links well-formed | `libraryIntegrity.test.ts` *Library links* (https, real host, no whitespace or credentials, labelled, no duplicates per lesson) | Links aren't fetched (no network in tests), so dead links aren't caught |
| Listing page | `market-local.mjs` *Listing page* (outline expand/collapse, facts, no storefront for open curricula, report needs an account, unknown id); `market-cloud.mjs` (storefront link, sale note, bundle card) | — |
| Claim free | `market.test.ts` *claiming free curricula* (needs account + family, unknown id, idempotent, paid refused, purchases server-written and private); `market-local.mjs` *Claim* (no coupon/payment UI, recorded free, no expense) | — |
| Demo checkout (local) | `pricing.test.ts`, `marketplace.test.ts` *pricing edge cases* (the same `quote()` the demo checkout uses) | No UI path to a paid listing without an account (the Library is free and your own listings can't be bought), so the demo paid checkout itself isn't exercised end to end |
| create-checkout pricing | `market.test.ts` *checkout* (401/400s, bad funding, non-string ids/coupons, look-alike return URL, unknown listing, client-sent price ignored, already-owned not charged twice, paid plans locked); `market-cloud.mjs` (server price + coupon in UI); `payments.test.ts` *checkout return addresses* | Real Stripe session creation (needs `STRIPE_SECRET_KEY`) |
| Sales | `market.test.ts` *family sellers* (family seller's sale, 90% cap even via direct update, ending a sale); `coop_gifts.test.ts` (existing: seller-only, limits, survives republish); `marketplace.test.ts` (exact end time, rounding) | A family seller can set `sale_ends_at` more than a year out by writing the row directly (only their own listing) |
| Bundles | `market.test.ts` *bundles* (own active listings only, no duplicates/removed/others', price rule on edit, charges only what's missing, listing-bound coupon refused, unpublished items dropped, deleted bundle unbuyable); `marketplace.test.ts` (suspended items, totals split to the cent); `market-cloud.mjs` *Bundle skips what you have* | Setting a bundle to `removed` by update fails once one of its curricula is unpublished (the app deletes bundles instead) |
| Coupons incl. abuse | `market.test.ts` *coupons* (negative/0/>100%/bad code/too long/bad kind/0 uses/someone else's listing/duplicate; use count and owner can't be changed; wrong curriculum, wrong shop, inactive, unknown, expired; fixed > price → free, never negative; used up; **simultaneous checkouts** and **overlapping DB transactions** can't exceed max uses); `marketplace.test.ts` (client mirror of every rule); `market-cloud.mjs` (unknown, expired, applied, used up — messages shown); `market.test.ts` *a coupon on an order that’s already free* (free listing, bundle whose rest is owned, overlapping free checkouts: no use taken; still usable for a paid order); `marketplace.test.ts` (client mirror) | The "nothing to pay, so your coupon isn’t used" note is only seen on a bundle (free listings have no coupon box) and isn’t browser-tested |
| stripe-webhook settlement | `payments.test.ts` (signature: valid, rolled secrets, changed payload, wrong secret, malformed, replay window; event → settlement mapping); `market.test.ts` *payment settlement* (service-role only; pending stays locked; paid unlocks once; late "expired" can't undo; expiry cancels and returns the coupon use once; whole bundle order settles; session that never started; pending gift claimable only after payment; live endpoint ignores unsigned/forged events) | Signed events can't reach the running function locally (no `STRIPE_WEBHOOK_SECRET` in the dev stack), so the webhook handler (`handleStripeWebhook` in `stripe.ts`, the same code `index.ts` serves) is run directly with events signed by a test secret: `payments.test.ts` *the webhook handler* (routing, bad/missing signatures, 500 on a DB error) and `market.test.ts` *delayed payments through the webhook* (bank debit fails: cancelled, coupon back, buyer told once; clears: unlocked, buyer told; failed gift: cancelled, giver told; forged events settle nothing; service-role only) |
| Gifts (codes, family-targeted, revoke) | `market.test.ts` *gifts* (account + family, own email/family, unconnected family, recipient choice, note length, paid via send_gift refused, family-only claim, idempotent re-claim, already-owned stays ready, email gift claimable by code holder, giver-only take back, paid gifts not revocable, checkout gifts never ESA and no copy for the giver); `coop_gifts.test.ts` (existing); `marketplace.test.ts` *gift codes*; `market-local.mjs` *Gifts* (take back, dead code, bad link); `market-cloud.mjs` *Paid gift* (expense for giver only, waiting for recipient, claimed status) | Gift emails aren't sent yet (by design) |
| Creator storefronts, follows | `market.test.ts` *storefronts* (public profiles, private follows, no self/anon/spoofed follows, follower count); `creators.test.ts` (existing); `market-cloud.mjs` *storefront* (follow, "Creators you follow") | — |
| Badges, ESA (DB-enforced) | `creators.test.ts` (existing: can't self-grant on profile or listings, moderator approve/revoke, name change drops badge); `market.test.ts` (family can't list as `open`/`creator`) | — |
| Reviews: verified purchase | `market.test.ts` *reviews* (anon/outsider/other-family refused, field limits, one per family, verified derived, **turns verified by itself when the purchase lands**, pending/cancelled/other family's purchases don't count); `marketplace.test.ts` *verifyMyReview*; roadmap-fixes.mjs *A review written before getting the curriculum*; `market-local.mjs` *Review it*; `market-cloud.mjs` *Verified review* | — |
| Reviews: progress | `market.test.ts` (typed-in progress ignored, derived from the workspace's furthest kid, hidden when opted out); `marketplace.test.ts` (messy plan data); `market.test.ts` unit (existing) | — |
| Reviews: hide, rating, sorting | `moderation.test.ts` (existing auto-hide/restore); `market.test.ts` (rating follows edits/deletes, review can't be moved); `marketplace.test.ts` *reviews* (sort ties, verified tie-break); `market-local.mjs` (star filter chips, every sort, edit, delete) | — |
| Helpful votes | `market.test.ts` (one per person, server-counted, private, unvote, no anon, no voting as someone else, **no voting for your own review**); `market-cloud.mjs` (vote count in UI) | — |
| Selling used items | `market.test.ts` *family sellers* (every column check, own family only, edits keep the family, others can't edit, own listing unbuyable, removed listing hidden but purchase kept); `marketplace.test.ts` *selling* (`listingIssues` limits); `market-local.mjs` *Sell* (limits shown, initial-only name, edit, used filter, can't buy/review/gift own, remove) | Cloud sell form error display (covered by code review only) |
| Moderation of listings/reviews | `market.test.ts` *moderation* (Library listings reportable, long details trimmed, 3 reports suspend a listing: hidden, unclaimable, unquotable, ungiftable, plan locked, dropped from bundles, not bundle-able; takedown survives republish and unpublish+republish); `moderation.test.ts` (existing: queue, copyright, review auto-hide, seller can't undo); `market-cloud.mjs` (report a review) | — |
| Purchases → expenses | `market-cloud.mjs` (paid purchase = one expense with funding tag and amount after coupon; no duplicate after refresh; gift expense for giver only, none for recipient; bundle item expense); `market-local.mjs` (free claim adds none); useStore *a purchase recorded twice…*, *two devices that each recorded the same purchase…* (expense keyed on the purchase id; the merge keeps one) | Two real devices racing isn't run in a browser (the merge is unit-tested) |

**Bugs found and fixed with these tests:**

- A coupon's last use could be taken by two checkouts at once (`checkout_record` checked `max_uses` and counted the use in separate steps). Fixed in `20261115000011_market_fixes.sql`; proven by `market.test.ts` *can't be used twice by two checkouts that overlap in the database* and *…buying at the same moment*.
- Reviewers could vote their own review helpful, and votes were accepted for reviews moderators had hidden. Fixed in the same migration (`can_vote_review()`).
- Checkout never showed why a coupon was refused: the error was cleared as soon as the price without the coupon loaded (`CheckoutSheet`). Proven by `market-cloud.mjs` *unknown / expired / used-up coupon refused*.
- The sell form let families publish listings the live marketplace rejects (over 2,000 lessons, 480 minutes, $10,000, long titles or descriptions), and a refused save left the form spinning with no message. Now `listingIssues()` checks the limits and the form shows the server's error. Proven by `marketplace.test.ts` *selling a used curriculum* and `market-local.mjs` *Sell*.

## Studio & Community

How to run: `npx vitest run` (unit), `node --env-file=.env.local ./node_modules/.bin/vitest run --config vitest.cloud.config.mts` (server, local Supabase),
`BASE_URL=http://localhost:8095 node e2e/studio_community-local.mjs` against `EXPO_PUBLIC_FREERANGE_LOCAL_ONLY=1 npx expo start --web --port 8095`, and
`BASE_URL=http://localhost:8096 node e2e/studio_community-cloud.mjs` against `npx expo start --web --port 8096`. Run each e2e file again with `W=390 H=844` for phone size.
The cloud e2e answers `fetch-page` from the unit-test fixtures (request interception), so every web-import parser runs in the real screens without the internet.

Unit = `src/lib/__tests__`, server = `supabase/tests`, e2e = `e2e`.

| Feature | Covered by | Known gaps |
| --- | --- | --- |
| Setup / creator profile | unit: —; server `studioCommunity` › creator profiles (public, one per account, 2–60 chars, http(s) website, no writing someone else's); e2e `studio_community-local` › Creator profile (1-letter name, bad website), `studio.mjs` › Creator onboarding, `studio_community-cloud` › Creator account | Profile name change dropping the verified badge is only covered in `creators.test.ts` |
| New from scratch | e2e `studio.mjs` › Create from scratch | — |
| Table-of-contents import | unit `studioImportEdge` › table of contents (unit words, markdown headings, sub-numbering, tabs, CRLF, dot leaders, label numbers, written ranges, pages-per-lesson split, last page, links), `studio.test.ts`; e2e `studio_community-local` › Book with chapters only, `studio.mjs` › Convert a book | OCR/Live Text tips are device-only |
| Spreadsheet import | unit `studioImportEdge` › spreadsheet import (TSV, blank unit cells, minutes 1–480, pages clean-up, labelled links, blank answers, level/theme columns, standards, header-less sheets, quoted CSV, **written durations** “30 min”, “1 hr”, “1h 30m”, “45 minutes”, “1:30”, **"Theme:" columns named Easy/Hard/Student stay themes**), `planExport` (themes round-trip); e2e `studio_community-local` › Spreadsheet with versions, answers and standards, `studio.mjs` › Spreadsheet import, roadmap-fixes.mjs *Spreadsheet import* | — |
| CSV export round trip | unit `studioImportEdge` › CSV export → import (semicolons/bars in one item, formulas, quotes, tabs, empty plan, file names), `planExport.test.ts`; e2e `insights.mjs` › Export / CSV imports back, `studio_community-local` › Export | A theme named “Easy”, “Hard” or “Student” collides with the level/main-lesson column names on re-import |
| Export PDF | unit `studioImportEdge` (teacher’s guide escapes all lesson text), `planExport.test.ts`; e2e `insights.mjs`, `studio_community-local` › Export | The printed PDF itself isn’t inspected on the web |
| Web import: generic page | unit `studioWebEdge` › generic course page (fixture `generic-course.html`: nav/aside/footer, social/mail/script links, see-also/references, dedupe, Dropbox links, title/author/license, 60×200 cap, `lessonHref`); e2e `studio_community-cloud` › a course page | — |
| Web import: Gutenberg | unit `studioWebEdge` › Project Gutenberg (fixture `gutenberg-book.html`), `studio.test.ts`; e2e `studio_community-cloud` › Project Gutenberg (book page → whole book) | — |
| Web import: archive.org scans | unit `studioWebEdge` › archive.org scans (fixture `archive-scan.json`, 1930 rule, offsets); e2e `studio_community-cloud` › an archive.org scan (record → pasted contents → page links) | — |
| Web import: YouTube | unit `studioWebEdge` › YouTube (hosts, list ids, private/deleted/repeats, even chunks, 100-video warning), `webImport.test.ts`; e2e `studio_community-cloud` › a YouTube playlist | Playlists past 100 videos need pasting (by design) |
| Web import: Pressbooks | unit `studioWebEdge` › Pressbooks (front/back matter, loose chapters, chunking, license statement, chapter page → book, failed follow-up), `webImport.test.ts`; e2e `studio_community-cloud` › Pressbooks | Per-chapter licenses are only warned about |
| Web import: LibreTexts | unit `studioWebEdge` › LibreTexts (broken outline, numeric order, mixed/unknown licenses, subdomain rule, empty outline fallback), `webImport.test.ts`; e2e `studio_community-cloud` › LibreTexts (two-step load) | — |
| Web import: Wikibooks / Wikiversity | unit `studioWebEdge` › Wikibooks, `webImport.test.ts`; e2e `studio_community-cloud` › Wikibooks (print version button) | — |
| Web import: JSON-LD | unit `studioWebEdge` › schema.org JSON-LD (fixture `jsonld-course.html`, short license names, authors, ItemList order, broken JSON); e2e `studio_community-cloud` › Publish a schema.org course | — |
| Web import: nested lists | unit `studioWebEdge` › nested lists (fixture `nested-outline.html`); e2e `studio_community-cloud` › nested lists | — |
| Web import: script-built warning | unit `studioWebEdge` › pages built by scripts (fixture `script-built.html`); e2e `studio_community-cloud` (warning + pasted outline) | — |
| Licenses & publish rules | unit `studioPublishRules` (every badge/written form, names/deeds, every origin × license, confirmation, lock, credit lines, missing pieces, NC price); server `studioCommunity` › license rules can’t be bypassed (mislabelled origin, ND, unknown/PD originals, empty plan, NC free, listing takeover, unpublish by others), `studio.test.ts`; e2e `studio_community-local` › Publish rules (ND blocked, NC free + confirm, “Not sure”), `studio_community-cloud` (locked license, server publish) | — |
| Publishing, versions, release notes | server `studioCommunity` › releases (public outline only, blank note not stored, note per release, cleared from draft, unpublished free listing, stats), `studio.test.ts`; e2e `studio.mjs`, `cloud.mjs` › Studio (cloud) | `cloud.mjs` needs port 8081 (checkout return origins), so it can’t run on 8096 |
| Answer keys | unit `studioPublishRules` (answers travel with questions); server `studioCommunity` (answers only via `package_content`); e2e `studio.mjs` › Answer key for grown-ups, `studio_community-local` (blank answers kept) | — |
| Easier/harder versions & themes | unit `studioPublishRules` › versions and themes, `versions.test.ts`; e2e `insights.mjs`, `studio_community-local` (spreadsheet versions in the editor) | — |
| Standards tagging | unit `communityLib` › standards tags, `standards.test.ts`; e2e `insights.mjs`, `studio_community-local` (label shown in the editor) | Only Common Core strands are recognized (by design) |
| Insights (privacy minimum, opt-out) | unit `communityLib` › Studio Insights privacy, `insights.test.ts`; server `studioCommunity` › insights, `insights.test.ts`; e2e `insights.mjs`, `studio_community-local` › Insights without an account | — |
| Co-op classes | unit `communityLib` › co-op classes, `coop.test.ts`; server `studioCommunity` › co-op classes (codes, teacher-only roster/settings, progress clamping, name stripping, full class, delete, ND/unconfirmed sources), `coop_gifts.test.ts`; e2e `coop_gifts.mjs` (local), `studio_community-cloud` › Co-op class with a typed code (lower case + dash, roster, remove); `coop_gifts.test.ts` *keep a removed family out…* (old code, current code, a new code; preview says so; families who left can rejoin; teacher-only list and let back in); `coop_gifts.mjs` *A removed family can’t rejoin…* | — |
| fetch-page (address checks, pinning, rate limits) | unit `fetchPageEdge` (trailing dots, IP spellings, ports, pinning, chunked, charsets), `fetchNet.test.ts`; server `studioCommunity` › page fetch limits (21st request in a minute → 429, bad input not counted), `fetchLimits.test.ts`, `studio.test.ts`; e2e `studio_community-cloud` (429 and failure messages) | DNS rebinding and TLS are only covered by code review (needs a live resolver) |
| Family finder | unit `communityLib` › family finder; server `studioCommunity` › profiles and the family finder (private rows, bands only, hidden profiles, far ZIPs, anon), `cloud.test.ts`; e2e `scenarios.mjs` › Community (local), `studio_community-cloud` | Distance falls back to ZIP prefixes without ZCTA data |
| Connections & contact sharing | server `studioCommunity` › connections (send as yourself, pending only, no re-pointing a request, contacts after accept only, removal, declines), `cloud.test.ts`; e2e `studio_community-cloud` › declined request, connecting | — |
| Field trips / RSVP / carpool | server `studioCommunity` › field trips (host-only edits, server-set names, carpool names, full trip, moving an RSVP, past trips, cancel), `cloud.test.ts`; e2e `scenarios.mjs`, `cloud.mjs`, `studio_community-cloud` › A full field trip | — |
| Meetup safety tips | unit `communityLib` (content); e2e `scenarios.mjs`, `cloud.mjs` (shown before the first RSVP) | — |
| Co-ops (community) | server `studioCommunity` › co-ops (names from profiles, membership can’t move families), `cloud.test.ts`; e2e `scenarios.mjs`, `cloud.mjs` | — |
| Messages (connected-only, block, report, rate limits) | server `messages.test.ts`, `studioCommunity` › messages and verification (family/profile needed, bad ids); e2e `cloud.mjs` › Messages, `studio_community-cloud` (send, block, blocked side can’t write) | The 200-a-day limit isn’t exercised (only the per-minute one) |
| Kid mode never shows messages / community / Studio | e2e `studio_community-local` › Kid mode stays in kid mode (/community, /messages, /notifications, /studio, /coop), `studio_community-cloud` › Kid mode | Settings, account, moderation, listing, gift and creator pages have no kid-mode guard (outside this area) |
| Verified family badge | server `messages.test.ts`; e2e `cloud.mjs` › Moderation | — |
| Notifications | unit `communityLib` › notifications, `notifications.test.ts`; e2e `scenarios.mjs` › Notifications, `cloud.mjs` | — |

Bugs these tests found and fixed (migration `20261115000012_studio_community_fixes.sql` for the SQL ones):

- A package row labelled `original` whose content was a book conversion (or a no-derivatives adaptation) could be published or made into a co-op class: `origin_kind` now follows the content.
- The recipient of a connection request could re-point it at any other family and “accept”, getting their contact details and messaging them. Only the answer can change now.
- A family could move its RSVP onto a full or past trip, or rename itself on the RSVP list; co-op join requests and field trips took the family’s name from the client, and an organizer could move a membership to another family.
- A JSON-LD license named “CC BY-NC-SA 4.0” was read as plain CC BY (so non-commercial courses could be sold).
- Links to dropbox.com, box.com, netflix.com… were dropped as if they were x.com.
- CSV export split a single step/question/answer containing “;” or “|” into several on re-import.
- HTML entities were decoded twice (`&amp;lt;` became `<`) and emoji entities came out garbled; titles taken from `<h1>` kept their tags.
- A whole book on one page warned that sections were left out; a copyrighted Gutenberg book lost the “no license” warning.
- fetch-page accepted `localhost.` / `intranet.` (trailing dot) before the DNS check.
- Studio and co-op invite links opened in kid mode.
- Asking a family to connect again after they declined showed a raw database error.

### Studio & Community UX review (SC-xx)

Files: unit `src/lib/__tests__/studioCommunityUx.test.ts`; server `supabase/tests/studioCommunityUx.test.ts`
(migration `20261116000400_studio_community_ux.sql`); e2e `e2e/ux-studio_community.mjs` (local-only, in `test:e2e` at
both sizes) and `e2e/ux-studio_community-cloud.mjs` (accounts, in `test:e2e:cloud` at both sizes). Each e2e check is
labelled with its finding id.

| Finding | Covered by | Known gaps |
| --- | --- | --- |
| SC-04 publish confirms; no empty "Publish update"; release note only with changes | unit *SC-04* (`publishAction`, `hasUnpublishedChanges`, server `+00:00` times, `upsertPackage(p, false)`); e2e local *Publish*, cloud *SC-04* (also after reloading from the account) | — |
| SC-05 report / block a family from the finder and requests; "Decline and block"; "On Freerange since"; blocked-families list | server *SC-05* (report rules, moderator queue, hide/restore + notices, owner can't unhide, `my_blocks`, `member_since`); unit *SC-05*; e2e cloud *the finder*, *a request* | Moderators act on families in the existing queue (no separate profile view) |
| SC-06 Studio home: continue editing first, compact New, teach & sell below | e2e local *Creator-only Studio* (order, header button, no sales card before publishing) | — |
| SC-08 / SC-03 lesson sheet folded into sections, Save pinned; paste sheet asks before discarding | e2e local *Lessons tab* | Still a sheet, not a full-screen route on phones |
| SC-09 grade steppers, siblings switch, "Lessons per week" | e2e local *Details tab* | — |
| SC-10 Private pill; Use tab explains family setup | unit *SC-10*; e2e local *Creator-only Studio* | — |
| SC-11 dropped spreadsheet rows reported | unit *SC-11*; e2e local *Spreadsheet and web import* | Row numbers skip blank lines |
| SC-12 Gutenberg/archive.org mentioned, 📖, license named once, empty scan record | unit *SC-12*; e2e local (subtitle), cloud *SC-12* | — |
| SC-13 Copy link / Copy code on web | e2e local *Co-op class* (clipboard contents) | Native keeps the Share sheet |
| SC-14 class settings: switch + one Save, primary "New code", End in its own section | e2e local *Co-op class* | — |
| SC-15 field-trip start time and details, "Ages: all", no "TBD" | unit *SC-15*; server *SC-15*; e2e local *Preview field trip*, `studio_community-cloud` / `scenarios` (time required) | — |
| SC-16 connected families not repeated, count, Show more, Verified card first | unit *SC-16*; e2e cloud *the finder* | — |
| SC-18 / SC-19 thread ⋯ menu, long-press report, blocked banner | e2e cloud *messages* | Right-click on web isn't wired (long-press and the menu are) |
| SC-20 notifications: New/Earlier, no per-row Mark read, labelled dot | unit *SC-20*; e2e local *Notifications*, cloud *messages*, `scenarios` › Notifications | No swipe-to-read |
| SC-21 reorder arrows 44 pt | e2e local *Lessons tab* | — |
| SC-23–SC-29, SC-31–SC-33 copy and layout | e2e local (each labelled), cloud (SC-31, SC-32); unit *SC-23*, *SC-26*, *SC-28* | — |
| SC-30 moderation shows nothing until access is known | e2e local and cloud *Moderation* | — |

## Roles, organizers & programs

An account can be a family, a curriculum creator, an event organizer, or any mix. Roles are
picked at sign-up and changed in Settings; each role has its own tabs and home, the device
remembers the last one, and kid mode stays separate. Organizers need the Basic tier to list
programs, their first two programs go through moderation, and child-safety credentials
(private files, moderator-approved) show as precise badges until they expire.

How to run: `npx vitest run src/lib/__tests__/roles.test.ts` (unit), `npm run test:cloud -- supabase/tests/roles.test.ts` (server),
`BASE_URL=http://localhost:8096 node e2e/roles.mjs` against `npm run web:local -- --port 8096`, and
`BASE_URL=http://localhost:8097 node e2e/roles-cloud.mjs` against `npx expo start --web --port 8097`. Run each e2e file again with `W=390 H=844`.

Files: unit `src/lib/__tests__/roles.test.ts` (roles, tabs and homes, setup steps, organizer basics, badges, credential expiry, program labels/validation/row mapping, back buttons);
server `supabase/tests/roles.test.ts`; e2e `e2e/roles.mjs` (local), `e2e/roles-cloud.mjs` (accounts).

| Feature | Covered by | Known gaps |
| --- | --- | --- |
| Roles at sign-up | server `roles` › roles (metadata → roles, unknown roles dropped, family default); e2e `roles-cloud` › Sign-up asks which roles (family default, "All of these", organizer-only → organizer onboarding, family + all roles keeps the family) | Sign-ups that need email confirmation are only covered by the server trigger (local auth confirms at once) |
| Roles in Settings | unit `roles` (toggle keeps one, device-only roles); server `roles` › can be changed (at least one, unknown role, signed out), private (no reading others, no direct inserts), creator profile adds the creator role; e2e `roles` (device-only wording, no organizer offered), `roles-cloud` › Roles change in Settings (remove creator, add family, dropping organizer hides programs) | — |
| Switching and remembering per device | unit `roles` (pickActive, roleHome, roleTabFor, roleOfPath, canSwitchRoles); e2e `roles` › Switching and remembering (header button on phones, sidebar on desktop, reopen), `roles-cloud` › All roles (three-role menu on phones, sidebar on desktop) | Native header/sidebar look is only checked on the web |
| Creator area (Studio, Sales, Payouts) | e2e `roles` › Creator onboarding (storefront setup, tabs, Payouts "coming soon", Sales); existing Studio suites | Payouts need Stripe Connect (placeholder) |
| Organizer onboarding gate (Basic tier) | unit `roles` › organizer basics (phone, missing items, policies marked draft); server `roles` › organizer profiles (role needed, phone/place/agreements, edits keep agreements, unconfirmed email blocks the tier); e2e `roles-cloud` › Organizer onboarding gate | Phone numbers aren't verified (SMS needs a provider) |
| Organizer privacy | server `roles` › public face to anyone, phone/agreements private, no edits by others, vendor hook not callable | — |
| Programs: create, moderate, list | unit `roles` › programs (schedule labels incl. every-N-weeks, cost/ages/place, subject split, problems, row round trip, actions); server `roles` › programs (organizers only, drafts private, status not settable, bad schedules/splits/links/costs rejected, first listings to the queue, moderators only, decline + resubmit, trusted after two approvals, untrusted edits go back to review, pause/confirm/take-down, dropping the role hides them); e2e `roles-cloud` › Program creation → moderation → public | Reports, distance, rosters and sign-ups: see Resources tab below |
| Credentials, badges, expiry | unit `roles` › credentials expire with a warning, latest per kind; server `roles` › credentials (own folder only, no overwrite, owner + moderators read, no public URL, file must exist, future expiry, moderator approval → badge, expiry drops it, decline/revoke/withdraw); e2e `roles-cloud` › Credential upload → approval → badge → expiry (file chooser, private bucket, moderator opens a signed link) | — |
| Kid mode separation | e2e `roles` › Kid mode stays separate (/studio, /studio/sales, /organizer, /programs, /settings → kid's day; no switcher; PIN to leave), `roles-cloud` › Kid mode stays separate | — |
| ID verification, paid checks | — (stub: `record_organizer_vendor_verification()`, `startOrganizerIdCheck()`) | Needs a vendor account and fee decision |

Bugs these tests found and fixed: credential expiry used the server's UTC date, so a badge
dropped off on a US evening a day early (now `us_today()`, the last US time zone).

## Resources tab

Families see what's available to them, in the Community tab (a switcher: Families & co-ops |
Resources). **Programs & benefits** is the hand-checked list for the family's state (federal
everywhere; CO, TX, FL, AZ in full; other states federal + the law summary + a "coming" note),
with Save and "Remind me". **Find & join** is organizers' listings, families' shared entries and
the family's own, with filters; a program page has sign-up per mode (organizer link, or in
Freerange with checkout for paid ones), Add to plan, Still happening?, and Report. Sessions show
in the kids' days; hours count only once attendance is confirmed, by the family (Today, the task
sheet, kid mode) or by the organizer (Rosters), and the records note which.

How to run: `npx vitest run src/lib/__tests__/resourcesTab.test.ts src/store/__tests__/resources.test.ts` (unit),
`npm run test:cloud -- supabase/tests/resources.test.ts` (server), `BASE_URL=http://localhost:8094 node e2e/resources.mjs`
against `npm run web:local -- --port 8094`, and `BASE_URL=http://localhost:8095 node e2e/resources-cloud.mjs` against
`npx expo start --web --port 8095`. Run each e2e file again with `W=390 H=844`. The cloud suite's paid sign-up goes
through `create-checkout` (demo payments); set `CHECKOUT_FN_URL` to point it at another copy of the function, e.g. a
branch's served by its own edge runtime before the local stack serves it.

Files: unit `src/lib/__tests__/resourcesTab.test.ts` (split math, curated grouping and freshness, reminders, filters and
distance, staleness and Still happening?, schedules, Add to plan, attendance → hours, sources in records and the radar),
`src/store/__tests__/resources.test.ts` (Add to plan → sessions → confirmation → hours through the store; saves,
reminders, own entries, backups); server `supabase/tests/resources.test.ts`; e2e `e2e/resources.mjs` (device-only),
`e2e/resources-cloud.mjs` (accounts).

| Feature | Covered by | Known gaps |
| --- | --- | --- |
| Tab placement (inside Community, five tabs) | e2e `resources` › Resources lives in the Community tab (five tabs, Community selected, switcher both ways); `roles` (family tabs unchanged) | — |
| Programs & benefits by state | unit `resourcesTab` › programs & benefits by state (launch states own + federal, other states federal only, group order), may be out of date; e2e `resources` › launch state (details, sources, last checked, confidence), another state (law summary, "coming" note, no CO entries) | The "may be out of date" note is unit-tested only (today's data is all fresh) |
| Save / bookmarks | unit `resourcesTab`, store `resources` › saves; server `resources` › bookmarks (own family only, no writing into another family, bad refs rejected, anon denied); e2e `resources` › Saved only, `resources-cloud` › saved to the account | — |
| Remind me | unit `resourcesTab` › Remind me (next date: opens/closes/date, lead days, today clamp, notice window, drops off); store › one reminder per entry; e2e `resources` › Remind me (notification or scheduled, opens Resources, cancel), `resources-cloud` › the reminder syncs | Push notifications wait for a dev build (in-app only) |
| Find & join filters and distance | unit `resourcesTab` › filters (distance, ages, subject, free, day, sort), ZIP fallback; server `resources` › browsing (state, distance from the family's ZIP, exact address for public places); e2e `resources-cloud` › Browse by state (distance band, Free only, Everywhere) | Distances use the ZIP-prefix fallback until ZCTA data is loaded |
| Stale listings hidden | unit `resourcesTab` › freshness; server `resources` › stale listings drop out until "still happening"; e2e `resources-cloud` › stale listing hidden, its page flagged | — |
| Still happening? | unit `resourcesTab` (due, snooze); server `resources` (one answer per family per day, own answers only, yes refreshes); e2e `resources` › Still happening? | "No" answers wait for the review queue (not built) |
| Family-made entries and sharing | unit `resourcesTab` (as a listing); server `resources` › family entries (own family, private drafts, no in-app sign-up, moderated sharing, no family name or id exposed, edits back to review), `roles` (family entries are drafts); e2e `resources` › own program, `resources-cloud` › shared with families nearby (moderator first, anonymous) | — |
| Report a program | server `resources` › reports (not your own, no copyright reason, hidden after three, owner told, moderator queue, restore); e2e `resources-cloud` › Report a program | — |
| Link-out sign-up | e2e `resources-cloud` › Link-out sign-up (opens the organizer's page) | — |
| In-app sign-up (free and paid) | server `resources` › sign-ups (free active, link-out refused, duplicates, own only, no direct writes, paid priced on the server, only the service role pays, Stripe settles through settle_order, failed payment cancels); e2e `resources-cloud` › free sign-up, paid → demo checkout → Expenses | Real Stripe payments need keys; no refunds in the app |
| Add to plan | unit `resourcesTab` › Add to plan (weekly block from today, every-N cycle, one-off sessions, flexible days, expenses with the ESA flag), schedules; store › Add to plan; e2e `resources` › own program → Add to plan (kids, travel, icon, edited split), `resources-cloud` › Add to plan with the family's split (sent to the server) | — |
| Kid's day and attendance → hours | unit `resourcesTab` › attendance prompts, hours from confirmed attendance only (calendar never counts, family confirmed, missed, organizer replaces family, absent removes, idempotent); store › confirmation; e2e `resources` › kid's day "at … · leave …", kid confirms, parent confirms on Today, records + Compass note the source | — |
| Organizer roster → family's hours | server `resources` › rosters (own programs only, first names and ages), attendance (organizer only, met that day, not future, last 60 days, roster kids only, split by the family's split, upserts, flexible minutes, RLS both ways, cancelled leaves the roster); e2e `resources-cloud` › roster → attendance → organizer-confirmed hours | — |
| Explicit grants | `grants.test.ts` (new tables/RPCs reachable, `program_signup_record` service role only, sign-ups/attendance not writable directly) | — |

## Shared UI foundations (design review)

The cross-cutting fixes from the UI/UX review live in the shared components, so they are
tested once here rather than per screen. Files: unit `src/lib/__tests__/contrast.test.ts`,
`nav.test.ts`, `draft.test.ts`, `accountCopy.test.ts`; e2e `e2e/ux-foundation.mjs`
(local-only build, desktop and 390×844, part of `npm run test:e2e`).

| Feature | Covered by | Known gaps |
| --- | --- | --- |
| Text contrast ≥ 4.5:1 (Pill tones, ModeBadge, Chip, Button kinds, ink tokens, discard bar, state tier pills) in light and dark | unit `contrast` (every pair, both palettes; WCAG reference values) | Placeholders are deliberately lighter (≥ 2.5:1, below helper text) so empty fields don't look filled; screen-specific one-off colors aren't enumerated |
| Inputs named for screen readers (`Field` label → aria-label, hint → aria-describedby), "e.g." example placeholders in a lighter color | e2e `ux-foundation` › *Inputs are named* (family step, add-child sheet, Notice of Intent, hours) | The cloud sign-in form is only on the cloud build (same `Field`) |
| "Still needed" reason under the button row (`Actions`), Cancel stays visible | e2e `ux-foundation` › *"Still needed" stays on screen* (sell sheet: inside the viewport, not clipped, on its own line, Cancel on screen) | Other sheets use the same `Actions` but aren't measured one by one |
| Back from deep links (`HeaderBack`: history, else the parent route) | unit `nav` (every route family, query/hash/trailing slash, fallback); e2e `ux-foundation` › *Back from deep links* (listing, gift, bundle, storefront, studio page, studio, account, NOI, notifications: label, 44 px, lands on the parent; in-app push goes back normally) | Native header (iOS/Android) not exercised here |
| Roles, states and 44 px hit boxes (Chip checkbox/radio + aria-checked, Segmented tablist/tab + aria-selected, small buttons, tappable cards) | e2e `ux-foundation` › *Chips and tabs* (marketplace filters and tabs, "＋ Task", Today task cards) | Screen-specific pressables (mission cards, stars) are left to their screens |
| Delete asks first (`ConfirmButton`), unsaved-changes guard (`Sheet dirty`) | unit `draft` (draft comparison ignores key order/undefined, catches edits); e2e `ux-foundation` › *Delete a task asks first*, *Lesson sheet: discard and delete* (untouched closes, edits ask on ✕ and backdrop, keep editing, discard doesn't save, cancel keeps the lesson, Delete apart from Save) | No undo toast: deletes are confirmed instead |
| Device-only build never says "Sign in" (`AccountNote` / `needsAccount`) | unit `accountCopy`; e2e `ux-foundation` › *Local build never says "Sign in"* (Studio, classes, promotions, community, messages, marketplace, settings, storefront; no dead-end storefront link; preview connect says nothing was sent); `market-local` (report sheet), `scenarios` (preview community) | The cloud build's wording is only checked by the existing cloud suites |

## Marketplace design review (MKT-01…MKT-32)

The per-screen fixes from the Marketplace UI/UX review. Files: unit `src/lib/__tests__/marketView.test.ts`
(Filters counts, empty-state cause, sorts, labels, credit link, bundle savings vs today's prices, library groups,
followed creators, bundle cap, number-field errors, optional lesson numbers) plus updated `pricing.test.ts`;
server `supabase/tests/marketUx.test.ts` (migration `20261116000300_market_ux.sql`); e2e `e2e/ux-market.mjs`
(local-only build, part of `npm run test:e2e`) and `e2e/ux-market-cloud.mjs` (accounts, part of
`npm run test:e2e:cloud`), each at 1280×900 and 390×844. Every e2e check is labelled with its finding id.

| Finding | Covered by | Known gaps |
| --- | --- | --- |
| MKT-01 refused coupon stays until the code is edited, `role="alert"` | `ux-market-cloud` *Listing and checkout*; `market-cloud` (unknown/expired/used up) | — |
| MKT-02 deep links get "‹ Marketplace" | `ux-market` *Deep links*; `ux-foundation` | — |
| MKT-03 used curricula: photos (public `listing-photos` bucket, paths only), "Message the seller" without a Community connection, seller replies, block/report, no contact details, "Next: arrange pickup" | server `marketUx` (message_seller rules, replies, blocks both ways, reports, removed listings, photo paths/folders/limit, pickup area); `ux-market` *Sell sheet* (photo on device); `ux-market-cloud` *A family sells…*, *Buyer messages the seller*, *After getting it* | Native image picker; carousel swiping on touch devices |
| MKT-04 short Browse header, dismissible note (remembered), sort in one chip | `ux-market` *Browse header* (first result position on phones) | — |
| MKT-05 Filters: pinned full-width "Show N curricula", counts, dimmed dead ends, no Rating without reviews | unit *option counts*; `ux-market` *Filters* | — |
| MKT-06 empty state by cause (search / grades / filters), nearby subjects, no ranking line over 0 | unit *empty results say why*; `ux-market` *Empty results* | — |
| MKT-07 "Still needed" under the buttons, pinned sheet footers | `ux-market` *Sell sheet*; `ux-foundation` | — |
| MKT-08 two-step sell form, no preset grades, inline number errors, pickup area, shipping, optional lesson numbers (buyer sets them in Add to plan) | unit *small helpers*; server `marketUx`; `ux-market` *Sell sheet*; `market-local` *Sell* | — |
| MKT-09 free curricula claim in one tap, Add to plan footer pinned | `ux-market` *Free claim*; `market-local` *Claim* | — |
| MKT-10 "Every lesson links to the free text" finish, upload button fits its card | unit *lessons that already link*; `ux-market` *Free claim* | — |
| MKT-11 Copy link / Copy code (and `navigator.share`), recipient email with a mail link | `ux-market` *Gift codes* (clipboard read back) | `navigator.share` isn't available in headless Chrome |
| MKT-12 gift page shows what the gift is; claimed/invalid states have next steps | `ux-market` *Gift codes* | — |
| MKT-13 bundle savings against today's prices, under 5% not shown | unit *bundle savings*, `pricing`; `ux-market-cloud` | — |
| MKT-14 / MKT-31 "Track this expense as", renamed options, "?" explainer, ESA caption for non-vendors | `ux-market-cloud` *Listing and checkout*; `market-cloud` | — |
| MKT-15 dark-mode chip contrast | `ux-market` *Dark mode*; unit `contrast` | — |
| MKT-16 listing/bundle cards read as one sentence, stars are a radio group | unit *listing labels*; `ux-market` *Cards…*, *Reviews* | — |
| MKT-17 no report/storefront dead ends; signed-out "Sign in to report" | `ux-market` *Listing page*; `ux-market-cloud` *Signed out* | — |
| MKT-18 storefront bundles, Follow on the name row, what following does, "From creators you follow" in Browse, no repeated seller line | unit *creators you follow*; `ux-market-cloud` *Storefront* | — |
| MKT-19 two bundles above the results ("See all N"), sideways on phones | unit *bundles above the results*; `ux-market-cloud` *Bundles above the results* | — |
| MKT-20 license named once, credit link is a real link | unit *license card* (every Library credit line); `ux-market` *Listing page* | — |
| MKT-21 no "No reviews yet" on cards; rating sorts hidden until reviews exist | unit *sorts that need reviews*; `ux-market` *Browse header* | — |
| MKT-22 "📖 Free online text" for free & open classics | unit *listing labels*; `ux-market` | — |
| MKT-23 report at the bottom of the listing | `ux-market-cloud` *Listing and checkout* | — |
| MKT-24 review sort/filters from 5 reviews | `ux-market` *Reviews*; `market-local` *Review it* | — |
| MKT-25 "Used with" names the child (only the grade is published), pre-selected from the plan | `ux-market` *Reviews* | — |
| MKT-26 one set of teaching-style labels | `ux-market` *Sell sheet* | — |
| MKT-27 owned items in a bundle show "✓ Owned", actions inside the card | `ux-market-cloud` *Bundle with something owned* | — |
| MKT-28 sticky buy box on wide web, no duplicate title | `ux-market` *Listing page* | Header uses "Curriculum" (the back button already says "Marketplace") |
| MKT-29 three-line card titles, 3 columns only from 1400 px | `ux-market` *Browse header* (desktop) | — |
| MKT-30 family-style books suggest siblings, no "✓ time" echo | `ux-market` *Free claim* | — |
| MKT-32 My library grouped (Not started / Gifts / In your plan), own header | unit *My library groups*; `ux-market` *My library* | — |

Bug found while doing this: claiming a first gift from My library reset the Gifts panel (the library's
layout changed around it), so the "is in your library" message vanished. Fixed in `market.tsx`; proven by
`market-cloud.mjs` *Paid gift to another family*.
## Compass design review (C-01 … C-30)

The per-screen fixes from the Compass-area UI/UX review. Files: unit
`src/lib/__tests__/compass-ux.test.ts` (agenda, timer, kid rules, pacing words, style headline,
records wording, NOI preview, reset links), `compass-records.test.ts` (radar to-dos and pace),
`src/store/__tests__/useStore.test.ts` (timer on the task, start-early rules, "I figured it
out"); e2e `e2e/ux-compass.mjs` (local-only build) and `e2e/ux-compass-cloud.mjs` (cloud build +
the local stack's Mailpit on :55424), each at desktop and 390×844, in `npm run test:e2e` /
`npm run test:e2e:cloud`. Every e2e check is labelled with its finding id.

| Finding | Covered by | Known gaps |
| --- | --- | --- |
| C-01 Today agenda, Now/Next, fitted timeline + now line | unit *Today agenda*; e2e *C-01 Today agenda* (labelled rows, no sideways scroll, Now card, desktop timeline fits with a now line, phones agenda-only) | — |
| C-02 Empty day → next school day, first week card, demo | unit *empty day points to the next school day*; e2e *C-02* (preview, "Go to tomorrow", hide is remembered, demo opens on a school day) | Demo on a real Saturday is only covered by the unit rule |
| C-03 Timer survives leaving / reload | unit *mission timer*, store *C-03*; e2e *C-03* (badge on the card, still counting, reload) | — |
| C-05 Forgot / show / change password, change email | unit *password reset links*; e2e cloud *C-05* (Show toggle, change password, old one refused, reset email → link → new password, change email) | Native deep link (`freerange://account#…`) only unit-tested; the local stack only allows :8081 redirects, so the suite lands the link on its own port |
| C-06 Add a task in place; C-24 no preselected kid | e2e *C-06 / C-24* | — |
| C-07 Task sheet layout | e2e *C-07* (Mark done full width below, Update time after a change, Delete under More and confirmed) | — |
| C-08 Five tabs / Plan; C-23 sidebar, form width | e2e *C-08 / C-23* | Native tab bar look not exercised |
| C-09 44 px header, help banner, tappable stats | e2e *C-09* | — |
| C-10 Radar to-dos with next steps, pace | unit radar tests; e2e *C-10* (every to-do has a button, assessment date, Today shows one item) | — |
| C-12 Start early solo only, switch, parent notice | unit *who may start early*, store *C-12*; e2e *C-12* | — |
| C-13 Help copy, "I figured it out", same big button | store *C-13*; e2e *C-13* | Spoken confirmation (speech) not asserted |
| C-14 "How did it go?" on screen | e2e *C-14* (in the viewport on a phone) | — |
| C-15 Kid roles/labels, step boxes, 64 px | unit mission labels; e2e *C-15* | — |
| C-16 Kids and printing | e2e *C-16* (ask a grown-up + help request, switch hides it) | — |
| C-17 Settings order, retake quiz, values, insights opt-in | e2e *C-17*, *C-20* (onboarding asks, starts off) | Existing families keep their old "on" default (deliberately not changed) |
| C-18 Account dev copy, way on, back | e2e *C-18* (local), cloud *C-18* | Dev copy shows in dev builds by design (`__DEV__`) |
| C-19 Pace line, Undo, explainer; C-29 update summary | unit *pacing in plain words*; e2e *C-19 / C-29* | — |
| C-20 Results headline, switch, list preview | unit *style headline*; e2e *C-20* | — |
| C-21 Welcome CTA above the fold | e2e *C-21* (both buttons within 844 px) | — |
| C-22 Records wording, fixable auto-logs, ESA, NOI preview | unit *records wording and corrections*; e2e *C-22* | — |
| C-25 Midnight axis | unit *timeline axis*; e2e *C-25* | — |
| C-26 PIN pad doesn't jump | e2e *C-26* | Shake animation not measured |
| C-27 No disabled "Mark all read"; C-30 no grade warning for a private book | e2e *C-27*, *C-30* | — |

Bugs these tests found and fixed: a kid mission opened from a link or after a reload had no
history, so "‹ My day" and finishing it went nowhere; the non-reader 🔊 button was nested inside
the mission card's button; the web reset link was read by the auth client before the app was
listening, so the "choose a new password" step was missed.
