# Freerange Roadmap

_Freerange: Homeschooling Outside The Box_. Domains: freerangehomeschooling.com, freerangehomeschool.app.

The working to-do list, by priority. New ideas go in **Ideas inbox** first, then get a priority.
Check a box when it ships, and add the commit next to it.

**Priorities:**
- **P0:** blocks a real launch.
- **P1:** next up.
- **P2:** soon.
- **P3:** later or nice to have.

_Last updated: 2026-11-21_

---

## P0: Launch blockers (most need a decision or an account from you)

- [ ] **Business email and DNS:** for now, Cloudflare Email Routing forwards admin@, support@, and hello@freerangehomeschooling.com to Gmail (free). Google Workspace waits until launch. Add SPF, DKIM, and DMARC records when sending from the domain.
- [ ] **Hosted backend:** _Mostly done (`55992a3`)._ The production project `freerange-prod` (East US) has every migration applied, the three edge functions deployed, the storage buckets, and the Freerange Library (65 curricula; the two held titles are left out until you decide). Checkout may return buyers to `https://freerange.expo.app` and `freerange://`. Left for you in the dashboard:
  - **Authentication → URL Configuration:** Site URL `https://freerange.expo.app`; redirect URLs `https://freerange.expo.app/**` and `freerange://**`, so sign-in and password-reset links work.
  - **Data API:** turn **off** "Automatically expose new tables and functions". Every table and function has explicit grants (`20261120000104_explicit_grants.sql`, checked by `supabase/tests/grants.test.ts`), and new tables must add their own.
  - **Email:** the built-in sender allows only a few emails an hour. Before launch, add a free SMTP sender (for example Resend) under Authentication → SMTP Settings, sending from the business domain.
- [ ] **Database hardening:** the Supabase advisors report warnings only, no errors: 30 functions without a fixed `search_path`, security-definer functions callable by `anon` (35) and signed-in users (119) to review one by one, plus performance hints (33 RLS policies that re-run `auth.uid()` per row, 5 tables with overlapping policies). Fix with a migration and a server test that runs the advisors.
- [x] **Permanent test links:** the web app is hosted with EAS Hosting at https://freerange.expo.app (`npm run deploy:web`). The temporary Cloudflare link is no longer needed. iOS TestFlight waits for the Apple Developer account (`55992a3`).
- [ ] **Phone builds:** the first Android build (an installable APK, `preview` profile) is done: https://expo.dev/accounts/freerange-homeschool/projects/freerange/builds/33ba5074-3e3a-44ef-8a08-2547bb5fff5a. Next: try it on a real phone. iOS also needs an Apple Developer account. _Logged in to Expo, and the app is linked to the `freerange-homeschool` EAS project; builds use the production backend (`55992a3`)._
- [ ] **Payments:** add Stripe keys so buyers can pay for real. Today only demo payments work. When you create the webhook, send it `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, and `checkout.session.async_payment_failed`.
- [ ] **Creator payouts:** pay creators through Stripe Connect, with onboarding, a platform fee, and payouts. Sales are recorded, but creators aren't paid yet.
- [ ] **Apple and Google rules for digital sales:** decide how in-app purchases of digital curricula work on iOS and Android, for example web checkout only, in-app purchase, or reader-app rules.
- [ ] **Legal:**
  - Terms of service and a creator agreement covering rights and licensing warranties.
  - Copyright takedown process for listings. _The in-app claim and takedown flow is built (`ceceb9a`); still needs a written policy and a designated DMCA agent._
  - Privacy policy covering kids' data (COPPA).
  - **Trademark clearance for "Freerange"** with an attorney before filing. Nearby live marks: FREERANGE (Reg. 8209861, Class 41, preparedness education) and FREE RANGE KIDS (Reg. 7911708, Class 42, childrearing website). File as a distinctive mark, such as FREERANGE HOMESCHOOL with a logo.
- [ ] **Test on real devices:**
  - printing (AirPrint and Android print services)
  - opening lesson PDFs
  - photo uploads
  - offline sync

## P1: Next up

- [ ] **Studio: AI drafting with Claude, approved by a parent or creator.** _Waiting on an Anthropic API key (paid per use); parked until you're ready to pay for services._ Drafts lesson steps, worksheet questions, answer keys, and versions for younger and older kids. Every draft stays marked "draft" until a person approves it.
- [ ] **Studio: photo → table of contents in the app.** _Needs an on-device text-recognition module, so it waits for the first Expo development build._ Read the text on the device so there's no need to copy it with Live Text or Google Lens first.
- [ ] **Free & open curricula: keep converting.** Only works anyone may adapt and sell (public domain, CC0, CC BY, CC BY-SA), and only from sites whose terms allow it. Each is listed under its original author. Next candidates:
  - **NOAA:** the Ocean Service Geodesy and Nautical Charts tutorials (staff-written). Corals and Coastal Pollution are out, because contractors helped write them.
  - **NPS:** a Civil Rights Movement unit. The westward lessons by outside authors stay out.
  - **USGS:** a maps or topography unit, if USGS publishes enough teaching pages for one.
  - **Guerber:** The Story of the Chosen People (1896), with careful parent notes.
  - **Our Little Cousin series:** more volumes (French, English, Swedish, Danish). Our Little Japanese Cousin is out: it has no chapters and is stereotyped throughout.
  - **More Burgess:** the Mother West Wind "Why", "How" and "When" story books.
  - **Wikijunior:** Kings and Queens of England, The Elements, Asia, and other books as they're completed
  - www.gutenberg.org returns 503 from our machine, so the newest books link to Project Gutenberg's official mirror (gutenberg.pglaf.org) or to archive.org scans. Recheck gutenberg.org later and switch the links back.

  **Decided, 2026-11-12:** non-commercial or restricted sources stay out of the Marketplace. Families can still build private plans from them in Studio. The list:
  - Khan Academy, Core Knowledge, EngageNY / Eureka Math, CK-12, IM v.360, and OER Project
  - Open Up Resources, whose site terms ban scraping, AI, and derivatives (we use IM's own site instead)
  - OpenStax, which is now non-commercial and bans AI use
  - Easy Peasy, Ambleside Online, Mater Amabilis, and Blossom and Root

  Revisit with a lawyer, or ask the publishers for permission.
- [ ] **Ask Illustrative Mathematics for permission to link** (you send the request). IM K–8 Math is CC BY 4.0 and IM's terms allow commercial adaptation. But IM's terms (§8.2) require organizations to ask in writing before linking to IM's sites, and every lesson links there. Ready-made plans are waiting (K–8, about 1,290 lessons); they ship once IM says yes.
- [ ] **Ask OpenSciEd for an agreement** (licensing@openscied.org). Its middle-school science is CC BY 4.0, but OpenSciEd's terms say its name can't be used with commercial distribution without an agreement. Plans for grades 6–8 (269 lessons) are ready.
- [ ] **Studio: should creators be able to list free adaptations of non-commercial (NC) sources?** Today they can. To match the decision above, it may be safer to make those plans private-only.
- [ ] **Accurate distances:** load the Census ZIP-area (ZCTA) data. This needs your OK to download it; today distances use a ZIP-prefix fallback.

## P2: Soon

- [ ] **Real identity checks for meetups:** plug in a vendor (e.g. Stripe Identity) at `record_vendor_verification()`. Needs your account. Until then, moderators verify families by hand.
- [ ] **Push notifications** (needs a dev build and Expo account); in-app notifications are built.
- [ ] **Gift emails:** send gift codes by email once there's an email provider. Today the giver shares the code or link.
- [x] **Check the state subject lists** in `src/lib/standards.ts` (28 states, a simplified summary) against each state's statute. **Done (partly), `3503499`:** all 28 checked with citations in `docs/state-law-check.md`. Utah and New Hampshire no longer set subjects; Illinois, South Carolina and New York gained subjects. Still uncertain: Kentucky and Oklahoma (lists come from state guidance, not statute), plus wording for MA/IL/MD and New York's grade bands. Needs a lawyer's review.
- [ ] **Tune limits:** web import allows 20 fetches a minute and 300 a day; messages allow 10 a minute and 200 a day.
- [ ] **Ask NASA / Oak National Academy / MVP:**
  - **NASA:** its 2026 policy bars attributing AI-assisted output to NASA. Two NASA units (46 lessons) are held.
  - **Oak National Academy:** its site signals no AI input. Use its API with a key, and ask about naming Oak.
  - **MVP:** the license notes conflict for Secondary Math II and III, which are held.

## P3: Later or nice to have

- _(empty)_

## Ideas inbox

_New ideas land here, then get a priority._

- **Resources tab leftovers** (the tab shipped, see Done):
  - **Local places and outreach for the launch states:** seed the map with OpenStreetMap places (libraries, museums, nature centers, parks and rec), invite organizers, and show Freerange co-ops that are open to new families in Find & join.
  - **Paying organizers:** in-app sign-up fees are collected through the platform's checkout like Marketplace sales, but organizers aren't paid out yet (same Stripe Connect work as creator payouts, P0). The listed price is charged once per kid at sign-up; recurring billing (per month, per term) and refunds aren't built, so cancelling points families to the organizer.
  - **Telling organizers about new sign-ups** (in-app notifications for the organizer role), and families about roster changes.
  - **Reviews from families who attended**, and a report button on organizer pages (programs have one now).
  - **"No, it stopped" answers and stale listings feed the review queue** (stored in `program_confirmations`; see "Keeping information fresh").
  - **Calendar export** (add a program to the phone's calendar) and **push reminders** (in-app reminders only today; push needs a dev build).
  - **ESA rules per state:** "Paid with ESA funds" is the family's own flag; check each state's approved-vendor rules before marking programs ESA-eligible automatically.
  - **Accurate distances** need the ZIP-area (ZCTA) data (P1); Find & join uses the ZIP-prefix fallback until then.
- [ ] **Resources tab: the other 46 states plus DC, after launch.** Same depth as the launch states, rolled out in batches. Order by homeschool population and funding programs, e.g. North Carolina, Georgia, Ohio, Utah, Tennessee and Pennsylvania first. Until a state is done, show federal programs, the state law summary already in the app, and family- or organizer-added programs.
- **Verification at sign-up, by role (strictest for event organizers).** _Partly done (see Done): the free parts are built, i.e. precise badges, the organizer Basic tier with moderated first listings, and credential uploads with moderator review and expiry. Still to do: the optional phone check (needs an SMS provider), "Identity verified" through a vendor with the account owner paying at checkout (stub at `record_organizer_vendor_verification()` and `startOrganizerIdCheck()`; needs your vendor account and a fee decision), "Organization verified", "Verified seller" from Stripe Connect, the ongoing-trust items (reviews, a report button on organizer pages, re-review after reports; programs have a report button and hide after three reports), telling organizers about moderators' decisions in notifications, the privacy-policy text, and legal review of the draft code of conduct and child-safety policy (src/lib/organizer.ts)._ Build on what exists: email confirmation, moderator-verified families, creators' `verified` flag, and the `record_vendor_verification()` hook. Show badges that say exactly what was checked, e.g. "ID verified", "Background check on file", "Insured". Never a vague "trusted".
  - **Everyone:** confirmed email, plus an optional phone check. SMS costs money, so it waits for a provider.
  - **Families (for meetups):** moderator review today, with an ID check through a vendor later (already on the roadmap).
  - **Creators who sell:** Stripe Connect onboarding verifies identity and bank details for payouts, at no extra cost, so "Verified seller" comes from that.
  - **Event organizers,** in tiers. Listings show the highest tier reached:
    1. **Basic (required to list):** confirmed email, a real name or organization name, a phone number, a public meeting place or service area, and agreeing to an organizer code of conduct and a child-safety policy. Early listings get a moderator review.
    2. **Identity verified:** a government ID and selfie check through a vendor (e.g. Stripe Identity, about $1.50 per check, or Persona or Veriff). Required to take sign-ups or payments inside Freerange. Stripe Connect covers this for paid programs.
    3. **Organization verified:** for nature centers, libraries, leagues and businesses. An email at the organization's own domain, an EIN or state registration lookup, or a listing on the organization's own site that links back.
    4. **Child-safety credentials (optional badges):** upload proof of a background check, SafeSport or similar training, CPR/first aid, or liability insurance, each with an expiry date. Moderators check it, and it's re-requested on expiry. Running background checks in the app (e.g. Checkr, roughly $30 or more each) can come later.
  - **The account owner pays for their own verification.** ID checks (about $1.50 each) and any in-app background checks (about $30 or more) are paid by the person or organization being verified, at checkout during the verification step. Freerange doesn't cover these costs.
    - The fee is shown upfront, and a check that fails because of a vendor error is retried for free.
    - The free basic tier and Stripe Connect's own identity check for payouts cost the account owner nothing.
    - Uploading proof of a background check, training or insurance done elsewhere stays free.
    - Charge at cost or with a small margin; decide later.
  - **Ongoing trust:** reviews from families who attended, a report button on every listing and organizer page, and automatic re-review after reports. Repeat no-shows or complaints pause listings.
  - **Privacy:** ID images stay with the vendor; Freerange stores only the result, the vendor's reference and the date. Explain in the privacy policy.
  - **Needs from you:** a vendor account and budget for ID checks (and background checks, if offered), plus legal review of the child-safety policy and code of conduct.
- **Roles leftovers:** creator payouts (P0, Stripe Connect; a placeholder tab today). Organizer sign-ups, rosters and attendance shipped with the Resources tab (see Done).
- **Keeping information fresh: a regular review workflow.** Curated content goes stale: state laws and rules (`src/lib/standards.ts`, notice-of-intent details), the programs and benefits list, co-op and program listings, and Library sources and licenses.
  - **Every entry records** its source link, when it was last checked, who checked it, and a review interval (e.g. laws yearly and before each school year, benefit deadlines each season, local programs every few months).
  - **A scheduled job** (e.g. a weekly Supabase cron or GitHub Action):
    - flags entries due for review
    - checks source links for dead pages or changed content (page hash or last-modified date)
    - checks Library sources for license changes
    - watches state legislature and agency pages during session
  - **A review queue** for moderators or admins shows what changed: the old text, the new source text, and a suggested update for a person to approve. AI-assisted drafting waits for the API key. Approved changes publish as a content update without an app release.
  - **Community signals feed the queue:** "Is this still right?" or "Still happening?" prompts to families who use an entry, and reports of wrong info. Stale programs are hidden automatically after no confirmations for a set time. _Built with the Resources tab: "Still happening?" prompts (answers kept in `program_confirmations`), programs hidden from browsing after 90 days without a confirmation (`program_stale_days()`), reports on programs, and a "may be out of date" note on curated entries past their review interval. The scheduled job, link checks, the review queue and change notices are still to do._
  - **Families affected by a change hear about it**, e.g. "Colorado changed its notice-of-intent deadline", with a dated changelog.
- **Design review leftovers:**
  - The Studio lesson editor should be a full-screen page on phones (SC-08); today it folds into sections, with Save pinned at the bottom.
  - Add right-click to report a message on the web (SC-19), and swipe to mark notifications read (SC-20).
  - On phones, copy invite codes with `expo-clipboard` (SC-13), which needs the next development build; on the web the Copy buttons already work.
  - Check the password-reset email link on a real phone (C-05); it's unit-tested only.

---

## Done

- [x] Compass app: onboarding, daily flight deck, rhythm, kid mode, state rules, records (`458eeb2` and earlier)
- [x] Kid mode: browse past and future days, printable worksheets (`4dfdad5`)
- [x] Curriculum Marketplace: browse, sort, review, buy, add to plan (`cca14ee`)
- [x] Accounts, real-time multi-device sync, live marketplace and community on Supabase (`a2a9be7`)
- [x] Kids can start lessons early; printer setup in Settings (`1d0eac2`)
- [x] Progress tracked separately for each kid; lesson links and PDFs with an Open button (`13d2e3f`)
- [x] Studio:
  - create from scratch
  - convert a book you own (private)
  - import a spreadsheet
  - adapt a free online curriculum, keeping its license
  - publish to the Marketplace
  - lesson-by-lesson plans in kids' days (`ed43348`)
- [x] Studio plan updates: creators add a "What's new" note when they publish; families see "Update available", preview new, changed, and removed lessons, and update or skip. Each kid keeps their place. A family's own Studio edits flow into its plan the same way (`001b6a3`)
- [x] Answer keys and parent-only notes: answers line up with worksheet questions, print on a separate grown-ups' page, and never show in kid mode (`c9ccf18`)
- [x] Marketplace moderation: report listings and reviews (including copyright claims), auto-hide after 3 reports, moderator queue, takedowns sellers can't undo (`ceceb9a`)
- [x] Freerange Library: 14 free, openly licensed curricula (1,146 lessons) converted into lesson plans; fictional sample catalog removed (`7ed6856`)
- [x] Free & open curricula listed under their original authors: 35 curricula and 2,887 lessons. Studio now imports Project Gutenberg books and archive.org scans, and explains script-built sites (`b71338a`)
- [x] Creator verification badge, ESA vendor listings, and creator storefronts with followers (`6383ffe`)
- [x] Studio insights for creators (anonymous, 5-family minimum), easier and harder versions plus themes, state standards and subject coverage, PDF and CSV export (`4782965`)
- [x] Web import of YouTube playlists, Pressbooks, LibreTexts, Wikibooks, and JSON-LD or nested-list outlines; fetch rate limits and address pinning; reviews show progress (`f1f953d`)
- [x] Family messaging (connected families only, block, report, limits), the verified-family badge, meetup safety tips, and in-app notifications (`75ef599`)
- [x] Co-op classes, gifts, bundles, sales, and coupons, priced on the server (`aebc714`)
- [x] Free & open curricula: 48 curricula, 3,374 lessons, adding NOAA, NPS, USGS, the Library of Congress, MVP Math I, and Wikijunior (`b065d6e`)
- [x] Free & open curricula: 67 curricula and 4,020 lessons. New this round:
  - **Guerber:** The Story of the English, The Story of the Great Republic, The Story of Old France, The Story of Modern France
  - **Burgess:** the Seashore Book, Old Mother West Wind, Mother West Wind's Children
  - six Our Little Cousin volumes
  - **NOAA:** Tides, Currents & Estuaries
  - **NPS:** Westward Expansion
  - **USGS:** Earthshots
  - **Wikijunior:** Dinosaurs, Human Body, How Things Work

  (`92b0c09`…`309f281`)
- [x] Design review: 95 findings, 13 of them P1, with screenshots and a suggested order (https://claude.ai/artifact/8qLz8ns8mJDs2wsRaxBbDK)
- [x] Design review fixes: all 95 findings across the shared components, Compass, Marketplace and Studio & Community. A few parts are left over (see the ideas inbox). Every fix has a labelled browser check at phone and desktop sizes, plus unit and server tests where there's logic (`6bf1f36`, `4cc4de9` and the merges before it)
- [x] Test suite for every area: 533 unit, 191 server, and 16 browser suites at phone and desktop sizes; 92% statement coverage, mapped in docs/TESTING.md. It found and fixed 25 bugs, including kid mode reaching parent screens, connection-request hijacking, coupon overuse, and NC licenses read as CC BY (`91ef5c3`, `69eee3a`, and the Compass suite)
- [x] Wrong kid and parent PINs are throttled: after 5 wrong tries the pad takes a break (30 s, doubling up to 15 min) with a countdown and kid-friendly words; it survives a reload, and a grown-up can unlock a kid in Settings (`f42a042`)
- [x] A family the teacher removed from a co-op can't rejoin with any code (old or new) until the teacher lets them back in; families who left on their own still can (`eda79bb`)
- [x] Spreadsheet import reads "30 min", "1 hr", "1h 30m", "45 minutes" and "1:30" as minutes, and "Theme:" columns named Easy, Hard or Student stay themes (exports use "Theme:") (`b8a8b6e`)
- [x] A curriculum past its end date keeps its usual pace and shows "Behind schedule — extend the end date to …?" instead of every lesson due in one day (`a9b38e2`)
- [x] A coupon typed on an order that's already free no longer uses up one of its uses (server-side, race-safe) (`3a6d6c1`)
- [x] A review written before buying turns "verified purchase" when the purchase lands (trigger on purchases, plus the app's own copy) (`d27be85`)
- [x] One expense per purchase across devices: the expense is keyed on the purchase id, so a second device refreshing purchases before the workspace sync can't add a duplicate (`58e212d`)
- [x] Stripe's delayed payments (bank debits): `checkout.session.async_payment_succeeded` unlocks the order and `_failed` cancels it, returns the coupon use, and tells the buyer in the app (`1b24d3a`)
- [x] Explicit grants for every table and helper function, checked on a database with default privileges off, so production can turn off "Automatically expose new tables and functions" (`2833211`)
- [x] Roles at sign-up and one-tap switching: family, creator and organizer (any mix) picked at sign-up and changed in Settings; each role has its own tabs and home; a header or sidebar switcher; the device remembers the last role; kid mode stays separate. Organizers get a profile (the Basic tier), programs with a weekly schedule, place or service area, cost, sign-up mode and a suggested subject split, moderated first listings, and a simple Programs browse in Community. Precise badges and credential uploads (private files, moderator review, automatic expiry). Data model for the Resources tab documented in `supabase/migrations/20261120000200_roles_programs.sql` (`e291c8a`, `4d30c93`, `29e57ac`, `e1f390d`, `b5ac9af`)
- [x] Resources tab, inside Community (a switcher keeps five tabs on phones and the same five in the desktop sidebar). **Programs & benefits:** the hand-checked list for the family's state (federal everywhere; Colorado, Texas, Florida and Arizona in full; other states get federal, the state law summary and a "coming to your state" note), grouped by kind, each with who qualifies, homeschool fit, amount, dates, next step, sources, last checked and confidence; Save, and "Remind me" as in-app notifications; a "may be out of date" note past each entry's review interval. **Find & join:** organizers' listings, families' shared entries and the family's own, filtered by state, distance, kids' ages, subject, free and day; program pages with the schedule, place (exact address only for public places), badges, sign-up as the listing was set (the organizer's link, or in Freerange with checkout for paid ones), Report, and "Still happening?"; listings with no confirmation for 90 days drop out of browsing. **Add to plan:** a rhythm block (or one-off session) for the kids picked, with travel time ("⚽ Soccer at 1:00 PM · leave 12:40 PM"), the family's own subject split, and the cost in Expenses (ESA flag). **Hours count only after attendance is confirmed:** by the family on Today, the task sheet or in kid mode ("Did you go to soccer today?"), or by the organizer on a roster in Freerange; hours split by subject and the records and Compass note which. Family-made entries are private until shared, and shared ones are moderated first. Server: `supabase/migrations/20261122000100_resources.sql`, with explicit grants (`1eb1c37`, `f8a6f78`, `3268f34`, `ea7ef81`, `4a0930b`, `2699f78`)
