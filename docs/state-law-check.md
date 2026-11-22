# State law check — November 2026

Checked 2026-11-20 by Freerange research against current statutes and regulations. This is a
research summary for the team, **not legal advice**. Items under "Lawyer should review" need a
qualified person before we rely on them.

What was checked:

1. **Required subjects** in `src/lib/standards.ts` (`REQUIRED`, 28 jurisdictions) against the
   statute or regulation each list comes from.
2. **The four launch states** in `src/lib/states.ts` (Colorado, Texas, Florida, Arizona): every field.
3. **Funding programs** listed for the other states, spot-checked for programs that ended, changed
   or started.

Statute text came from official legislature or code sites unless a row says otherwise. Fallbacks
(Cornell LII, Justia, colorado.public.law, agency reprints) are named where used.

Status key: **confirmed** (matches current law) · **corrected** (code changed) · **uncertain**
(kept as is, needs review).

---

## 1. Required subjects (`standards.ts`)

| State | Status | Citation | What changed in the app |
|---|---|---|---|
| AZ | confirmed | A.R.S. 15-802(A) — https://www.azleg.gov/ars/15/00802.htm | Citation only: the list is in 15-802(A), not 15-745 (testing). |
| CO | confirmed | C.R.S. 22-33-104.5(3)(d) — https://ed.cde.state.co.us/fs/pages/3454 (CDE reprint); https://colorado.public.law/statutes/crs_22-33-104.5 | Citation only: (3)(d), not (3)(c). |
| CT | confirmed | C.G.S. 10-184 — https://www.cga.ct.gov/current/pub/chap_168.htm#sec_10-184 | None. |
| DC | confirmed | 5-E DCMR 5204.1(b) — https://osse.dc.gov/sites/default/files/dc/sites/osse/publication/attachments/DCMR%205200%20Homeschooling.pdf | Citation only: Title 5-E, not 5-A. |
| GA | confirmed | O.C.G.A. 20-2-690(c)(4) — https://law.justia.com/codes/georgia/title-20/chapter-2/article-16/part-1/subpart-2/section-20-2-690 | None. |
| IL | **corrected** | 105 ILCS 5/26-1 — https://www.ilga.gov/Documents/legislation/ilcs/documents/010500050K26-1.htm ; 5/27-1 — https://www.ilga.gov/Documents/legislation/ilcs/documents/010500050K27-1.htm | Added Physical education (27-1 says "physical development and health"). |
| KY | uncertain | KRS 158.080 — https://apps.legislature.ky.gov/LAW/STATUTES/statute.aspx?id=56395 ; KDE nonpublic packet — https://www.education.ky.gov/federal/Documents/Kentucky%20Nonpublic%20Information%20Packet.pdf | Kept; comment now says it's KDE guidance. |
| MA | confirmed | M.G.L. c.71 §1 — https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXII/Chapter71/Section1 ; c.76 §1 — https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXII/Chapter76/Section1 | None. |
| MD | confirmed | COMAR 13A.10.01.01C(1)(b) — https://regs.maryland.gov/us/md/exec/comar/13A.10.01.01 | None. |
| ME | confirmed | 20-A M.R.S. 5001-A(3)(A)(4)(a)(iv) — https://legislature.maine.gov/statutes/20-A/title20-Asec5001-A.html | None. |
| MI | confirmed | MCL 380.1561(3)(f) — https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-380-1561 | None. |
| MN | confirmed | Minn. Stat. 120A.22 subd. 9 — https://www.revisor.mn.gov/statutes/cite/120A.22 | None. |
| MO | confirmed | RSMo 167.012.2(2) — https://revisor.mo.gov/main/OneSection.aspx?section=167.012 | Citation only: the list moved from 167.031 to 167.012. |
| NH | **corrected** | RSA 193-A as rewritten by 2026 ch. 297 (HB 1268), eff. 2026-07-01 — https://gc.nh.gov/rsa/html/XV/193-A/193-A-4.htm , https://gc.nh.gov/rsa/html/XV/193-A/193-A-6.htm | List removed: the subject list in 193-A:4 is gone. |
| NM | confirmed | NMSA 22-1-2(G) — https://nmonesource.com/nmos/nmsa-unanno/en/18522/1/document.do | Citation only: 22-1-2(G), not 22-1-2.1. |
| NV | confirmed | NRS 388D.050(1) — https://www.leg.state.nv.us/NRS/NRS-388D.html | Citation only: moved from 392.700 to 388D.050. |
| NY | **corrected** | 8 NYCRR 100.10(e)(2) — https://www.law.cornell.edu/regulations/new-york/8-NYCRR-100.10 (fallback) | Added Language arts ("the English language" / "English") and Civics (US and NY Constitutions, citizenship). |
| OK | uncertain | Okla. Const. art. XIII §4 — https://www.oscn.net/applications/oscn/DeliverDocument.asp?CiteID=85103 ; 70 O.S. 10-105 — https://www.oscn.net/applications/oscn/DeliverDocument.asp?CiteID=90120 ; OSDE — https://oklahoma.gov/education/services/school-choice/home-school.html | Kept; comment now says the list is OSDE guidance, not statute. |
| PA | confirmed | 24 P.S. 13-1327.1(c)–(d) — https://www.palegis.us/statutes/unconsolidated/law-information/view-statute?txtType=PDF&SessYr=1949&SessInd=0&ActNum=0014.&chpt=013.&subchpt=000.&sctn=027.&subsctn=001. | None (the compact list is kept; "English" covers reading, writing, spelling, literature). |
| RI | confirmed | R.I.G.L. 16-19-2(3) — https://webserver.rilegislature.gov/Statutes/TITLE16/16-19/16-19-2.htm ; 16-22-2, 16-22-4 | Citation only: 16-22-2 and 16-22-4 (16-22-3 covers publicly funded schools only). |
| SC | **corrected** | S.C. Code 59-65-40(A)(3), -45(c), -47(c) — https://www.scstatehouse.gov/code/t59c065.php | Added Literature (grades 7–12, all three options). |
| SD | confirmed | SDCL 13-27-3 — https://sdlegislature.gov/Statutes/13-27-3 | None. |
| TX | confirmed | TEC 25.086(a)(1) — https://tcss.legis.texas.gov/resources/ED/htm/ED.25.htm ; TEA v. Leeper, 893 S.W.2d 432 (Tex. 1994) via TEA — https://tea.texas.gov/families-and-students/finding-school-your-child/home-schooling | Citation only: only "good citizenship" is statutory; the rest comes from Leeper. |
| UT | **corrected** | Utah Code 53G-6-204 (eff. 2025-05-07) — https://le.utah.gov/xcode/Title53G/Chapter6/C53G-6-S204_2025050720250507.pdf | List removed: the parent is "solely responsible" for materials, method and evaluation. |
| VT | confirmed | 16 V.S.A. 906(b) — https://legislature.vermont.gov/statutes/section/16/023/00906 | None. |
| WA | confirmed | RCW 28A.225.010(4) — https://app.leg.wa.gov/RCW/default.aspx?cite=28A.225.010 | None. |
| WI | confirmed | Wis. Stat. 118.165(1)(d) — https://docs.legis.wisconsin.gov/statutes/statutes/118/165 | None. |
| WY | confirmed | W.S. 21-4-101(a)(vi), 21-4-102(b) — https://wyoleg.gov/statutes/compress/title21.pdf | None. |

Each `REQUIRED` line in `standards.ts` now carries its citation as a comment.

**Subjects the statutes name that the app doesn't map** (shown only in comments for now):
- CO: speaking, the US Constitution.
- ME: library skills, Maine studies, computer proficiency.
- MA: "good behavior".
- NY: practical arts, library skills, highway and fire safety.
- PA: safety education and fire prevention.
- WA: occupational education.

### Lawyer should review (subjects)
- **KY:** no statute appears to bind homeschools (noncertified private schools) to a subject list. Should the app present the KDE list as "recommended"?
- **OK:** no statute sets homeschool subjects. The OSDE page calls its list "required under Oklahoma law" but cites nothing. Keep it, relabel it, or drop it?
- **MA, IL:** these lists reach homeschools only indirectly. In MA they are the benchmark for plan approval. In IL, 26-1 points to "branches taught in public schools", and 27-1 describes those. Is "asks for" fair wording?
- **MD:** the list applies to the portfolio option only. Umbrella-supervised families are exempt (COMAR 13A.10.01.05).
- **NY:** the list differs by grade band (1–6, 7–8, 9–12). The app shows one combined list.
- **NH:** confirm from the enrolled text of 2026 ch. 297 that no subject requirement moved to another chapter.
- **CT:** PA 26-37 moves the list to 10-184(b) on 2027-07-01. Re-check the citation then.
- **TX:** confirm the Leeper wording against the opinion itself. We read TEA's and THSC's restatements.
- **DC, GA:** confirm paragraph numbering on the official sites, which blocked automated reading.
- **PA:** the official page says a provision "is set to expire in 2026" without naming it. Check whether it touches 1327.1.

---

## 2. Launch states (`states.ts`, every field)

### Colorado — mostly confirmed, details corrected

Sources:
- C.R.S. 22-33-104 and 22-33-104.5, read via the CDE reprint (https://ed.cde.state.co.us/fs/pages/3454) and colorado.public.law (https://colorado.public.law/statutes/crs_22-33-104.5). We could not load the official C.R.S. text.
- CDE Homeschool FAQ.
- SB26-023 (https://leg.colorado.gov/laws/session-laws/SB26-023/181/download).

| Field | Status | Notes |
|---|---|---|
| tier `moderate` | confirmed | Notice plus periodic testing or evaluation. |
| compulsoryAges [6, 17] | confirmed | 17 is exclusive. The home-based program itself applies from age 7 to 16 (22-33-104.5(3)(e)). |
| noticeRequired / noticeNote | **corrected** | Notice can go to any Colorado district, 14 days before starting, then yearly. It lists each child's name, age, address and hours. |
| requiredDays 172 / requiredHours 688 | confirmed | 688 is derived (172 × 4). The statute says "averaging" 4 hours a day. |
| testingRequired | confirmed | Grades 3, 5, 7, 9, 11: a test or a qualified evaluator. Results go to the district or a private school. |
| portfolioRequired false | confirmed | Records, not a portfolio. |
| activitiesAccess `statewide` | confirmed | Guaranteed by statute through the district that got the notice (22-33-104.5(6)). |
| funding [] | confirmed | No ESA, voucher or homeschool credit. CollegeInvest K–12 withdrawals are added back to state income. |
| requirements | **corrected** | Records are now "permanent records of attendance, test and evaluation results, and immunizations" (3)(g). Results go "to the district or a private school". |

New in 2026: SB26-023 added C.R.S. 22-33-104.3 (part-time programs for homeschoolers). It is
covered in `resources/data/CO.json`.

### Texas — one field corrected

Sources:
- TEC 25.085, 25.086 and 33.0832: https://tcss.legis.texas.gov/resources/ED/htm/ED.25.htm , https://tcss.legis.texas.gov/resources/ED/htm/ED.33.htm
- TEA home-schooling page and TAA letter.
- SB 401 analysis: https://capitol.texas.gov/tlodocs/89R/analysis/html/SB00401F.htm
- UIL homeschool FAQ: https://www.uiltexas.org/policy/homeschool-faq
- SB 2 (TEFA): https://capitol.texas.gov/tlodocs/89R/billtext/pdf/SB00002F.pdf

| Field | Status | Notes |
|---|---|---|
| tier `none`, noticeRequired false, testing/portfolio false | confirmed | Homeschools are private schools (Leeper). TEA has no regulatory authority over them. |
| compulsoryAges [6, 19] | confirmed | From age 6 until the 19th birthday (TEC 25.085). |
| activitiesAccess | **corrected** `district` → `statewide` | Under SB 401 (2025), UIL schools must admit homeschoolers unless the school board opts out. |
| funding (TEFA) | **corrected** | "Up to $2,000" is a hard statutory cap (29.361(b-1)), not an approximation. The program launched in 2026–27 and was oversubscribed. Homeschoolers keep their status. |
| requirements | confirmed | The curriculum and "visual format" items come from the Leeper judgment, not the statute. |

### Florida — funding corrected

Sources:
- F.S. 1002.41: https://www.flsenate.gov/Laws/Statutes/2026/1002.41
- F.S. 1003.21: https://www.flsenate.gov/Laws/Statutes/2025/1003.21
- F.S. 1006.15: https://www.flsenate.gov/Laws/Statutes/2026/1006.15
- F.S. 1002.394 and 1002.395: https://www.flsenate.gov/Laws/Statutes/2026/1002.394
- Step Up For Students PEP and FES-UA pages and award table.

| Field | Status | Notes |
|---|---|---|
| tier, compulsoryAges [6, 16], noticeRequired, portfolio | confirmed | Age 6 by Feb 1, until 16. |
| noticeNote | **corrected** | Added the termination notice, filed with that year's evaluation within 30 days of stopping (1002.41(1)(c)). |
| testingRequired true | confirmed (kept) | Florida requires an annual *evaluation*, and only 2 of its 5 options are tests. The app uses this flag for "plan this year's assessment / evaluation", so `true` fits. A comment explains this. |
| activitiesAccess `statewide` | confirmed | 1002.41(4) and 1006.15(4)(c). |
| funding | **corrected** | PEP is in the Florida Tax Credit statute (1002.395), not FES. 2026–27 amounts are about $7,463–$12,217 by county and grade. A PEP student can't also be a home education student (1002.395(4)(e)). **Added** FES-UA (1002.394), which is usable while staying in home education. |
| required subjects | confirmed none | 1002.41 sets no subjects, days or hours. 1003.21(1)(b) bars state or district control of curriculum. |

### Arizona — details corrected

Sources:
- A.R.S. 15-802: https://www.azleg.gov/ars/15/00802.htm
- A.R.S. 15-802.01, 15-828, 15-745 and 15-2402: https://www.azleg.gov/ars/15/02402.htm
- ADE ESA FY26 Q4 report.

| Field | Status | Notes |
|---|---|---|
| tier `low`, compulsoryAges [6, 16], testing/portfolio false, activities `statewide` | confirmed | |
| noticeNote | **corrected** | The affidavit is one-time. Added the certified birth certificate (15-828(B)) and the 30-day notice when stopping. |
| funding (ESA) | **corrected** | Amount is "~$7,000–$9,000" (90% of base support level, 15-2402(C)). The contract replaces the affidavit (15-2402(B)(5)). |
| requirements | **corrected** | Birth certificate wording fixed. Added the option to delay starting until age 8 (15-802(B)(3)). |

### Lawyer should review (launch states)
- **CO:** compare the official C.R.S. text once, since we used reprints. Is CDE's 2005 position (homeschoolers get Child Find but no IDEA services) still current? The State Board's part-time program rules are due by 2026-12-31.
- **TX:** do homeschoolers have any right to take individual public school classes? We found none; it looks like district choice. What changed in TXVSN under SB 569 (2025)?
- **FL:** how do districts handle the evaluation-with-termination rule when families move to PEP? Can PEP students use the home education path to Bright Futures? Is a district evaluation required on request for special education?
- **AZ:** must the affidavit be notarized? County forms are notarized, but the statute doesn't say so. Can a homeschooler's own activity fees qualify for the public school tax credit? The 2026–27 ESA amounts should be checked on azed.gov, which blocked automated reading.

---

## 3. Other states: funding spot-check and law changes found along the way

| State | Status | Change | Source |
|---|---|---|---|
| AL | corrected | $2,000 per home-education student, **$4,000 family cap**; open to all incomes from 2027–28. | https://governor.alabama.gov/newsroom/2026/07/governor-ivey-announces-funding-for-choose-act-education-savings-accounts-for-2026-2027-school-year/ |
| AK | confirmed | Allotments continue (DEED v. Alexander, 2025). | https://www.law.alaska.gov/press/releases/2024/062824-CorrespondenceStudy.html |
| AR | corrected | EFA has been **universal since 2025–26**, ~$6,800. | https://dese.ade.arkansas.gov/Offices/office-of-school-choice-and-parent-empowerment/education-freedom-accounts |
| CT | note added | PA 26-37 (2026): "parent-managed learning" from 2027-07-01, annual intent form from 2028–29. | https://www.cga.ct.gov/2026/ACT/PA/PDF/2026PA-00037-R00HB-05468-PA.PDF |
| GA | corrected | Promise Scholarship needs a year in a low-rated zoned public school (or entering K), so current homeschoolers usually don't qualify. | https://www.mygeorgiapromise.org/ |
| ID | corrected | Up to $5,000 ($7,500 disability); apply yearly; capped. A parent's own teaching doesn't count. | https://legislature.idaho.gov/statutesrules/idstat/title63/t63ch30/sect63-3029n/ |
| IA | corrected | Amount added: up to $500 per child. | https://revenue.iowa.gov/taxes/tax-guidance/individual-income-tax/1040-expanded-instructions/tuition-textbook-credit-k-12 |
| IL, MN, OK | confirmed | | tax.illinois.gov; revenue.state.mn.us; oklahoma.gov/tax |
| IN | **new** | Indiana Education Scholarship Account (disability, up to $20,000; can fund home-based education). | https://secure.in.gov/doe/files/2026-Education-Scholarship-Account-FAQ.pdf |
| LA | corrected | **Removed LA GATOR**: LDOE policy bars BESE-approved home study students. Deduction: 50% of expenses, up to $6,000 per child. | https://doe.louisiana.gov/topic-pages/louisiana-school-choice/la-gator/la-gator-policy ; https://www.revenue.louisiana.gov/individuals/general-resources/school-expense-deduction/ |
| MO | corrected | MOScholars: regular home schools don't qualify; Family Paced Education (FPE) schools can. | https://www.treasurer.mo.gov/pdfnew/ParentHandbook.pdf |
| NC | **new** | ESA+ for students with disabilities; registered home schools qualify. | https://k12.ncseaa.edu/media/daub5mzt/esaplus-home-schools_january-2025.pdf |
| NH | **corrected (law)** | RSA 193-A rewritten (2026 ch. 297, eff. 2026-07-01): the declaration is optional, records and evaluation (193-A:6) are repealed, and the subject list is gone. The app now shows tier `none`, no notice, no testing and no portfolio. EFA: ~$4,300–$4,800, capped; joining ends homeschool status (RSA 194-F:2, IX). | https://gc.nh.gov/rsa/html/XV/193-A/193-A-3.htm ; https://gc.nh.gov/rsa/html/XV/194-F/194-F-mrg.htm |
| OH | **new** | Home Education Tax Credit, $250 per student (ORC 5747.72). | https://codes.ohio.gov/ohio-revised-code/section-5747.72 |
| SC | **new** | ESTF (~$7,600): not for Option 1–3 homeschoolers, but a family can teach at home under ESTF instead. | https://ed.sc.gov/newsroom/estf-faq/ |
| TN | **new** | Individualized Education Account (IEP students; usable for independent homeschooling). The EFS excludes independent home schools. | https://www.tn.gov/content/dam/tn/education/esa/School_Choice_Programs_Comparison-2026-27.pdf |
| UT | **corrected (law)** | One-time notification (letter of intent) replaces the notarized affidavit (53G-6-204(3), eff. 2025-05-07). Utah Fits All homeschool award: $4,000 (ages 5–11) or $6,000 (12–18). An appeal is pending at the Utah Supreme Court. | https://le.utah.gov/xcode/Title53F/Chapter6/C53F-6-S402_2026050620260506.html |
| WV | corrected | Hope Scholarship is **universal from 2026–27**, homeschoolers included, ~$5,400. | https://wvtreasury.gov/About/Press-Releases/details/treasurer-pack-celebrates-start-of-hope-scholarship-universal-eligibility |
| WY | **corrected (law)** | Current W.S. 21-4-102 has no annual curriculum submission. The app now shows tier `none` and no notice. Steamboat Legacy: $7,000, paying again after the May 2026 Supreme Court ruling; the lawsuit continues. | https://wyoleg.gov/statutes/compress/title21.pdf ; https://edu.wyoming.gov/esa/ |

### Not added
- **MT:** the special-needs ESA needs prior public school, and its legal status is unclear.
- **ND:** the 2025 ESA bill excludes homeschool.
- **MS:** the 2026 homeschool account bill died.
- **NE:** the program was repealed by referendum in 2024.
- **KY, KS:** nothing found, but not searched deeply.

### Lawyer / team should review (other states)
- **WY:** we couldn't identify which session law removed the annual curriculum submission. Confirm it, and confirm whether districts still expect any notice. Homeschool eligibility for Steamboat Legacy rests on news reports; the WDE page only says "not enrolled in a public school".
- **NH:** how the 2026 rewrite interacts with truancy rules (RSA 189:35-a) and RSA 193:1.
- **UT:** whether the 2026 General Session amended 53G-6-204. We saw only the 2025 version.
- **MO:** whether MOScholars received a 2025 state appropriation.
- **NC:** ESA+ award amounts are unverified.
- **States not re-checked this round** (notice, days and testing details for jurisdictions other than the launch states, NH, UT and WY) are still the original simplified summaries.
