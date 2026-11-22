/**
 * Programs & benefits for the Resources tab: hand-curated, per jurisdiction.
 *
 * Every entry records where it came from, when it was last checked and how
 * often it should be re-checked (see "Keeping information fresh" in
 * docs/ROADMAP.md). Facts that couldn't be confirmed from a primary source
 * carry `confidence: 'low'` and say in `notes` what to check.
 */

export type ResourceKind =
  | 'funding'
  | 'tax'
  | 'access'
  | 'pass'
  | 'program'
  | 'legal'
  | 'testing'
  | 'special_ed'
  | 'dual_enrollment'
  | 'other';

export type Confidence = 'high' | 'medium' | 'low';

/** Whether an independent homeschooler can use it as-is. */
export type HomeschoolFit =
  /** Homeschoolers qualify while staying homeschoolers. */
  | 'eligible'
  /** Using it changes the child's legal status (e.g. enrolls them in a program instead of homeschooling under the statute). */
  | 'changes_status'
  /** Homeschoolers can't use it. */
  | 'not_eligible'
  /** Depends on the district, county, or program. */
  | 'varies';

export interface ResourceDeadline {
  label: string;
  /** A single date (YYYY-MM-DD), e.g. a filing deadline. */
  date?: string;
  /** An application window (YYYY-MM-DD). */
  opens?: string;
  closes?: string;
  /** Repeats every year on roughly the same dates; the dates above are the next known instance. */
  recurring?: 'annual';
  note?: string;
}

export interface ResourceEntry {
  /** Unique, stable, kebab-case, prefixed by jurisdiction (e.g. "us-every-kid-outdoors", "co-..."). */
  id: string;
  title: string;
  kind: ResourceKind;
  /** Plain language, parent-friendly, 1–3 sentences. */
  summary: string;
  whoQualifies: string;
  homeschoolFit: HomeschoolFit;
  /** What it's worth or costs, as a short display string ("Free", "Up to $1,700 credit"). */
  amount: string;
  deadlines: ResourceDeadline[];
  nextStep: { action: string; url: string };
  /** Primary sources first (statute, agency, program site); advocacy summaries last. */
  sources: string[];
  /** YYYY-MM-DD */
  lastChecked: string;
  checkedBy: string;
  /** ISO 8601 duration, e.g. "P1Y", "P6M", "P3M". */
  reviewInterval: string;
  confidence: Confidence;
  /** Program year the facts describe, e.g. "2026–27". */
  programYear?: string;
  /** Uncertainty, caveats, and what to re-check. */
  notes?: string;
}

/** Jurisdictions with curated data: federal plus the launch states. */
export type ResourceJurisdiction = 'US' | 'CO' | 'TX' | 'FL' | 'AZ';
