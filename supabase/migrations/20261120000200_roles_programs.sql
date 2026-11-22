-- Freerange roles, organizers, programs, and organizer credentials.
--
-- Roles: one account (one identity) can be a family, a curriculum creator, an
-- event organizer, or any mix. People pick roles at sign-up (sent as
-- `roles` in the sign-up metadata) and change them later in Settings
-- (set_my_roles()). Existing accounts start as families, plus creators if
-- they already have a creator profile. A role only opens an area of the app;
-- what each area can do is still checked on its own (e.g. a program is
-- public only once its organizer has finished the Basic tier and a moderator
-- approved their first listings).
--
-- Organizers: a profile with a public face (name, bio, meeting place or
-- service area) and private details (phone, agreements). The Basic tier is
-- required to list publicly: a confirmed email, a real or organization name,
-- a phone number, a public meeting place or service area, and agreeing to the
-- current organizer code of conduct and child-safety policy.
--
-- Programs: what organizers (and, later, families) list for the Resources
-- tab. Data model, for the Resources tab:
--   programs.id               uuid
--   programs.lister_kind      'organizer' | 'family'   (family-made entries come later)
--   programs.created_by       auth user who made it
--   programs.organizer_id     organizer_profiles.user_id (lister_kind = 'organizer')
--   programs.family_id        families.id                (lister_kind = 'family')
--   programs.title / description
--   programs.age_min / age_max                 ages in years (age_max null = and up)
--   programs.schedule         jsonb, one of:
--        {"kind":"weekly","days":[1,3],"start":"09:30","end":"11:00","startsOn":"2026-12-01","endsOn":"2027-05-01","every":1,"notes":""}
--        {"kind":"once","date":"2026-12-05","start":"10:00","end":"12:00","notes":""}
--        {"kind":"flexible","notes":"By appointment, weekday afternoons"}
--      days are 0 = Sunday … 6 = Saturday; every = repeat every N weeks (1–4).
--   programs.location_kind    'public_place' | 'service_area'
--   programs.location_name / location_address (public place) or service_area (text),
--   programs.city / state_code / zip           for "near you" filtering
--   programs.cost_cents + cost_unit ('free','per_session','per_week','per_month','per_term','total') + cost_notes
--   programs.signup_mode      'external_link' (signup_url required) | 'in_app' (stored now; in-app sign-up comes later)
--   programs.subject_split    jsonb [{"subject":"science","percent":50},{"subject":"pe","percent":50}] (sums to 100, or empty)
--   programs.status           'draft' | 'pending_review' | 'published' | 'paused' | 'declined' | 'removed'
--   programs.last_confirmed_at  the organizer last saved or confirmed it ("still happening")
--   programs.approved_at / reviewed_at / reviewed_by / review_note   moderation
-- Anyone (signed in or not) reads published programs whose organizer still
-- holds the organizer role and the Basic tier; browse_programs() adds the
-- organizer's name and badges.
--
-- Credentials: organizers upload proof of a background check, child-safety
-- training (e.g. SafeSport), CPR/first aid, or liability insurance, with an
-- expiry date. Files go to the private `organizer-credentials` bucket (only
-- the organizer and moderators can read them). A moderator approves each one;
-- the badge shows until the expiry date, then drops off by itself.
--
-- ID verification through a vendor and "the account owner pays for their
-- own check" are NOT built: see record_organizer_vendor_verification() below.

-- ───────────────────────────── Roles

create table public.account_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('family', 'creator', 'organizer')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.account_roles enable row level security;
revoke all on public.account_roles from anon, authenticated;
create policy "people see their own roles" on public.account_roles
  for select to authenticated using (user_id = auth.uid());
grant select on public.account_roles to authenticated;
-- Written only through set_my_roles() and the triggers below.

create or replace function public.has_role(uid uuid, r text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.account_roles where user_id = uid and role = r);
$$;
revoke all on function public.has_role(uuid, text) from public, anon;
grant execute on function public.has_role(uuid, text) to authenticated;

-- The signed-in account's roles, always in the same order.
create or replace function public.my_roles()
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(role order by array_position(array['family', 'creator', 'organizer'], role)), '{}')
    from public.account_roles where user_id = auth.uid();
$$;
revoke all on function public.my_roles() from public, anon;
grant execute on function public.my_roles() to authenticated;

-- Replace the signed-in account's roles (Settings). Keeps at least one. Data
-- made under a role stays when the role is dropped; it just isn't shown (and
-- an organizer's programs stop being public).
create or replace function public.set_my_roles(roles text[])
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  wanted text[] := coalesce((select array_agg(distinct lower(btrim(x))) from unnest(roles) x where btrim(coalesce(x, '')) <> ''), '{}');
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not (wanted <@ array['family', 'creator', 'organizer']) then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if cardinality(wanted) = 0 then
    raise exception 'Keep at least one role' using errcode = '22023';
  end if;
  delete from public.account_roles a where a.user_id = uid and not (a.role = any (wanted));
  insert into public.account_roles (user_id, role) select uid, r from unnest(wanted) r on conflict do nothing;
  return public.my_roles();
end;
$$;
revoke all on function public.set_my_roles(text[]) from public, anon;
grant execute on function public.set_my_roles(text[]) to authenticated;

-- New accounts: the roles picked on the sign-up form (user metadata `roles`),
-- or family when none were sent (older app versions, tests).
create or replace function public.auth_users_roles()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb) -> 'roles';
begin
  if jsonb_typeof(meta) = 'array' then
    insert into public.account_roles (user_id, role)
    select distinct new.id, x from jsonb_array_elements_text(meta) x where x in ('family', 'creator', 'organizer')
    on conflict do nothing;
  end if;
  if not exists (select 1 from public.account_roles where user_id = new.id) then
    insert into public.account_roles (user_id, role) values (new.id, 'family') on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.auth_users_roles() from public, anon, authenticated;
create trigger auth_users_roles after insert on auth.users
  for each row execute function public.auth_users_roles();

-- Setting up a creator profile (Studio) makes the account a creator.
create or replace function public.creator_profiles_role()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.account_roles (user_id, role) values (new.user_id, 'creator') on conflict do nothing;
  return null;
end;
$$;
revoke all on function public.creator_profiles_role() from public, anon, authenticated;
create trigger creator_profiles_role after insert on public.creator_profiles
  for each row execute function public.creator_profiles_role();

-- Existing accounts: family, plus creator when they already have a creator profile.
insert into public.account_roles (user_id, role) select id, 'family' from auth.users on conflict do nothing;
insert into public.account_roles (user_id, role) select user_id, 'creator' from public.creator_profiles on conflict do nothing;

-- ───────────────────────────── Organizer profiles

-- Bump when the policy text changes (mirrors POLICY_VERSION in src/lib/organizer.ts);
-- organizers then agree again before new listings go public.
create or replace function public.organizer_policy_version()
returns text
language sql immutable
as $$ select 'draft-2026-11-20' $$;

create table public.organizer_profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- A real name or an organization's name (shown publicly).
  display_name text not null check (char_length(display_name) between 2 and 80),
  name_kind text not null default 'person' check (name_kind in ('person', 'organization')),
  bio text not null default '' check (char_length(bio) <= 1000),
  website text check (website is null or (website ~* '^https?://' and char_length(website) <= 500)),
  -- Private: moderators and the organizer only.
  phone text not null check (phone ~ '^\+?[0-9 ().-]{7,24}$'),
  place_kind text not null check (place_kind in ('public_place', 'service_area')),
  place_name text not null default '' check (char_length(place_name) <= 120),
  place_address text not null default '' check (char_length(place_address) <= 200),
  service_area text not null default '' check (char_length(service_area) <= 200),
  city text not null default '' check (char_length(city) <= 80),
  state_code text check (state_code is null or state_code = any (public.us_state_codes())),
  zip text check (zip is null or zip ~ '^\d{5}$'),
  -- Agreements (private): which version, and when.
  conduct_version text,
  conduct_agreed_at timestamptz,
  safety_version text,
  safety_agreed_at timestamptz,
  -- Filled in by an ID vendor's webhook later (see record_organizer_vendor_verification()).
  id_verified_at timestamptz,
  id_vendor text check (id_vendor is null or char_length(id_vendor) <= 40),
  id_vendor_ref text check (id_vendor_ref is null or char_length(id_vendor_ref) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((place_kind = 'public_place' and place_name <> '') or (place_kind = 'service_area' and service_area <> ''))
);
alter table public.organizer_profiles enable row level security;
revoke all on public.organizer_profiles from anon, authenticated;
-- The public face of an organizer page. Phone, agreements and vendor details
-- aren't granted; the organizer reads them through my_organizer_profile().
create policy "anyone reads organizer pages" on public.organizer_profiles
  for select to anon, authenticated using (true);
grant select (user_id, display_name, name_kind, bio, website, place_kind, place_name, place_address, service_area, city, state_code, zip, created_at)
  on public.organizer_profiles to anon, authenticated;
-- Written only through save_organizer_profile().

-- Basic tier: confirmed email, a name, a phone, a place or service area, and the current agreements.
create or replace function public.organizer_basics_complete(uid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organizer_profiles p join auth.users u on u.id = p.user_id
     where p.user_id = uid and u.email_confirmed_at is not null
       and p.conduct_version = public.organizer_policy_version()
       and p.safety_version = public.organizer_policy_version()
  );
$$;
revoke all on function public.organizer_basics_complete(uuid) from public;
grant execute on function public.organizer_basics_complete(uuid) to anon, authenticated;

create or replace function public.my_organizer_profile()
returns setof public.organizer_profiles
language sql stable security definer set search_path = ''
as $$
  select * from public.organizer_profiles where user_id = auth.uid();
$$;
revoke all on function public.my_organizer_profile() from public, anon;
grant execute on function public.my_organizer_profile() to authenticated;

-- Create or update the signed-in organizer's profile (onboarding and edits).
create or replace function public.save_organizer_profile(details jsonb)
returns public.organizer_profiles
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  cur public.organizer_profiles;
  p public.organizer_profiles;
  v_name text := btrim(coalesce(details ->> 'displayName', ''));
  v_kind text := coalesce(details ->> 'nameKind', 'person');
  v_phone text := btrim(coalesce(details ->> 'phone', ''));
  v_place_kind text := coalesce(details ->> 'placeKind', '');
  v_place_name text := btrim(coalesce(details ->> 'placeName', ''));
  v_place_address text := btrim(coalesce(details ->> 'placeAddress', ''));
  v_area text := btrim(coalesce(details ->> 'serviceArea', ''));
  v_site text := nullif(btrim(coalesce(details ->> 'website', '')), '');
  v_state text := nullif(upper(btrim(coalesce(details ->> 'stateCode', ''))), '');
  v_zip text := nullif(btrim(coalesce(details ->> 'zip', '')), '');
  agree_conduct boolean := coalesce((details ->> 'agreeConduct')::boolean, false);
  agree_safety boolean := coalesce((details ->> 'agreeSafety')::boolean, false);
  ver text := public.organizer_policy_version();
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not public.has_role(uid, 'organizer') then
    raise exception 'Add the organizer role first (Settings → Your roles)' using errcode = '42501';
  end if;
  if char_length(v_name) < 2 then
    raise exception 'Add your name or your organization''s name' using errcode = '22023';
  end if;
  if v_kind not in ('person', 'organization') then
    raise exception 'Unknown name type' using errcode = '22023';
  end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 10 and 15 or v_phone !~ '^\+?[0-9 ().-]{7,24}$' then
    raise exception 'Add a phone number, with area code' using errcode = '22023';
  end if;
  if v_place_kind = 'public_place' then
    if char_length(v_place_name) < 2 then
      raise exception 'Add the public place where you meet, like a park or library' using errcode = '22023';
    end if;
  elsif v_place_kind = 'service_area' then
    if char_length(v_area) < 2 then
      raise exception 'Describe the area you serve, like “Denver metro”' using errcode = '22023';
    end if;
  else
    raise exception 'Choose a public meeting place or a service area' using errcode = '22023';
  end if;
  if v_site is not null and v_site !~* '^https?://' then
    raise exception 'Enter a web address, like https://example.com' using errcode = '22023';
  end if;
  if v_zip is not null and v_zip !~ '^\d{5}$' then
    raise exception 'ZIP codes have 5 digits' using errcode = '22023';
  end if;
  if v_state is not null and not (v_state = any (public.us_state_codes())) then
    raise exception 'Unknown state' using errcode = '22023';
  end if;
  select * into cur from public.organizer_profiles where user_id = uid;
  if not (agree_conduct or coalesce(cur.conduct_version, '') = ver) or not (agree_safety or coalesce(cur.safety_version, '') = ver) then
    raise exception 'Agree to the organizer code of conduct and the child-safety policy' using errcode = '22023';
  end if;

  insert into public.organizer_profiles as o (user_id, display_name, name_kind, bio, website, phone, place_kind, place_name, place_address, service_area, city, state_code, zip,
                                              conduct_version, conduct_agreed_at, safety_version, safety_agreed_at)
  values (uid, left(v_name, 80), v_kind, left(btrim(coalesce(details ->> 'bio', '')), 1000), v_site, v_phone, v_place_kind,
          case when v_place_kind = 'public_place' then left(v_place_name, 120) else '' end,
          case when v_place_kind = 'public_place' then left(v_place_address, 200) else '' end,
          case when v_place_kind = 'service_area' then left(v_area, 200) else '' end,
          left(btrim(coalesce(details ->> 'city', '')), 80), v_state, v_zip,
          ver, case when agree_conduct then now() end, ver, case when agree_safety then now() end)
  on conflict (user_id) do update
    set display_name = excluded.display_name, name_kind = excluded.name_kind, bio = excluded.bio, website = excluded.website, phone = excluded.phone,
        place_kind = excluded.place_kind, place_name = excluded.place_name, place_address = excluded.place_address, service_area = excluded.service_area,
        city = excluded.city, state_code = excluded.state_code, zip = excluded.zip,
        conduct_version = ver, conduct_agreed_at = case when agree_conduct then now() else o.conduct_agreed_at end,
        safety_version = ver, safety_agreed_at = case when agree_safety then now() else o.safety_agreed_at end,
        updated_at = now()
  returning * into p;
  return p;
end;
$$;
revoke all on function public.save_organizer_profile(jsonb) from public, anon;
grant execute on function public.save_organizer_profile(jsonb) to authenticated;

-- ───────────────────────────── Credentials (child-safety badges)

create table public.organizer_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.organizer_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('background_check', 'safesport', 'cpr_first_aid', 'insurance')),
  -- Who issued it (e.g. "Sterling Volunteers", "U.S. Center for SafeSport", "Red Cross", the insurer).
  issuer text not null check (char_length(issuer) between 2 and 120),
  issued_on date,
  expires_on date not null,
  -- Object path in the private organizer-credentials bucket: "<user id>/<file>".
  file_path text not null check (char_length(file_path) <= 300),
  file_name text not null default '' check (char_length(file_name) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn', 'revoked')),
  decision_note text check (decision_note is null or char_length(decision_note) <= 500),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (file_path like user_id::text || '/%'),
  check (issued_on is null or issued_on <= expires_on)
);
create index organizer_credentials_user_idx on public.organizer_credentials (user_id, kind, created_at desc);
create index organizer_credentials_queue_idx on public.organizer_credentials (status, created_at);
alter table public.organizer_credentials enable row level security;
revoke all on public.organizer_credentials from anon, authenticated;
create policy "organizers see their credentials" on public.organizer_credentials
  for select to authenticated using (user_id = auth.uid());
grant select on public.organizer_credentials to authenticated;
-- Written only through the functions below.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('organizer-credentials', 'organizer-credentials', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- Organizers upload into their own folder; they and moderators can read; nobody overwrites.
-- (Dropped first so the migration also applies over a database that already has them.)
drop policy if exists "organizers upload credentials" on storage.objects;
drop policy if exists "organizers and moderators read credentials" on storage.objects;
drop policy if exists "organizers delete their credential files" on storage.objects;
create policy "organizers upload credentials" on storage.objects
  for insert to authenticated with check (bucket_id = 'organizer-credentials' and (storage.foldername(name))[1] = auth.uid()::text and public.has_role(auth.uid(), 'organizer'));
create policy "organizers and moderators read credentials" on storage.objects
  for select to authenticated using (bucket_id = 'organizer-credentials' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy "organizers delete their credential files" on storage.objects
  for delete to authenticated using (bucket_id = 'organizer-credentials' and (storage.foldername(name))[1] = auth.uid()::text);

-- "Today" for expiry dates: the calendar date in the last US time zone (Hawaii), so a
-- credential counts through its whole expiry date wherever the organizer is (the
-- server's current_date is UTC, already tomorrow on a US evening).
create or replace function public.us_today()
returns date
language sql stable
as $$ select (now() at time zone 'Pacific/Honolulu')::date $$;

-- Badges an organizer has right now, each naming exactly what was checked:
--   email_confirmed, organizer_basics, id_verified (vendor, later),
--   background_check, safesport, cpr_first_aid, insurance (approved and not expired).
create or replace function public.organizer_badges(uid uuid)
returns text[]
language sql stable security definer set search_path = ''
as $$
  select array_remove(array[
    case when exists (select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null) then 'email_confirmed' end,
    case when public.organizer_basics_complete(uid) then 'organizer_basics' end,
    case when exists (select 1 from public.organizer_profiles p where p.user_id = uid and p.id_verified_at is not null) then 'id_verified' end
  ], null) || coalesce((
    select array_agg(k order by array_position(array['background_check', 'safesport', 'cpr_first_aid', 'insurance'], k))
      from (select distinct c.kind k from public.organizer_credentials c
             where c.user_id = uid and c.status = 'approved' and c.expires_on >= public.us_today()) x
  ), '{}');
$$;
revoke all on function public.organizer_badges(uuid) from public;
grant execute on function public.organizer_badges(uuid) to anon, authenticated;

create or replace function public.submit_credential(kind text, issuer text, issued_on date, expires_on date, file_path text, file_name text default '')
returns public.organizer_credentials
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  c public.organizer_credentials;
begin
  if uid is null or not public.has_role(uid, 'organizer') then
    raise exception 'Organizers only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizer_profiles where user_id = uid) then
    raise exception 'Set up your organizer profile first' using errcode = '22023';
  end if;
  if kind not in ('background_check', 'safesport', 'cpr_first_aid', 'insurance') then
    raise exception 'Unknown credential' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(issuer, ''))) < 2 then
    raise exception 'Add who issued it' using errcode = '22023';
  end if;
  if expires_on is null or expires_on <= public.us_today() then
    raise exception 'Add an expiry date in the future' using errcode = '22023';
  end if;
  if issued_on is not null and (issued_on > current_date or issued_on > expires_on) then
    raise exception 'The issue date can''t be in the future' using errcode = '22023';
  end if;
  if file_path is null or split_part(file_path, '/', 1) <> uid::text
     or not exists (select 1 from storage.objects o where o.bucket_id = 'organizer-credentials' and o.name = submit_credential.file_path) then
    raise exception 'Upload the document first' using errcode = '22023';
  end if;
  -- A newer upload replaces one still waiting for review.
  update public.organizer_credentials x set status = 'withdrawn' where x.user_id = uid and x.kind = submit_credential.kind and x.status = 'pending';
  insert into public.organizer_credentials (user_id, kind, issuer, issued_on, expires_on, file_path, file_name)
  values (uid, kind, left(btrim(issuer), 120), issued_on, expires_on, file_path, left(coalesce(file_name, ''), 200))
  returning * into c;
  return c;
end;
$$;
revoke all on function public.submit_credential(text, text, date, date, text, text) from public, anon;
grant execute on function public.submit_credential(text, text, date, date, text, text) to authenticated;

create or replace function public.withdraw_credential(cred uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.organizer_credentials set status = 'withdrawn' where id = cred and user_id = auth.uid() and status in ('pending', 'approved');
$$;
revoke all on function public.withdraw_credential(uuid) from public, anon;
grant execute on function public.withdraw_credential(uuid) to authenticated;

create or replace function public.credential_queue()
returns table (id uuid, user_id uuid, kind text, issuer text, issued_on date, expires_on date, file_path text, file_name text, created_at timestamptz,
               display_name text, name_kind text, phone text, email text, badges text[])
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  return query
  select c.id, c.user_id, c.kind, c.issuer, c.issued_on, c.expires_on, c.file_path, c.file_name, c.created_at,
         p.display_name, p.name_kind, p.phone, u.email::text, public.organizer_badges(c.user_id)
    from public.organizer_credentials c
    join public.organizer_profiles p on p.user_id = c.user_id
    join auth.users u on u.id = c.user_id
   where c.status = 'pending'
   order by c.created_at;
end;
$$;
revoke all on function public.credential_queue() from public, anon;
grant execute on function public.credential_queue() to authenticated;

create or replace function public.decide_credential(cred uuid, decision text, note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  c public.organizer_credentials;
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  if decision not in ('approve', 'decline', 'revoke') then
    raise exception 'Unknown decision' using errcode = '22023';
  end if;
  select * into c from public.organizer_credentials where id = cred for update;
  if not found or (decision in ('approve', 'decline') and c.status <> 'pending') or (decision = 'revoke' and c.status <> 'approved') then
    raise exception 'That credential was already decided' using errcode = 'P0002';
  end if;
  update public.organizer_credentials
     set status = case decision when 'approve' then 'approved' when 'decline' then 'declined' else 'revoked' end,
         decision_note = nullif(left(btrim(coalesce(note, '')), 500), ''), decided_by = auth.uid(), decided_at = now()
   where id = cred;
end;
$$;
revoke all on function public.decide_credential(uuid, text, text) from public, anon;
grant execute on function public.decide_credential(uuid, text, text) to authenticated;

-- ───────────────────────────── ID verification (stub)

-- TODO(ID vendor): "Identity verified" for organizers (tier 2), paid for by
-- the account owner. Not built: it needs a vendor account (e.g. Stripe
-- Identity, Persona or Veriff) and a decision on the fee. To plug it in:
--   1. A `create-organizer-id-check` edge function: charge the organizer
--      through the existing create-checkout flow (kind 'verification', the fee
--      shown upfront, a vendor error retried for free), then start a vendor
--      session for the signed-in user and return its URL.
--   2. The vendor's webhook (service role) calls this function with the
--      result. ID images stay with the vendor; Freerange keeps only the
--      result, the vendor's reference, and the date.
--   3. Turn on VENDOR_ORGANIZER_ID_CHECK in src/services/organizerApi.ts.
-- Families use record_vendor_verification() (20261114000002_messages.sql) the same way.
create or replace function public.record_organizer_vendor_verification(uid uuid, vendor text, ref text, passed boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.organizer_profiles
     set id_verified_at = case when passed then now() end, id_vendor = left(vendor, 40), id_vendor_ref = left(ref, 200), updated_at = now()
   where user_id = uid;
end;
$$;
revoke all on function public.record_organizer_vendor_verification(uuid, text, text, boolean) from public, anon, authenticated;

-- ───────────────────────────── Programs

-- "HH:MM" on a 24-hour clock.
create or replace function public.valid_clock(t text)
returns boolean
language sql immutable
as $$ select coalesce(t, '') ~ '^([01]\d|2[0-3]):[0-5]\d$' $$;

create or replace function public.valid_iso_date(t text)
returns boolean
language plpgsql immutable
as $$
begin
  if coalesce(t, '') !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  perform t::date;
  return true;
exception when others then
  return false;
end;
$$;

-- The schedule shapes documented at the top of this file.
create or replace function public.valid_program_schedule(s jsonb)
returns boolean
language plpgsql immutable
as $$
declare
  k text := s ->> 'kind';
begin
  if jsonb_typeof(s) <> 'object' or char_length(coalesce(s ->> 'notes', '')) > 300 then
    return false;
  end if;
  if k = 'flexible' then
    return char_length(btrim(coalesce(s ->> 'notes', ''))) >= 3;
  end if;
  if not (public.valid_clock(s ->> 'start') and public.valid_clock(s ->> 'end') and (s ->> 'end') > (s ->> 'start')) then
    return false;
  end if;
  if k = 'once' then
    return public.valid_iso_date(s ->> 'date');
  end if;
  if k = 'weekly' then
    if jsonb_typeof(s -> 'days') <> 'array' or jsonb_array_length(s -> 'days') = 0
       or exists (select 1 from jsonb_array_elements(s -> 'days') d where jsonb_typeof(d) <> 'number' or d::text !~ '^[0-6]$') then
      return false;
    end if;
    if not public.valid_iso_date(s ->> 'startsOn') then
      return false;
    end if;
    if s ? 'endsOn' and s ->> 'endsOn' is not null and not (public.valid_iso_date(s ->> 'endsOn') and (s ->> 'endsOn') >= (s ->> 'startsOn')) then
      return false;
    end if;
    return coalesce(s ->> 'every', '1') ~ '^[1-4]$';
  end if;
  return false;
end;
$$;

-- Empty, or up to 6 distinct subjects whose percents add up to 100.
create or replace function public.valid_subject_split(s jsonb)
returns boolean
language plpgsql immutable
as $$
begin
  if jsonb_typeof(s) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(s) = 0 then
    return true;
  end if;
  if jsonb_array_length(s) > 6 then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(s) e
              where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'subject', '') !~ '^[a-z_]{2,40}$'
                 or jsonb_typeof(e -> 'percent') <> 'number' or (e ->> 'percent') !~ '^\d{1,3}$' or (e ->> 'percent')::int not between 1 and 100) then
    return false;
  end if;
  return (select count(distinct e ->> 'subject') = jsonb_array_length(s) and sum((e ->> 'percent')::int) = 100 from jsonb_array_elements(s) e);
end;
$$;

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  lister_kind text not null default 'organizer' check (lister_kind in ('organizer', 'family')),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  organizer_id uuid references public.organizer_profiles (user_id) on delete cascade,
  family_id uuid references public.families (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '' check (char_length(description) <= 4000),
  age_min smallint not null default 0 check (age_min between 0 and 99),
  age_max smallint check (age_max is null or (age_max between 0 and 99)),
  schedule jsonb not null check (public.valid_program_schedule(schedule)),
  location_kind text not null check (location_kind in ('public_place', 'service_area')),
  location_name text not null default '' check (char_length(location_name) <= 120),
  location_address text not null default '' check (char_length(location_address) <= 200),
  service_area text not null default '' check (char_length(service_area) <= 200),
  city text not null default '' check (char_length(city) <= 80),
  state_code text check (state_code is null or state_code = any (public.us_state_codes())),
  zip text check (zip is null or zip ~ '^\d{5}$'),
  cost_cents integer not null default 0 check (cost_cents between 0 and 10000000),
  cost_unit text not null default 'free' check (cost_unit in ('free', 'per_session', 'per_week', 'per_month', 'per_term', 'total')),
  cost_notes text not null default '' check (char_length(cost_notes) <= 300),
  signup_mode text not null default 'external_link' check (signup_mode in ('external_link', 'in_app')),
  signup_url text check (signup_url is null or (signup_url ~* '^https?://[^\s]+$' and char_length(signup_url) <= 500)),
  subject_split jsonb not null default '[]'::jsonb check (public.valid_subject_split(subject_split)),
  status text not null default 'draft' check (status in ('draft', 'pending_review', 'published', 'paused', 'declined', 'removed')),
  submitted_at timestamptz,
  approved_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  last_confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((lister_kind = 'organizer' and organizer_id is not null and family_id is null) or (lister_kind = 'family' and family_id is not null and organizer_id is null)),
  check (age_max is null or age_max >= age_min),
  check ((location_kind = 'public_place' and location_name <> '') or (location_kind = 'service_area' and service_area <> '')),
  check (signup_mode <> 'external_link' or signup_url is not null),
  check ((cost_unit = 'free') = (cost_cents = 0))
);
create index programs_public_idx on public.programs (status, state_code, created_at desc);
create index programs_owner_idx on public.programs (created_by, updated_at desc);
create index programs_organizer_idx on public.programs (organizer_id);

-- First listings need a moderator; after this many approved programs, new ones publish directly.
create or replace function public.program_review_threshold()
returns integer
language sql immutable
as $$ select 2 $$;

create or replace function public.organizer_trusted(uid uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select count(*) from public.programs where organizer_id = uid and approved_at is not null) >= public.program_review_threshold();
$$;
revoke all on function public.organizer_trusted(uuid) from public, anon;
grant execute on function public.organizer_trusted(uuid) to authenticated;

-- Public: published, and the organizer still holds the role and the Basic tier.
create or replace function public.program_is_public(p public.programs)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p.status = 'published' and p.lister_kind = 'organizer'
     and public.has_role(p.organizer_id, 'organizer') and public.organizer_basics_complete(p.organizer_id);
$$;
revoke all on function public.program_is_public(public.programs) from public;
grant execute on function public.program_is_public(public.programs) to anon, authenticated;

-- Owners write content; status and review fields change only through the
-- functions below (which set freerange.programs) or moderation.
create or replace function public.programs_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  new.updated_at := now();
  if uid is null or coalesce(current_setting('freerange.moderating', true), '') = 'on' or coalesce(current_setting('freerange.programs', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.created_by := uid;
    if new.lister_kind = 'organizer' then
      if not public.has_role(uid, 'organizer') then
        raise exception 'Add the organizer role first (Settings → Your roles)' using errcode = '42501';
      end if;
      if not exists (select 1 from public.organizer_profiles where user_id = uid) then
        raise exception 'Set up your organizer profile first' using errcode = '22023';
      end if;
      new.organizer_id := uid;
      new.family_id := null;
    end if;
    new.status := 'draft';
    new.submitted_at := null;
    new.approved_at := null;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.review_note := null;
    new.last_confirmed_at := now();
    new.created_at := now();
    return new;
  end if;
  -- UPDATE by the owner.
  new.id := old.id;
  new.lister_kind := old.lister_kind;
  new.created_by := old.created_by;
  new.organizer_id := old.organizer_id;
  new.family_id := old.family_id;
  new.status := old.status;
  new.submitted_at := old.submitted_at;
  new.approved_at := old.approved_at;
  new.reviewed_at := old.reviewed_at;
  new.reviewed_by := old.reviewed_by;
  new.review_note := old.review_note;
  new.created_at := old.created_at;
  -- Saving is the organizer confirming the details are current.
  new.last_confirmed_at := now();
  if old.status = 'removed' then
    raise exception 'Freerange moderators took this program down. Questions: support@freerangehomeschooling.com' using errcode = '42501';
  end if;
  -- Until an organizer is trusted, changing what families read sends a live program back for review.
  if old.status = 'published' and not public.organizer_trusted(old.organizer_id)
     and (new.title, new.description, new.signup_url, new.location_name, new.location_address, new.service_area)
         is distinct from (old.title, old.description, old.signup_url, old.location_name, old.location_address, old.service_area) then
    new.status := 'pending_review';
    new.submitted_at := now();
  end if;
  return new;
end;
$$;
create trigger programs_guard before insert or update on public.programs
  for each row execute function public.programs_guard();

alter table public.programs enable row level security;
revoke all on public.programs from anon, authenticated;
create policy "anyone reads public programs" on public.programs
  for select to anon, authenticated using (public.program_is_public(programs));
create policy "listers see their programs" on public.programs
  for select to authenticated using (created_by = auth.uid());
create policy "families see their own entries" on public.programs
  for select to authenticated using (family_id is not null and public.is_family_member(family_id));
-- Only organizer listings for now; family-made entries come with the Resources tab.
create policy "organizers add programs" on public.programs
  for insert to authenticated with check (created_by = auth.uid() and lister_kind = 'organizer' and organizer_id = auth.uid());
create policy "listers edit their programs" on public.programs
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "listers delete their programs" on public.programs
  for delete to authenticated using (created_by = auth.uid());
grant select on public.programs to anon, authenticated;
grant insert, update, delete on public.programs to authenticated;

-- Send a draft (or a declined or paused program) out: straight to the public
-- list for trusted organizers or a program moderators already approved,
-- otherwise to the moderation queue. Needs the Basic tier.
create or replace function public.submit_program(pid uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p public.programs;
  next_status text;
begin
  select * into p from public.programs where id = pid and created_by = uid for update;
  if not found then
    raise exception 'That program isn''t available' using errcode = 'P0002';
  end if;
  if p.lister_kind <> 'organizer' then
    raise exception 'Only organizer programs can be listed for now' using errcode = '22023';
  end if;
  if not public.has_role(uid, 'organizer') then
    raise exception 'Add the organizer role first (Settings → Your roles)' using errcode = '42501';
  end if;
  if p.status not in ('draft', 'declined', 'paused') then
    raise exception 'This program is already %', replace(p.status, '_', ' ') using errcode = '22023';
  end if;
  if not public.organizer_basics_complete(uid) then
    raise exception 'Finish the organizer basics first: confirmed email, name, phone, meeting place or service area, and the two agreements' using errcode = '22023';
  end if;
  next_status := case
    when public.organizer_trusted(uid) then 'published'
    when p.status = 'paused' and p.approved_at is not null then 'published'
    else 'pending_review' end;
  perform set_config('freerange.programs', 'on', true);
  update public.programs set status = next_status, submitted_at = now(), last_confirmed_at = now() where id = pid;
  perform set_config('freerange.programs', 'off', true);
  return next_status;
end;
$$;
revoke all on function public.submit_program(uuid) from public, anon;
grant execute on function public.submit_program(uuid) to authenticated;

-- Take a program off the public list for a while (or withdraw it from review).
create or replace function public.pause_program(pid uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.programs where id = pid and created_by = auth.uid() and status in ('published', 'pending_review')) then
    raise exception 'Only a listed program can be paused' using errcode = '22023';
  end if;
  perform set_config('freerange.programs', 'on', true);
  update public.programs set status = case when approved_at is null then 'draft' else 'paused' end where id = pid;
  perform set_config('freerange.programs', 'off', true);
end;
$$;
revoke all on function public.pause_program(uuid) from public, anon;
grant execute on function public.pause_program(uuid) to authenticated;

-- "Still happening": refresh last_confirmed_at without editing.
create or replace function public.confirm_program(pid uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  n integer;
begin
  perform set_config('freerange.programs', 'on', true);
  update public.programs set last_confirmed_at = now() where id = pid and created_by = auth.uid() and status <> 'removed';
  get diagnostics n = row_count;
  perform set_config('freerange.programs', 'off', true);
  if n = 0 then
    raise exception 'That program isn''t available' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.confirm_program(uuid) from public, anon;
grant execute on function public.confirm_program(uuid) to authenticated;

-- What families browse: public programs with the organizer's public name and badges.
create or replace function public.browse_programs(state text default null)
returns table (id uuid, title text, description text, age_min smallint, age_max smallint, schedule jsonb, location_kind text, location_name text, location_address text,
               service_area text, city text, state_code text, zip text, cost_cents integer, cost_unit text, cost_notes text, signup_mode text, signup_url text,
               subject_split jsonb, last_confirmed_at timestamptz, organizer_id uuid, organizer_name text, organizer_kind text, organizer_badges text[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.title, p.description, p.age_min, p.age_max, p.schedule, p.location_kind, p.location_name, p.location_address,
         p.service_area, p.city, p.state_code, p.zip, p.cost_cents, p.cost_unit, p.cost_notes, p.signup_mode, p.signup_url,
         p.subject_split, p.last_confirmed_at, p.organizer_id, o.display_name, o.name_kind, public.organizer_badges(p.organizer_id)
    from public.programs p join public.organizer_profiles o on o.user_id = p.organizer_id
   where public.program_is_public(p) and (browse_programs.state is null or p.state_code = upper(browse_programs.state))
   order by p.last_confirmed_at desc
   limit 200;
$$;
revoke all on function public.browse_programs(text) from public;
grant execute on function public.browse_programs(text) to anon, authenticated;

-- ───────────────────────────── Program moderation

create or replace function public.program_queue()
returns table (id uuid, title text, description text, age_min smallint, age_max smallint, schedule jsonb, location_kind text, location_name text, location_address text,
               service_area text, city text, state_code text, cost_cents integer, cost_unit text, signup_mode text, signup_url text, submitted_at timestamptz,
               organizer_id uuid, organizer_name text, organizer_phone text, organizer_email text, organizer_badges text[], approved_count bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  return query
  select p.id, p.title, p.description, p.age_min, p.age_max, p.schedule, p.location_kind, p.location_name, p.location_address,
         p.service_area, p.city, p.state_code, p.cost_cents, p.cost_unit, p.signup_mode, p.signup_url, p.submitted_at,
         p.organizer_id, o.display_name, o.phone, u.email::text, public.organizer_badges(p.organizer_id),
         (select count(*) from public.programs q where q.organizer_id = p.organizer_id and q.approved_at is not null)
    from public.programs p
    join public.organizer_profiles o on o.user_id = p.organizer_id
    join auth.users u on u.id = p.organizer_id
   where p.status = 'pending_review'
   order by p.submitted_at nulls last;
end;
$$;
revoke all on function public.program_queue() from public, anon;
grant execute on function public.program_queue() to authenticated;

-- approve (publish), decline (back to the organizer with a note), or remove (take down; the organizer can't relist it).
create or replace function public.decide_program(pid uuid, decision text, note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  p public.programs;
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  if decision not in ('approve', 'decline', 'remove') then
    raise exception 'Unknown decision' using errcode = '22023';
  end if;
  select * into p from public.programs where id = pid for update;
  if not found or (decision in ('approve', 'decline') and p.status <> 'pending_review') then
    raise exception 'That program was already decided' using errcode = 'P0002';
  end if;
  perform set_config('freerange.moderating', 'on', true);
  update public.programs
     set status = case decision when 'approve' then 'published' when 'decline' then 'declined' else 'removed' end,
         approved_at = case when decision = 'approve' then now() else approved_at end,
         reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(left(btrim(coalesce(note, '')), 500), '')
   where id = pid;
  perform set_config('freerange.moderating', 'off', true);
end;
$$;
revoke all on function public.decide_program(uuid, text, text) from public, anon;
grant execute on function public.decide_program(uuid, text, text) to authenticated;

-- What the signed-in organizer needs for their dashboard in one call.
create or replace function public.my_organizer_status()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'emailConfirmed', exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null),
    'hasProfile', exists (select 1 from public.organizer_profiles where user_id = auth.uid()),
    'basicsComplete', public.organizer_basics_complete(auth.uid()),
    'policyVersion', public.organizer_policy_version(),
    'trusted', public.organizer_trusted(auth.uid()),
    'badges', to_jsonb(public.organizer_badges(auth.uid()))
  );
$$;
revoke all on function public.my_organizer_status() from public, anon;
grant execute on function public.my_organizer_status() to authenticated;

-- ───────────────────────────── Explicit grants for helpers
-- (Production turns off "automatically expose new tables and functions"; see
-- 20261120000104_explicit_grants.sql.) Check constraints and policies run these
-- as the requesting role, so they need EXECUTE; the vendor hook is for the
-- service role's webhook only.
revoke all on function public.valid_clock(text) from public;
revoke all on function public.valid_iso_date(text) from public;
revoke all on function public.valid_program_schedule(jsonb) from public;
revoke all on function public.valid_subject_split(jsonb) from public;
revoke all on function public.us_today() from public;
revoke all on function public.organizer_policy_version() from public;
revoke all on function public.program_review_threshold() from public;
grant execute on function public.valid_clock(text), public.valid_iso_date(text), public.valid_program_schedule(jsonb), public.valid_subject_split(jsonb),
  public.us_today(), public.organizer_policy_version(), public.program_review_threshold() to authenticated, service_role;
grant execute on function public.record_organizer_vendor_verification(uuid, text, text, boolean) to service_role;
grant select, insert, update, delete on public.account_roles, public.organizer_profiles, public.organizer_credentials, public.programs to service_role;
