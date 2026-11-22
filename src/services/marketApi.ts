import type { Listing, Purchase, Review } from '@/lib/market';
import { libraryListings } from '@/lib/library';
import type { Bundle } from '@/lib/pricing';
import type { FundingSource, ID } from '@/lib/types';
import { useAccount } from '@/store/useAccount';
import { useMarket } from '@/store/useMarket';
import { useStore } from '@/store/useStore';

import { friendlyError, supabase } from './cloud';
import { listingPhotoUrl, uploadListingPhotos } from './listingPhotos';

/**
 * Marketplace actions. Without the Freerange service everything stays on the
 * device against the sample catalog. With it, the catalog, reviews, votes,
 * and purchases are shared tables; this family's own listings and reviews are
 * mirrored into the local store so screens read them the same way.
 */

const signedIn = () => !!supabase && !!useAccount.getState().userId;
const familyId = () => useAccount.getState().familyId;

// ───────────────────────────── Row mapping

export type ListingRow = {
  id: string; seller_family: string | null; seller_name: string; seller_kind: Listing['sellerKind']; seller_verified: boolean; title: string; subjects: string[]; grade_min: number; grade_max: number;
  philosophies: string[]; format: Listing['format']; price: number | string; condition: Listing['condition'] | null; description: string; includes: string[]; lessons: number; lessons_per_week: number;
  minutes_per_lesson: number; parent_involvement: Listing['parentInvolvement']; family_style: boolean; lesson_steps: string[]; cover: string; color: string; esa_eligible: boolean;
  rating_avg: number | string; rating_count: number; sample: boolean; status: string; created_at: string;
  creator_user?: string | null; package_id?: string | null; package_version?: number | null; license?: Listing['license'] | null; attribution?: string | null; outline?: Listing['outline'] | null;
  sale_percent?: number | null; sale_ends_at?: string | null;
  esa_states?: string[] | null;
  photos?: string[] | null; pickup_area?: string | null; ships?: boolean | null; pace_known?: boolean | null;
};
type ReviewRow = { id: string; listing_id: string; family_id: string | null; author_name: string; rating: number; title: string; body: string; child_grade: string | null; verified: boolean; helpful: number; sample: boolean; hidden?: boolean; show_progress?: boolean; progress_done?: number | null; progress_total?: number | null; created_at: string };
export type PurchaseRow = {
  id: string; listing_id: string | null; title: string; seller: string; price: number | string; funding_source: FundingSource; status: Purchase['status'] | 'cancelled'; demo: boolean; esa_eligible: boolean; created_at: string;
  list_price?: number | string | null; bundle_id?: string | null; gift_id?: string | null; gift_from?: string | null;
};

export const toListing = (r: ListingRow, fid?: string): Listing => ({
  id: r.id,
  title: r.title,
  seller: r.seller_name,
  sellerKind: r.seller_kind,
  sellerVerified: r.seller_verified,
  subjects: r.subjects as Listing['subjects'],
  gradeMin: r.grade_min,
  gradeMax: r.grade_max,
  philosophies: r.philosophies as Listing['philosophies'],
  format: r.format,
  price: Number(r.price),
  condition: r.condition ?? undefined,
  description: r.description,
  includes: r.includes,
  lessons: r.lessons,
  lessonsPerWeek: r.lessons_per_week,
  minutesPerLesson: r.minutes_per_lesson,
  parentInvolvement: r.parent_involvement,
  familyStyle: r.family_style,
  lessonSteps: r.lesson_steps,
  cover: r.cover,
  color: r.color,
  esaEligible: r.esa_eligible,
  esaStates: r.esa_states?.length ? r.esa_states : undefined,
  ratingAvg: Number(r.rating_avg),
  ratingCount: r.rating_count,
  createdAt: r.created_at,
  sample: r.sample || undefined,
  creatorId: r.creator_user ?? undefined,
  mine: (!!fid && r.seller_family === fid) || (!!r.creator_user && r.creator_user === useAccount.getState().userId) ? true : undefined,
  packageId: r.package_id ?? undefined,
  packageVersion: r.package_version ?? undefined,
  license: r.license ?? undefined,
  attribution: r.attribution ?? undefined,
  outline: r.outline ?? undefined,
  suspended: r.status === 'suspended' || undefined,
  salePercent: r.sale_percent ?? undefined,
  saleEndsAt: r.sale_ends_at ?? undefined,
  photos: r.photos?.length ? r.photos.map(listingPhotoUrl) : undefined,
  pickupArea: r.pickup_area ?? undefined,
  ships: r.ships || undefined,
  paceUnknown: r.pace_known === false || undefined,
});

const fromListing = (l: Listing, fid: string, photos: string[]) => ({
  id: l.id,
  seller_family: fid,
  seller_name: l.seller,
  seller_kind: 'family' as const,
  title: l.title,
  subjects: l.subjects,
  grade_min: l.gradeMin,
  grade_max: l.gradeMax,
  philosophies: l.philosophies,
  format: l.format,
  price: l.price,
  condition: l.condition ?? null,
  description: l.description,
  includes: l.includes,
  lessons: l.lessons,
  lessons_per_week: l.lessonsPerWeek,
  minutes_per_lesson: l.minutesPerLesson,
  parent_involvement: l.parentInvolvement,
  family_style: l.familyStyle,
  lesson_steps: l.lessonSteps,
  cover: l.cover,
  color: l.color,
  photos,
  pickup_area: l.pickupArea?.trim() || null,
  ships: !!l.ships,
  pace_known: !l.paceUnknown,
});

const toReview = (r: ReviewRow, fid?: string): Review => ({
  id: r.id,
  listingId: r.listing_id,
  author: r.author_name,
  rating: r.rating as Review['rating'],
  title: r.title,
  body: r.body,
  childGrade: r.child_grade ?? undefined,
  createdAt: r.created_at,
  verified: r.verified,
  helpful: r.helpful,
  sample: r.sample || undefined,
  mine: !!fid && r.family_id === fid ? true : undefined,
  hidden: r.hidden || undefined,
  progress: r.progress_done != null && r.progress_total ? { done: r.progress_done, total: r.progress_total } : undefined,
  showProgress: r.show_progress ?? true,
});

export const toPurchase = (r: PurchaseRow): Purchase => {
  // A gift's row carries what the giver paid (for the creator's sales); this family paid nothing.
  const gift = !!r.gift_id;
  const listPrice = r.list_price == null ? undefined : Number(r.list_price);
  return {
    id: r.id,
    listingId: r.listing_id ?? '',
    title: r.title,
    seller: r.seller,
    price: gift ? 0 : Number(r.price),
    fundingSource: r.funding_source,
    purchasedAt: r.created_at,
    status: gift ? 'free' : r.status === 'cancelled' ? 'pending' : r.status,
    demo: r.demo || undefined,
    esaEligible: r.esa_eligible,
    listPrice: !gift && listPrice !== undefined && listPrice > Number(r.price) ? listPrice : undefined,
    bundleId: r.bundle_id ?? undefined,
    giftFrom: gift ? (r.gift_from ?? 'another family') : undefined,
  };
};

export type BundleRow = {
  id: string; creator_user: string; seller_name: string; title: string; description: string; listing_ids: string[]; price: number | string; cover: string; color: string;
  status: Bundle['status']; created_at: string;
};

export const toBundle = (r: BundleRow): Bundle => ({
  id: r.id,
  title: r.title,
  description: r.description,
  seller: r.seller_name,
  creatorUser: r.creator_user,
  listingIds: r.listing_ids,
  price: Number(r.price),
  cover: r.cover,
  color: r.color,
  status: r.status,
  createdAt: r.created_at,
  mine: r.creator_user === useAccount.getState().userId || undefined,
});

// ───────────────────────────── Catalog

/** Creators' live bundles. (Bundles made without an account are read straight from Studio.) */
export async function refreshBundles(): Promise<void> {
  if (!supabase) return;
  const { data, error } = await supabase.from('bundles').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(500);
  if (!error) useMarket.getState().setBundles((data as BundleRow[]).map(toBundle));
}

/** Load the catalog (and, when signed in, this family's purchases, listings, reviews, votes). */
export async function refreshMarketplace(): Promise<void> {
  if (!supabase) {
    useMarket.getState().setCatalog({ listings: libraryListings(), reviews: [], source: 'sample' });
    return;
  }
  const market = useMarket.getState();
  market.setStatus({ loading: true });
  try {
    const fid = familyId();
    const { data, error } = await supabase.from('listings').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(1000);
    if (error) throw error;
    const listings = (data as ListingRow[]).map((r) => toListing(r, fid));
    // Keep reviews already loaded for listing pages; they refresh per listing.
    const kept = useMarket.getState();
    market.setCatalog({ listings, reviews: kept.source === 'cloud' ? kept.reviews : [], source: 'cloud' });
    await refreshBundles();
    if (signedIn() && fid) await refreshMine(fid);
    if (signedIn()) await refreshFollows();
  } catch (e) {
    market.setStatus({ loading: false, error: friendlyError(e) });
  }
}

async function refreshMine(fid: string) {
  if (!supabase) return;
  const [mine, reviews, votes] = await Promise.all([
    supabase.from('listings').select('*').eq('seller_family', fid).in('status', ['active', 'suspended']),
    supabase.from('reviews').select('*').eq('family_id', fid),
    supabase.from('review_votes').select('review_id'),
  ]);
  useStore.setState({
    myListings: ((mine.data ?? []) as ListingRow[]).map((r) => toListing(r, fid)),
    myReviews: ((reviews.data ?? []) as ReviewRow[]).map((r) => toReview(r, fid)),
    helpfulVotes: ((votes.data ?? []) as { review_id: string }[]).map((v) => v.review_id),
  });
  await refreshPurchases();
}

/** Bring down the account's followed creators (they replace this device's). */
export async function refreshFollows(): Promise<void> {
  if (!signedIn()) return;
  const { data, error } = await supabase!.from('creator_follows').select('creator_user');
  if (error) return;
  useStore.setState({ followedCreators: ((data ?? []) as { creator_user: string }[]).map((r) => r.creator_user) });
}

/** Reviews for one listing (loaded when its page opens). */
export async function loadReviews(listingId: string): Promise<void> {
  if (!supabase || useMarket.getState().source !== 'cloud') return;
  const { data, error } = await supabase.from('reviews').select('*').eq('listing_id', listingId).order('created_at', { ascending: false }).limit(500);
  if (error) return;
  const fid = familyId();
  const fresh = (data as ReviewRow[]).map((r) => toReview(r, fid));
  const market = useMarket.getState();
  market.setCatalog({ listings: market.listings, reviews: [...market.reviews.filter((r) => r.listingId !== listingId), ...fresh], source: 'cloud' });
}

async function refreshListing(listingId: string) {
  if (!supabase) return;
  const { data } = await supabase.from('listings').select('*').eq('id', listingId).maybeSingle();
  const market = useMarket.getState();
  if (data) {
    const l = toListing(data as ListingRow, familyId());
    market.setCatalog({ listings: market.listings.some((x) => x.id === l.id) ? market.listings.map((x) => (x.id === l.id ? l : x)) : [l, ...market.listings], reviews: market.reviews, source: market.source });
  }
  await loadReviews(listingId);
}

/** Sync purchases from the server: new ones are recorded locally (and land in expenses). */
export async function refreshPurchases(): Promise<Purchase[]> {
  if (!supabase || !signedIn()) return [];
  const { data, error } = await supabase.from('purchases').select('*').in('status', ['paid', 'free']).order('created_at', { ascending: false });
  if (error) return [];
  const store = useStore.getState();
  const fresh = (data as PurchaseRow[]).map(toPurchase);
  for (const p of fresh) {
    const have = store.purchases.find((x) => x.id === p.id);
    if (!have) store.recordPurchase(p);
  }
  return fresh;
}

// ───────────────────────────── Writes

function requireCloud(): string {
  if (!supabase || !signedIn()) throw new Error('Sign in to do this in the live marketplace.');
  const fid = familyId();
  if (!fid) throw new Error('Finish setting up your family first.');
  return fid;
}

const live = () => !!supabase && useMarket.getState().source === 'cloud';

export async function submitReview(r: Review): Promise<void> {
  if (!live()) {
    useStore.getState().upsertMyReview(r);
    return;
  }
  const fid = requireCloud();
  const { data, error } = await supabase!
    .from('reviews')
    .upsert({ listing_id: r.listingId, family_id: fid, author_name: r.author, rating: r.rating, title: r.title, body: r.body, child_grade: r.childGrade ?? null, show_progress: r.showProgress !== false }, { onConflict: 'listing_id,family_id' })
    .select()
    .single();
  if (error) throw new Error(friendlyError(error));
  const saved = toReview(data as ReviewRow, fid);
  useStore.setState((s) => ({ myReviews: [saved, ...s.myReviews.filter((x) => x.listingId !== saved.listingId)] }));
  await refreshListing(r.listingId);
}

export async function deleteReview(id: string): Promise<void> {
  if (!live()) {
    useStore.getState().removeMyReview(id);
    return;
  }
  requireCloud();
  const listingId = useStore.getState().myReviews.find((r) => r.id === id)?.listingId;
  const { error } = await supabase!.from('reviews').delete().eq('id', id);
  if (error) throw new Error(friendlyError(error));
  useStore.getState().removeMyReview(id);
  const market = useMarket.getState();
  market.setCatalog({ listings: market.listings, reviews: market.reviews.filter((r) => r.id !== id), source: market.source });
  if (listingId) await refreshListing(listingId);
}

export async function saveListing(l: Listing): Promise<void> {
  if (!live()) {
    useStore.getState().upsertMyListing(l);
    return;
  }
  const fid = requireCloud();
  const exists = useStore.getState().myListings.some((x) => x.id === l.id);
  const row = fromListing(l, fid, await uploadListingPhotos(fid, l.photos ?? []));
  const q = exists ? supabase!.from('listings').update(row).eq('id', l.id) : supabase!.from('listings').insert({ ...row, id: undefined });
  const { data, error } = await q.select().single();
  if (error) throw new Error(friendlyError(error));
  const saved = toListing(data as ListingRow, fid);
  useStore.getState().upsertMyListing(saved);
  const market = useMarket.getState();
  market.setCatalog({ listings: [saved, ...market.listings.filter((x) => x.id !== saved.id)], reviews: market.reviews, source: market.source });
}

export async function deleteListing(id: string): Promise<void> {
  if (!live()) {
    useStore.getState().removeMyListing(id);
    return;
  }
  requireCloud();
  const { error } = await supabase!.from('listings').update({ status: 'removed' }).eq('id', id);
  if (error) throw new Error(friendlyError(error));
  useStore.getState().removeMyListing(id);
  const market = useMarket.getState();
  market.setCatalog({ listings: market.listings.filter((x) => x.id !== id), reviews: market.reviews, source: market.source });
}

export async function voteHelpful(reviewId: string): Promise<void> {
  if (!live()) {
    useStore.getState().toggleHelpful(reviewId);
    return;
  }
  requireCloud();
  const voted = useStore.getState().helpfulVotes.includes(reviewId);
  const { error } = voted ? await supabase!.from('review_votes').delete().eq('review_id', reviewId) : await supabase!.from('review_votes').insert({ review_id: reviewId });
  if (error) throw new Error(friendlyError(error));
  useStore.getState().toggleHelpful(reviewId);
  const listingId = useMarket.getState().reviews.find((r) => r.id === reviewId)?.listingId;
  if (listingId) await loadReviews(listingId);
}

/** Kept for screens that refresh the catalog explicitly (e.g. pull to refresh). */
export const refreshCatalog = refreshMarketplace;

// ───────────────────────────── Reports and moderation

export type ReportReason = 'copyright' | 'inappropriate' | 'spam' | 'misleading' | 'personal_info' | 'other';
export type ReportTarget = { kind: 'listing' | 'review' | 'message' | 'family' | 'program'; id: ID };

/** Send a report to the moderators. Returns whether it's now hidden (several people reported it). */
export async function reportContent(target: ReportTarget, reason: ReportReason, details: string, contact?: string): Promise<{ hidden: boolean }> {
  if (!signedIn()) throw new Error('Sign in (Settings → Account & sync) to send a report.');
  const { data, error } = await supabase!.rpc('report_content', { kind: target.kind, target: target.id, why: reason, info: details.trim(), reach: contact?.trim() || null });
  if (error) throw new Error(friendlyError(error));
  return data as { hidden: boolean };
}

export async function isModerator(): Promise<boolean> {
  if (!signedIn()) return false;
  const { data } = await supabase!.rpc('is_admin');
  return data === true;
}

export interface QueueItem {
  kind: ReportTarget['kind'];
  id: ID;
  listingId?: ID;
  title: string;
  excerpt: string;
  owner: string;
  /** Listing status, or "hidden"/"visible" for a review. */
  state: string;
  reasons: ReportReason[];
  count: number;
  latest: string;
  reports: { reason: ReportReason; details: string; contact: string | null; at: string }[];
}

export async function moderationQueue(): Promise<QueueItem[]> {
  const { data, error } = await supabase!.rpc('moderation_queue');
  if (error) throw new Error(friendlyError(error));
  return (
    data as { target_kind: QueueItem['kind']; target_id: string; listing_id: string | null; title: string; excerpt: string; owner: string; state: string; reasons: ReportReason[]; report_count: number; latest: string; reports: QueueItem['reports'] }[]
  ).map((r) => ({ kind: r.target_kind, id: r.target_id, listingId: r.listing_id ?? undefined, title: r.title, excerpt: r.excerpt, owner: r.owner, state: r.state, reasons: r.reasons, count: Number(r.report_count), latest: r.latest, reports: r.reports }));
}

export async function moderate(target: ReportTarget, action: 'hide' | 'restore' | 'dismiss', note?: string): Promise<void> {
  const { error } = await supabase!.rpc('moderate', { kind: target.kind, target: target.id, action, note: note?.trim() || null });
  if (error) throw new Error(friendlyError(error));
}
