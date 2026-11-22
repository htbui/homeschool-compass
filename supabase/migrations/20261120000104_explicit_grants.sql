-- Explicit privileges for everything the app reaches through the Data API, so
-- the production project can turn off Supabase's "Automatically expose new
-- tables and functions" (no default grants to anon / authenticated).
--
-- Rules (least privilege; row-level security stays on for every table):
-- * A role gets a table privilege only where a row-level security policy lets
--   it use it: SELECT / INSERT / UPDATE / DELETE exactly as the policies allow.
--   Tables with no policies for a role (read and written through security
--   definer functions) get nothing.
-- * Everything starts from nothing here (REVOKE ALL), so this file is the
--   whole list, the same whether or not new tables were auto-exposed.
-- * service_role gets only what the edge functions use directly
--   (create-checkout); everything else it does goes through functions.
-- * Helper functions that policies, checks and defaults call while a user is
--   the current role get EXECUTE for anon and authenticated explicitly (they
--   had it only through PUBLIC). RPCs the app calls already carry their own
--   explicit grants in earlier migrations; supabase/tests/grants.test.ts
--   checks all of this on a database built from the migrations with default
--   privileges turned off.
-- New tables must add their own grants (the grants test fails until they do).

-- ───────────────────────────── Tables: start from nothing

revoke all on
  public.app_admins, public.bundles, public.community_profiles, public.connections, public.conversation_reads,
  public.conversations, public.coop_class_members, public.coop_class_releases, public.coop_class_removals,
  public.coop_classes, public.coop_members, public.coops, public.coupons, public.creator_follows,
  public.creator_profiles, public.event_rsvps, public.events, public.families, public.family_blocks,
  public.family_invites, public.family_locations, public.family_members, public.family_verifications,
  public.gifts, public.lesson_reports, public.listings, public.messages, public.moderation_events,
  public.order_events, public.package_releases, public.packages, public.page_fetches, public.purchases,
  public.reports, public.review_votes, public.reviews, public.seller_applications, public.workspaces, public.zcta
  from anon, authenticated;
revoke all on sequence public.page_fetches_id_seq from anon, authenticated;

-- ───────────────────────────── Tables: what the policies allow

-- Anyone, signed in or not: the public catalog.
grant select on public.listings, public.reviews, public.bundles, public.creator_profiles to anon, authenticated;

-- Signed in: read and write within their own family / account, as the policies limit.
grant insert, update on public.listings to authenticated;
grant insert, update, delete on public.reviews to authenticated;
grant insert, update, delete on public.bundles to authenticated;
grant insert, update on public.creator_profiles to authenticated;

grant select, insert, update, delete on
  public.community_profiles, public.connections, public.coop_members, public.coops, public.coupons,
  public.event_rsvps, public.events, public.family_locations, public.packages
  to authenticated;
grant select, insert, delete on public.creator_follows, public.family_blocks, public.review_votes to authenticated;
grant select, delete on public.family_invites to authenticated;
grant select on
  public.conversation_reads, public.conversations, public.coop_classes, public.family_members, public.gifts,
  public.messages, public.moderation_events, public.order_events, public.purchases, public.reports,
  public.seller_applications, public.workspaces
  to authenticated;
-- Families rename their family; owner and creation date stay locked.
grant select on public.families to authenticated;
grant update (name) on public.families to authenticated;

-- No direct access (security definer functions only): app_admins, coop_class_members,
-- coop_class_releases, coop_class_removals, family_verifications, lesson_reports,
-- package_releases, page_fetches, zcta.

-- ───────────────────────────── service_role (edge functions)

-- create-checkout looks up the buyer's family and stores the Stripe session on the order.
grant select on public.family_members to service_role;
grant select, update (provider_session) on public.purchases, public.gifts to service_role;

-- ───────────────────────────── Helper functions used inside policies, checks and defaults

grant execute on function
  public.as_uuid(text), public.connection_status(uuid, uuid), public.coop_role(text), public.distance_band(double precision),
  public.email_verified_family(uuid), public.in_conversation(uuid), public.is_family_member(uuid), public.is_verified_family(uuid),
  public.jsonb_number(jsonb), public.listing_photos_ok(text[]), public.listing_progress(jsonb, text), public.looks_like_tax_id(text),
  public.message_limits(), public.my_display_name(), public.my_family_id(), public.owns_listing(uuid, text),
  public.page_fetch_limits(), public.report_auto_hide_threshold(), public.try_uuid(text), public.us_state_codes(),
  public.zip_miles(text, text)
  to anon, authenticated, service_role;
