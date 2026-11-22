-- Freerange Resources tab: family-made program entries, in-app sign-ups,
-- rosters and attendance (organizer-confirmed hours), bookmarks, "still
-- happening?" confirmations, reports on programs, and staleness.
--
-- Programs (see 20261120000200_roles_programs.sql for the base model):
--   programs.lister_kind = 'family'  a family's own entry. Families keep their
--       private entries on their devices (the synced workspace); a row here is
--       a copy they chose to share ("share with families nearby"). It always
--       goes through a moderator before it's public, and stays private
--       ('draft') otherwise. programs.local_ref is the entry's id on the
--       family's devices.
--   programs.signup_mode = 'none'    no sign-up (family entries often have none).
--   programs.moderator_hidden        set by moderators, or by enough reports.
--   Public ("listed"): published, not hidden, and either an organizer who still
--       holds the role and the Basic tier, or a family entry. The table's own
--       read policy shows only organizer listings (a family's id never leaves
--       the server); family entries are read through browse_programs() and
--       program_detail(), which leave the family out.
--   Stale: no confirmation (organizer save or "still happening", or a family's
--       "Still happening? Yes") for program_stale_days() days. Stale programs
--       drop out of browse_programs() but their page still opens (for families
--       who already have them in their plan). Mirrors PROGRAM_STALE_DAYS in
--       src/lib/resources/programsView.ts.
--
-- Sign-ups (program_signups): one per family per program, for 'in_app' listings.
--   kids        [{"ref":"<workspace child id>","name":"Ben","age":6}] (first names only)
--   subject_split  the family's own split for its hours (starts as the organizer's suggestion)
--   status      'pending_payment' → 'active' (paid, or free) | 'cancelled'
--   amount_cents   the listed price × kids, priced on the server; paid through the
--               create-checkout function (demo payments locally), settled like
--               Marketplace orders (settle_order()).
--   Families read their own; organizers read their programs' rosters through
--   program_roster() (first names, ages and the family's label, never addresses).
--
-- Attendance (program_attendance): the organizer marks who came to a session
--   (mark_attendance()); each present kid gets their hours split by the family's
--   subject split, source 'organizer_confirmed'. Families read their own rows and
--   copy them into their hours records (src/lib/resources/attendance.ts); organizers
--   read their programs'. Families confirming on their own (honor system) stays in
--   the family workspace with source 'family_confirmed'. A calendar entry alone
--   never logs hours.
--
-- Bookmarks (resource_bookmarks): "Save" on curated entries ("curated:<id>") and
--   programs ("program:<uuid>"), per family.
--
-- Confirmations (program_confirmations): families who use a public program answer
--   "Still happening?". Yes refreshes last_confirmed_at; No is kept for the review
--   queue (see "Keeping information fresh" in docs/ROADMAP.md; not built yet).

-- ───────────────────────────── Helpers

create or replace function public.program_stale_days()
returns integer
language sql immutable
as $$ select 90 $$;

-- Does a program's schedule (see the top of 20261120000200_roles_programs.sql) meet on this date?
create or replace function public.program_meets_on(s jsonb, d date)
returns boolean
language plpgsql immutable
as $$
declare
  k text := s ->> 'kind';
  st date;
  every integer;
begin
  if d is null or jsonb_typeof(s) <> 'object' then
    return false;
  end if;
  if k = 'flexible' then
    return true;
  end if;
  if k = 'once' then
    return (s ->> 'date')::date = d;
  end if;
  if k = 'weekly' then
    st := (s ->> 'startsOn')::date;
    if d < st or (s ->> 'endsOn' is not null and d > (s ->> 'endsOn')::date) then
      return false;
    end if;
    if not exists (select 1 from jsonb_array_elements_text(s -> 'days') x where x::int = extract(dow from d)::int) then
      return false;
    end if;
    every := coalesce((s ->> 'every')::int, 1);
    -- Weeks start on Sunday; every N weeks counts from the week of startsOn.
    return (((d - extract(dow from d)::int) - (st - extract(dow from st)::int)) / 7) % every = 0;
  end if;
  return false;
end;
$$;

-- Session length in minutes ("09:30"–"11:00" → 90); null for flexible schedules.
create or replace function public.program_session_minutes(s jsonb)
returns integer
language sql immutable
as $$
  select case when s ->> 'kind' in ('weekly', 'once') then
    (split_part(s ->> 'end', ':', 1)::int * 60 + split_part(s ->> 'end', ':', 2)::int)
    - (split_part(s ->> 'start', ':', 1)::int * 60 + split_part(s ->> 'start', ':', 2)::int) end;
$$;

-- Split minutes across subjects by percent, in whole minutes that add up to the
-- total: floor each share, then give the leftover minutes to the largest
-- remainders (ties in list order). Mirrors splitMinutes() in src/lib/resources/split.ts.
-- No split: everything under "other".
create or replace function public.split_minutes(total integer, split jsonb)
returns jsonb
language plpgsql immutable
as $$
declare
  out jsonb;
begin
  if total is null or total <= 0 then
    return '[]'::jsonb;
  end if;
  if split is null or jsonb_typeof(split) <> 'array' or jsonb_array_length(split) = 0 then
    return jsonb_build_array(jsonb_build_object('subject', 'other', 'minutes', total));
  end if;
  with s as (
    select x.e ->> 'subject' as subject, (x.e ->> 'percent')::int as pct, x.ord
      from jsonb_array_elements(split) with ordinality as x(e, ord)
  ), f as (
    select subject, ord, (total * pct) / 100 as fl, (total * pct) % 100 as frac from s
  ), ranked as (
    select f.*, row_number() over (order by frac desc, ord) as rn, total - sum(fl) over () as leftover from f
  )
  select coalesce(jsonb_agg(jsonb_build_object('subject', subject, 'minutes', fl + case when rn <= leftover then 1 else 0 end) order by ord)
                  filter (where fl + case when rn <= leftover then 1 else 0 end > 0), '[]'::jsonb)
    into out from ranked;
  return out;
end;
$$;

-- Kids on a sign-up: 1–12, each with a device id, a first name, and an age (or null).
create or replace function public.valid_signup_kids(k jsonb)
returns boolean
language plpgsql immutable
as $$
begin
  if jsonb_typeof(k) <> 'array' or jsonb_array_length(k) not between 1 and 12 then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(k) e
              where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'ref', '') !~ '^[A-Za-z0-9_.:-]{1,64}$'
                 or char_length(btrim(coalesce(e ->> 'name', ''))) not between 1 and 40
                 or (e ? 'age' and jsonb_typeof(e -> 'age') <> 'null' and (jsonb_typeof(e -> 'age') <> 'number' or (e ->> 'age') !~ '^\d{1,2}$'))) then
    return false;
  end if;
  return (select count(distinct e ->> 'ref') = jsonb_array_length(k) from jsonb_array_elements(k) e);
end;
$$;

-- ───────────────────────────── Programs: family entries, no-sign-up, hiding

alter table public.programs drop constraint programs_signup_mode_check;
alter table public.programs add constraint programs_signup_mode_check check (signup_mode in ('external_link', 'in_app', 'none'));
alter table public.programs add column moderator_hidden boolean not null default false;
alter table public.programs add column local_ref text check (local_ref is null or local_ref ~ '^[A-Za-z0-9_.:-]{1,80}$');
create unique index programs_family_local_ref_idx on public.programs (family_id, local_ref) where family_id is not null and local_ref is not null;

-- Shown to families: published, not hidden, and a lister in good standing.
create or replace function public.program_listed(p public.programs)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p.status = 'published' and not p.moderator_hidden and (
    (p.lister_kind = 'organizer' and public.has_role(p.organizer_id, 'organizer') and public.organizer_basics_complete(p.organizer_id))
    or (p.lister_kind = 'family' and p.family_id is not null));
$$;
revoke all on function public.program_listed(public.programs) from public;
grant execute on function public.program_listed(public.programs) to anon, authenticated;

-- The table's public read policy: organizer listings only (family entries go through browse_programs()).
create or replace function public.program_is_public(p public.programs)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p.lister_kind = 'organizer' and public.program_listed(p);
$$;

create or replace function public.program_fresh(p public.programs)
returns boolean
language sql stable
as $$
  select p.last_confirmed_at >= now() - make_interval(days => public.program_stale_days());
$$;
revoke all on function public.program_fresh(public.programs) from public;
grant execute on function public.program_fresh(public.programs) to anon, authenticated;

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
  if new.lister_kind = 'family' and new.signup_mode = 'in_app' then
    raise exception 'Family entries link to the organizer''s own sign-up page, or have none' using errcode = '22023';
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
    else
      new.family_id := public.my_family_id();
      new.organizer_id := null;
      if new.family_id is null then
        raise exception 'Set up your family first' using errcode = '22023';
      end if;
    end if;
    new.status := 'draft';
    new.moderator_hidden := false;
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
  new.local_ref := old.local_ref;
  new.status := old.status;
  new.moderator_hidden := old.moderator_hidden;
  new.submitted_at := old.submitted_at;
  new.approved_at := old.approved_at;
  new.reviewed_at := old.reviewed_at;
  new.reviewed_by := old.reviewed_by;
  new.review_note := old.review_note;
  new.created_at := old.created_at;
  -- Saving is the lister confirming the details are current.
  new.last_confirmed_at := now();
  if old.status = 'removed' then
    raise exception 'Freerange moderators took this program down. Questions: support@freerangehomeschooling.com' using errcode = '42501';
  end if;
  -- Until an organizer is trusted (and always for family entries), changing what families read sends a live program back for review.
  if old.status = 'published' and (old.lister_kind = 'family' or not public.organizer_trusted(old.organizer_id))
     and (new.title, new.description, new.signup_url, new.location_name, new.location_address, new.service_area)
         is distinct from (old.title, old.description, old.signup_url, old.location_name, old.location_address, old.service_area) then
    new.status := 'pending_review';
    new.submitted_at := now();
  end if;
  return new;
end;
$$;

-- Families add their own entries (kept private as drafts until they share them).
create policy "families add their own entries" on public.programs
  for insert to authenticated with check (created_by = auth.uid() and lister_kind = 'family' and family_id = public.my_family_id());
-- The family's entries are the family's: any parent in it can edit or remove them.
create policy "families edit their entries" on public.programs
  for update to authenticated using (family_id is not null and public.is_family_member(family_id)) with check (family_id is not null and public.is_family_member(family_id));
create policy "families delete their entries" on public.programs
  for delete to authenticated using (family_id is not null and public.is_family_member(family_id));

-- Send a draft out. Organizers: as before (trusted organizers list directly). Family
-- entries always wait for a moderator, unless one was approved and only paused.
create or replace function public.submit_program(pid uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p public.programs;
  next_status text;
begin
  select * into p from public.programs where id = pid and (created_by = uid or (family_id is not null and public.is_family_member(family_id))) for update;
  if not found then
    raise exception 'That program isn''t available' using errcode = 'P0002';
  end if;
  if p.status not in ('draft', 'declined', 'paused') then
    raise exception 'This program is already %', replace(p.status, '_', ' ') using errcode = '22023';
  end if;
  if p.lister_kind = 'organizer' then
    if not public.has_role(uid, 'organizer') then
      raise exception 'Add the organizer role first (Settings → Your roles)' using errcode = '42501';
    end if;
    if not public.organizer_basics_complete(uid) then
      raise exception 'Finish the organizer basics first: confirmed email, name, phone, meeting place or service area, and the two agreements' using errcode = '22023';
    end if;
    next_status := case
      when public.organizer_trusted(uid) then 'published'
      when p.status = 'paused' and p.approved_at is not null then 'published'
      else 'pending_review' end;
  else
    next_status := case when p.status = 'paused' and p.approved_at is not null then 'published' else 'pending_review' end;
  end if;
  perform set_config('freerange.programs', 'on', true);
  update public.programs set status = next_status, submitted_at = now(), last_confirmed_at = now() where id = pid;
  perform set_config('freerange.programs', 'off', true);
  return next_status;
end;
$$;

create or replace function public.pause_program(pid uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.programs where id = pid and (created_by = auth.uid() or (family_id is not null and public.is_family_member(family_id))) and status in ('published', 'pending_review')) then
    raise exception 'Only a listed program can be paused' using errcode = '22023';
  end if;
  perform set_config('freerange.programs', 'on', true);
  update public.programs set status = case when approved_at is null then 'draft' else 'paused' end where id = pid;
  perform set_config('freerange.programs', 'off', true);
end;
$$;

-- What families browse: listed, confirmed recently, optionally in one state, with the
-- distance from a ZIP (the family's own) when both have one. Family entries show no
-- family name or id.
drop function public.browse_programs(text);
create function public.browse_programs(state text default null, near_zip text default null)
returns table (id uuid, lister_kind text, title text, description text, age_min smallint, age_max smallint, schedule jsonb, location_kind text, location_name text, location_address text,
               service_area text, city text, state_code text, zip text, cost_cents integer, cost_unit text, cost_notes text, signup_mode text, signup_url text,
               subject_split jsonb, last_confirmed_at timestamptz, organizer_id uuid, organizer_name text, organizer_kind text, organizer_badges text[], miles double precision)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.lister_kind, p.title, p.description, p.age_min, p.age_max, p.schedule, p.location_kind, p.location_name, p.location_address,
         p.service_area, p.city, p.state_code, p.zip, p.cost_cents, p.cost_unit, p.cost_notes, p.signup_mode, p.signup_url,
         p.subject_split, p.last_confirmed_at, p.organizer_id,
         case when p.lister_kind = 'organizer' then o.display_name else 'A Freerange family' end,
         case when p.lister_kind = 'organizer' then o.name_kind else 'family' end,
         case when p.lister_kind = 'organizer' then public.organizer_badges(p.organizer_id) else '{}'::text[] end,
         case when browse_programs.near_zip ~ '^\d{5}$' then public.zip_miles(browse_programs.near_zip, p.zip) end
    from public.programs p left join public.organizer_profiles o on o.user_id = p.organizer_id
   where public.program_listed(p) and public.program_fresh(p)
     and (browse_programs.state is null or p.state_code = upper(browse_programs.state))
   order by p.last_confirmed_at desc
   limit 300;
$$;
revoke all on function public.browse_programs(text, text) from public;
grant execute on function public.browse_programs(text, text) to anon, authenticated;

-- One program's page: listed (stale ones too, flagged), with the same columns.
create or replace function public.program_detail(pid uuid, near_zip text default null)
returns table (id uuid, lister_kind text, title text, description text, age_min smallint, age_max smallint, schedule jsonb, location_kind text, location_name text, location_address text,
               service_area text, city text, state_code text, zip text, cost_cents integer, cost_unit text, cost_notes text, signup_mode text, signup_url text,
               subject_split jsonb, last_confirmed_at timestamptz, organizer_id uuid, organizer_name text, organizer_kind text, organizer_badges text[], miles double precision, stale boolean)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.lister_kind, p.title, p.description, p.age_min, p.age_max, p.schedule, p.location_kind, p.location_name, p.location_address,
         p.service_area, p.city, p.state_code, p.zip, p.cost_cents, p.cost_unit, p.cost_notes, p.signup_mode, p.signup_url,
         p.subject_split, p.last_confirmed_at, p.organizer_id,
         case when p.lister_kind = 'organizer' then o.display_name else 'A Freerange family' end,
         case when p.lister_kind = 'organizer' then o.name_kind else 'family' end,
         case when p.lister_kind = 'organizer' then public.organizer_badges(p.organizer_id) else '{}'::text[] end,
         case when program_detail.near_zip ~ '^\d{5}$' then public.zip_miles(program_detail.near_zip, p.zip) end,
         not public.program_fresh(p)
    from public.programs p left join public.organizer_profiles o on o.user_id = p.organizer_id
   where p.id = pid and public.program_listed(p);
$$;
revoke all on function public.program_detail(uuid, text) from public;
grant execute on function public.program_detail(uuid, text) to anon, authenticated;

-- The family's shared copies (status and moderators' notes), to show next to their entries.
create or replace function public.my_shared_entries()
returns table (id uuid, local_ref text, status text, review_note text, moderator_hidden boolean, last_confirmed_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.local_ref, p.status, p.review_note, p.moderator_hidden, p.last_confirmed_at
    from public.programs p where p.lister_kind = 'family' and p.family_id = public.my_family_id();
$$;
revoke all on function public.my_shared_entries() from public, anon;
grant execute on function public.my_shared_entries() to authenticated;

-- ───────────────────────────── "Still happening?"

create table public.program_confirmations (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  still boolean not null,
  note text not null default '' check (char_length(note) <= 500),
  on_day date not null default public.us_today(),
  created_at timestamptz not null default now(),
  unique (program_id, family_id, on_day)
);
create index program_confirmations_program_idx on public.program_confirmations (program_id, created_at desc);
alter table public.program_confirmations enable row level security;
revoke all on public.program_confirmations from anon, authenticated;
create policy "families see their own answers" on public.program_confirmations
  for select to authenticated using (public.is_family_member(family_id));
grant select on public.program_confirmations to authenticated;
-- Written only through confirm_still_happening().

-- A family that uses a listed program answers "Still happening?" (once a day counts).
create or replace function public.confirm_still_happening(pid uuid, still boolean, note text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  fid uuid := public.my_family_id();
  p public.programs;
begin
  if fid is null then
    raise exception 'Set up your family first' using errcode = '42501';
  end if;
  select * into p from public.programs where id = pid;
  if not found or not (public.program_listed(p) or p.family_id = fid) then
    raise exception 'That program isn''t available' using errcode = 'P0002';
  end if;
  insert into public.program_confirmations (program_id, family_id, still, note)
  values (pid, fid, still, left(coalesce(note, ''), 500))
  on conflict (program_id, family_id, on_day) do update set still = excluded.still, note = excluded.note, created_at = now(), user_id = auth.uid();
  if still then
    perform set_config('freerange.programs', 'on', true);
    update public.programs set last_confirmed_at = now() where id = pid;
    perform set_config('freerange.programs', 'off', true);
  end if;
end;
$$;
revoke all on function public.confirm_still_happening(uuid, boolean, text) from public, anon;
grant execute on function public.confirm_still_happening(uuid, boolean, text) to authenticated;

-- ───────────────────────────── Sign-ups

create table public.program_signups (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  family_label text not null check (char_length(family_label) between 1 and 60),
  kids jsonb not null check (public.valid_signup_kids(kids)),
  subject_split jsonb not null default '[]'::jsonb check (public.valid_subject_split(subject_split)),
  status text not null default 'active' check (status in ('pending_payment', 'active', 'cancelled')),
  amount_cents integer not null default 0 check (amount_cents between 0 and 100000000),
  funding_source text not null default 'out_of_pocket' check (funding_source in ('esa', 'tax', 'out_of_pocket')),
  provider_session text,
  demo boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (program_id, family_id)
);
create index program_signups_family_idx on public.program_signups (family_id);
create index program_signups_session_idx on public.program_signups (provider_session) where provider_session is not null;
alter table public.program_signups enable row level security;
revoke all on public.program_signups from anon, authenticated;
create policy "families see their sign-ups" on public.program_signups
  for select to authenticated using (public.is_family_member(family_id));
grant select on public.program_signups to authenticated;
-- Written only through the functions below; organizers read rosters through program_roster().

-- Sign the family's kids up for an 'in_app' listing. Free: active right away. Paid:
-- waits for payment (create-checkout → program_signup_record()).
create or replace function public.sign_up_for_program(pid uuid, kids jsonb, split jsonb default null, label text default null, funding text default 'out_of_pocket')
returns public.program_signups
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  fid uuid := public.my_family_id();
  p public.programs;
  cur public.program_signups;
  s public.program_signups;
  v_split jsonb;
  amount integer;
  v_label text := left(btrim(coalesce(label, '')), 60);
begin
  if uid is null or fid is null then
    raise exception 'Set up your family first' using errcode = '42501';
  end if;
  select * into p from public.programs where id = pid;
  if not found or not public.program_listed(p) then
    raise exception 'That program isn''t available' using errcode = 'P0002';
  end if;
  if p.signup_mode <> 'in_app' then
    raise exception 'Sign up for this program on the organizer''s own page' using errcode = '22023';
  end if;
  if p.organizer_id = uid then
    raise exception 'You can''t sign up for your own program' using errcode = '22023';
  end if;
  if not public.valid_signup_kids(kids) then
    raise exception 'Pick at least one kid (first names only)' using errcode = '22023';
  end if;
  v_split := coalesce(split, p.subject_split);
  if not public.valid_subject_split(v_split) then
    raise exception 'Subject percents need to add up to 100' using errcode = '22023';
  end if;
  if funding not in ('esa', 'tax', 'out_of_pocket') then
    raise exception 'Unknown way to pay' using errcode = '22023';
  end if;
  if v_label = '' then
    v_label := coalesce((select left(f.name, 60) from public.families f where f.id = fid), 'A Freerange family');
  end if;
  select * into cur from public.program_signups where program_id = pid and family_id = fid for update;
  if found and cur.status = 'active' then
    raise exception 'Your family is already signed up' using errcode = '23505';
  end if;
  amount := case when p.cost_unit = 'free' then 0 else p.cost_cents * jsonb_array_length(kids) end;
  insert into public.program_signups as x (program_id, family_id, created_by, family_label, kids, subject_split, status, amount_cents, funding_source, demo, paid_at, provider_session)
  values (pid, fid, uid, v_label, kids, v_split, case when amount = 0 then 'active' else 'pending_payment' end, amount, case when amount = 0 then 'out_of_pocket' else funding end, false, null, null)
  on conflict (program_id, family_id) do update
    set created_by = excluded.created_by, family_label = excluded.family_label, kids = excluded.kids, subject_split = excluded.subject_split,
        status = excluded.status, amount_cents = excluded.amount_cents, funding_source = excluded.funding_source, demo = false, paid_at = null,
        provider_session = null, created_at = now(), updated_at = now()
  returning * into s;
  return s;
end;
$$;
revoke all on function public.sign_up_for_program(uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.sign_up_for_program(uuid, jsonb, jsonb, text, text) to authenticated;

create or replace function public.cancel_program_signup(sid uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.program_signups set status = 'cancelled', updated_at = now()
   where id = sid and public.is_family_member(family_id) and status <> 'cancelled';
  if not found then
    raise exception 'That sign-up isn''t available' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.cancel_program_signup(uuid) from public, anon;
grant execute on function public.cancel_program_signup(uuid) to authenticated;

-- The family's own subject split for future organizer-confirmed hours.
create or replace function public.set_signup_split(sid uuid, split jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.valid_subject_split(coalesce(split, 'null'::jsonb)) then
    raise exception 'Subject percents need to add up to 100' using errcode = '22023';
  end if;
  update public.program_signups set subject_split = split, updated_at = now() where id = sid and public.is_family_member(family_id);
  if not found then
    raise exception 'That sign-up isn''t available' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.set_signup_split(uuid, jsonb) from public, anon;
grant execute on function public.set_signup_split(uuid, jsonb) to authenticated;

-- create-checkout (service role): price a pending sign-up on the server and mark it paid
-- (demo payments) or leave it pending for Stripe (settle_order() finishes it).
create or replace function public.program_signup_record(signup uuid, buyer_family uuid, pay_status text, is_demo boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  s public.program_signups;
  p public.programs;
  amount integer;
begin
  select * into s from public.program_signups where id = signup and family_id = buyer_family for update;
  if not found or s.status = 'cancelled' then
    raise exception 'That sign-up isn''t available' using errcode = 'P0002';
  end if;
  select * into p from public.programs where id = s.program_id;
  if not public.program_listed(p) or p.signup_mode <> 'in_app' then
    raise exception 'This program isn''t taking sign-ups right now' using errcode = '22023';
  end if;
  if s.status = 'active' then
    return jsonb_build_object('order_id', 'ps-' || s.id, 'total', 0, 'title', p.title, 'owned', true, 'signup', to_jsonb(s));
  end if;
  amount := case when p.cost_unit = 'free' then 0 else p.cost_cents * jsonb_array_length(s.kids) end;
  if pay_status not in ('paid', 'pending') then
    raise exception 'Bad request' using errcode = '22023';
  end if;
  update public.program_signups
     set amount_cents = amount,
         status = case when pay_status = 'paid' or amount = 0 then 'active' else 'pending_payment' end,
         paid_at = case when pay_status = 'paid' or amount = 0 then now() end,
         demo = coalesce(is_demo, false) and amount > 0, updated_at = now()
   where id = s.id
  returning * into s;
  return jsonb_build_object('order_id', 'ps-' || s.id, 'total', amount / 100.0, 'title', p.title, 'signup', to_jsonb(s));
end;
$$;
revoke all on function public.program_signup_record(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.program_signup_record(uuid, uuid, text, boolean) to service_role;

-- Marketplace orders and gifts as before (20261114000004_coop_gifts.sql), plus program sign-ups.
create or replace function public.settle_order(sid text, paid boolean, order_ref text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  lead_row public.purchases;
  g public.gifts;
begin
  perform set_config('freerange.checkout', 'on', true);
  select * into lead_row from public.purchases where (sid is not null and provider_session = sid) or (order_ref is not null and id = order_ref) limit 1;
  if found and lead_row.status = 'pending' then
    update public.purchases
       set status = case when paid then 'paid' else 'cancelled' end, paid_at = case when paid then now() end
     where status = 'pending' and (id = lead_row.id or order_id = coalesce(lead_row.order_id, lead_row.id));
    if not paid and lead_row.coupon_id is not null then
      update public.coupons set uses = greatest(uses - 1, 0) where id = lead_row.coupon_id;
    end if;
  end if;
  select * into g from public.gifts where ((sid is not null and provider_session = sid) or (order_ref is not null and id = order_ref)) and status = 'pending';
  if found then
    update public.gifts set status = case when paid then 'ready' else 'cancelled' end, paid_at = case when paid then now() end where id = g.id;
    if not paid and g.coupon_id is not null then
      update public.coupons set uses = greatest(uses - 1, 0) where id = g.coupon_id;
    end if;
  end if;
  update public.program_signups
     set status = case when paid then 'active' else 'cancelled' end, paid_at = case when paid then now() end, updated_at = now()
   where status = 'pending_payment'
     and ((sid is not null and provider_session = sid) or (order_ref is not null and 'ps-' || id::text = order_ref));
end;
$$;
revoke all on function public.settle_order(text, boolean, text) from public, anon, authenticated;
grant execute on function public.settle_order(text, boolean, text) to service_role;

-- The organizer's roster for one program: active sign-ups, one row per kid.
create or replace function public.program_roster(pid uuid)
returns table (signup_id uuid, family_label text, child_ref text, child_name text, child_age integer, signed_up_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.programs where id = pid and organizer_id = auth.uid()) then
    raise exception 'Only the program''s organizer sees its roster' using errcode = '42501';
  end if;
  return query
  select s.id, s.family_label, k ->> 'ref', btrim(k ->> 'name'), case when jsonb_typeof(k -> 'age') = 'number' then (k ->> 'age')::int end, s.created_at
    from public.program_signups s cross join lateral jsonb_array_elements(s.kids) k
   where s.program_id = pid and s.status = 'active'
   order by s.family_label, btrim(k ->> 'name');
end;
$$;
revoke all on function public.program_roster(uuid) from public, anon;
grant execute on function public.program_roster(uuid) to authenticated;

-- ───────────────────────────── Attendance → hours

create table public.program_attendance (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  signup_id uuid not null references public.program_signups (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  child_ref text not null check (child_ref ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  session_date date not null,
  present boolean not null,
  minutes integer not null check (minutes between 0 and 1440),
  -- [{"subject":"science","minutes":45}] when present, split by the family's subject split.
  hours jsonb not null default '[]'::jsonb,
  source text not null default 'organizer_confirmed' check (source = 'organizer_confirmed'),
  marked_by uuid references auth.users (id) on delete set null,
  marked_at timestamptz not null default now(),
  unique (signup_id, child_ref, session_date)
);
create index program_attendance_family_idx on public.program_attendance (family_id, session_date desc);
create index program_attendance_program_idx on public.program_attendance (program_id, session_date desc);
alter table public.program_attendance enable row level security;
revoke all on public.program_attendance from anon, authenticated;
create policy "families see their own attendance" on public.program_attendance
  for select to authenticated using (public.is_family_member(family_id));
create policy "organizers see their programs' attendance" on public.program_attendance
  for select to authenticated using (exists (select 1 from public.programs p where p.id = program_id and p.organizer_id = auth.uid()));
grant select on public.program_attendance to authenticated;
alter publication supabase_realtime add table public.program_attendance;
-- Written only by mark_attendance().

-- The organizer marks who came to one session (today or the last 60 days, on a day the
-- program meets). marks: [{"signupId":"…","childRef":"…","present":true}]. Minutes come
-- from the schedule (flexible programs pass them).
create or replace function public.mark_attendance(pid uuid, session_date date, marks jsonb, minutes integer default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p public.programs;
  s public.program_signups;
  m jsonb;
  mins integer;
  came boolean;
  n integer := 0;
begin
  select * into p from public.programs where id = pid and organizer_id = uid;
  if not found then
    raise exception 'Only the program''s organizer marks attendance' using errcode = '42501';
  end if;
  if p.status = 'removed' then
    raise exception 'Freerange moderators took this program down' using errcode = '42501';
  end if;
  if mark_attendance.session_date is null or mark_attendance.session_date > public.us_today() + 1 then
    raise exception 'Mark attendance after the session happens' using errcode = '22023';
  end if;
  if mark_attendance.session_date < public.us_today() - 60 then
    raise exception 'Attendance can be marked for the last 60 days' using errcode = '22023';
  end if;
  if not public.program_meets_on(p.schedule, mark_attendance.session_date) then
    raise exception 'The program doesn''t meet on that day' using errcode = '22023';
  end if;
  mins := coalesce(public.program_session_minutes(p.schedule), mark_attendance.minutes);
  if mins is null or mins not between 1 and 1440 then
    raise exception 'Add how long the session was, in minutes' using errcode = '22023';
  end if;
  if jsonb_typeof(marks) <> 'array' then
    raise exception 'Bad request' using errcode = '22023';
  end if;
  for m in select * from jsonb_array_elements(marks) loop
    select * into s from public.program_signups where id = public.as_uuid(m ->> 'signupId') and program_id = pid and status = 'active';
    if not found or not exists (select 1 from jsonb_array_elements(s.kids) k where k ->> 'ref' = m ->> 'childRef') then
      raise exception 'Someone on that list isn''t signed up' using errcode = '22023';
    end if;
    came := coalesce((m ->> 'present')::boolean, false);
    insert into public.program_attendance as a (program_id, signup_id, family_id, child_ref, session_date, present, minutes, hours, marked_by)
    values (pid, s.id, s.family_id, m ->> 'childRef', mark_attendance.session_date, came, case when came then mins else 0 end,
            case when came then public.split_minutes(mins, case when jsonb_array_length(s.subject_split) > 0 then s.subject_split else p.subject_split end) else '[]'::jsonb end, uid)
    on conflict on constraint program_attendance_signup_id_child_ref_session_date_key do update
      set present = excluded.present, minutes = excluded.minutes, hours = excluded.hours, marked_by = excluded.marked_by, marked_at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.mark_attendance(uuid, date, jsonb, integer) from public, anon;
grant execute on function public.mark_attendance(uuid, date, jsonb, integer) to authenticated;

-- ───────────────────────────── Bookmarks

create table public.resource_bookmarks (
  family_id uuid not null references public.families (id) on delete cascade,
  ref text not null check (ref ~ '^(curated|program):[A-Za-z0-9_.:-]{1,100}$'),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (family_id, ref)
);
alter table public.resource_bookmarks enable row level security;
revoke all on public.resource_bookmarks from anon, authenticated;
create policy "families see their bookmarks" on public.resource_bookmarks
  for select to authenticated using (public.is_family_member(family_id));
create policy "families save bookmarks" on public.resource_bookmarks
  for insert to authenticated with check (public.is_family_member(family_id) and created_by = auth.uid());
create policy "families remove bookmarks" on public.resource_bookmarks
  for delete to authenticated using (public.is_family_member(family_id));
grant select, insert, delete on public.resource_bookmarks to authenticated;

-- ───────────────────────────── Reporting programs

alter table public.reports drop constraint reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check check (target_kind in ('listing', 'review', 'message', 'family', 'program'));
alter table public.moderation_events drop constraint moderation_events_target_kind_check;
alter table public.moderation_events add constraint moderation_events_target_kind_check
  check (target_kind in ('listing', 'review', 'message', 'family', 'verification', 'program'));

-- As in 20261116000400_studio_community_ux.sql, plus programs (hidden after enough reports, like listings).
create or replace function public.report_content(kind text, target text, why text, info text default '', reach text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  lid text;
  l public.listings;
  r public.reviews;
  msg public.messages;
  pr public.programs;
  fam uuid;
  reporters integer;
  hid boolean := false;
begin
  if uid is null then
    raise exception 'Sign in to report' using errcode = '42501';
  end if;
  if why = 'copyright' and (coalesce(btrim(info), '') = '' or coalesce(btrim(reach), '') = '') then
    raise exception 'Copyright reports need the original work and a way to reach you' using errcode = '22023';
  end if;
  if kind = 'listing' then
    select * into l from public.listings where id = target;
    if not found then
      raise exception 'That listing isn''t available' using errcode = 'P0002';
    end if;
    if public.is_family_member(l.seller_family) or l.creator_user = uid then
      raise exception 'You can''t report your own listing' using errcode = '42501';
    end if;
    lid := l.id;
  elsif kind = 'review' then
    select * into r from public.reviews where id = target;
    if not found then
      raise exception 'That review isn''t available' using errcode = 'P0002';
    end if;
    if public.is_family_member(r.family_id) then
      raise exception 'You can''t report your own review' using errcode = '42501';
    end if;
    lid := r.listing_id;
  elsif kind = 'message' then
    select * into msg from public.messages where id = public.as_uuid(target);
    if not found or not public.in_conversation(msg.conversation_id) then
      raise exception 'That message isn''t available' using errcode = 'P0002';
    end if;
    if public.is_family_member(msg.sender_family) then
      raise exception 'You can''t report your own message' using errcode = '42501';
    end if;
    if why = 'copyright' then
      raise exception 'Pick another reason for a message' using errcode = '22023';
    end if;
  elsif kind = 'family' then
    select p.family_id into fam from public.community_profiles p where p.family_id = public.as_uuid(target);
    if fam is null then
      raise exception 'That family isn''t available' using errcode = 'P0002';
    end if;
    if public.is_family_member(fam) then
      raise exception 'You can''t report your own family' using errcode = '42501';
    end if;
    if why = 'copyright' then
      raise exception 'Pick another reason for a family' using errcode = '22023';
    end if;
  elsif kind = 'program' then
    select * into pr from public.programs where id = public.as_uuid(target);
    if not found or not public.program_listed(pr) then
      raise exception 'That program isn''t available' using errcode = 'P0002';
    end if;
    if pr.created_by = uid or pr.organizer_id = uid or (pr.family_id is not null and public.is_family_member(pr.family_id)) then
      raise exception 'You can''t report your own program' using errcode = '42501';
    end if;
    if why = 'copyright' then
      raise exception 'Pick another reason for a program' using errcode = '22023';
    end if;
  else
    raise exception 'Unknown report' using errcode = '22023';
  end if;

  insert into public.reports (target_kind, target_id, listing_id, reason, details, contact, reporter_user)
  values (kind, target, lid, why, left(coalesce(info, ''), 2000), nullif(left(btrim(coalesce(reach, '')), 200), ''), uid)
  on conflict (target_kind, target_id, reporter_user) do update
    set reason = excluded.reason, details = excluded.details, contact = excluded.contact, status = 'open', created_at = now(),
        resolution = null, resolved_by = null, resolved_at = null;

  -- Messages and families wait for a moderator (a family is never hidden by reports alone).
  if kind in ('message', 'family') then
    return jsonb_build_object('hidden', false);
  end if;
  select count(distinct reporter_user) into reporters
    from public.reports where target_kind = kind and target_id = target and status = 'open';
  if reporters >= public.report_auto_hide_threshold() then
    perform set_config('freerange.moderating', 'on', true);
    if kind = 'listing' then
      update public.listings set status = 'suspended' where id = target and status = 'active';
      if found and l.seller_family is not null then
        insert into public.moderation_events (family_id, target_kind, target_id, action, title)
        values (l.seller_family, 'listing', target, 'auto_hidden', left(l.title, 200));
      end if;
    elsif kind = 'program' then
      update public.programs set moderator_hidden = true where id = pr.id and not moderator_hidden;
      if found and pr.family_id is not null then
        insert into public.moderation_events (family_id, target_kind, target_id, action, title)
        values (pr.family_id, 'program', target, 'auto_hidden', left(pr.title, 200));
      end if;
    else
      update public.reviews set hidden = true where id = target and not hidden;
      if found then
        insert into public.moderation_events (family_id, target_kind, target_id, action, title)
        values (r.family_id, 'review', target, 'auto_hidden', left(coalesce((select title from public.listings where id = r.listing_id), ''), 200));
      end if;
    end if;
    perform set_config('freerange.moderating', 'off', true);
    hid := true;
  end if;
  return jsonb_build_object('hidden', hid);
end;
$$;

create or replace function public.moderation_queue()
returns table (
  target_kind text, target_id text, listing_id text, title text, excerpt text, owner text,
  state text, reasons text[], report_count bigint, latest timestamptz, reports jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  return query
  select p.target_kind, p.target_id, p.listing_id,
         case p.target_kind
           when 'message' then 'Message from ' || coalesce(sp.display_name, 'a Freerange family')
           when 'family' then 'Family: ' || coalesce(fp.display_name, 'a Freerange family')
           when 'program' then 'Program: ' || coalesce(pr.title, '')
           else coalesce(l.title, '') end,
         case p.target_kind
           when 'review' then left(coalesce(nullif(rv.title, '') || ': ', '') || rv.body, 280)
           when 'message' then left(coalesce(ms.body, ''), 280)
           when 'family' then left(coalesce(fp.bio, ''), 280)
           when 'program' then left(coalesce(pr.description, ''), 280)
           else left(coalesce(l.description, ''), 280) end,
         case p.target_kind
           when 'review' then rv.author_name
           when 'message' then coalesce(sp.display_name, 'A Freerange family')
           when 'family' then coalesce(fp.display_name, 'A Freerange family')
           when 'program' then coalesce(po.display_name, prf.name, 'A Freerange family')
           else l.seller_name end,
         case p.target_kind
           when 'review' then (case when rv.hidden then 'hidden' else 'visible' end)
           when 'message' then (case when ms.hidden then 'hidden' else 'visible' end)
           when 'family' then (case when fp.moderator_hidden then 'hidden' else 'visible' end)
           when 'program' then (case when pr.moderator_hidden then 'hidden' else 'visible' end)
           else l.status end,
         array_agg(distinct p.reason order by p.reason),
         count(*),
         max(p.created_at),
         jsonb_agg(jsonb_build_object('reason', p.reason, 'details', p.details, 'contact', p.contact, 'at', p.created_at) order by p.created_at desc)
    from public.reports p
    left join public.listings l on l.id = p.listing_id
    left join public.reviews rv on p.target_kind = 'review' and rv.id = p.target_id
    left join public.messages ms on p.target_kind = 'message' and ms.id = public.as_uuid(p.target_id)
    left join public.community_profiles sp on sp.family_id = ms.sender_family
    left join public.community_profiles fp on p.target_kind = 'family' and fp.family_id = public.as_uuid(p.target_id)
    left join public.programs pr on p.target_kind = 'program' and pr.id = public.as_uuid(p.target_id)
    left join public.organizer_profiles po on po.user_id = pr.organizer_id
    left join public.families prf on prf.id = pr.family_id
   where p.status = 'open'
   group by p.target_kind, p.target_id, p.listing_id, l.title, l.description, l.seller_name, l.status, rv.title, rv.body, rv.author_name, rv.hidden,
            ms.body, ms.hidden, sp.display_name, fp.display_name, fp.bio, fp.moderator_hidden, pr.title, pr.description, pr.moderator_hidden, po.display_name, prf.name
   order by bool_or(p.reason = 'copyright') desc, max(p.created_at) desc;
end;
$$;

create or replace function public.moderate(kind text, target text, action text, note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid;
  label text;
  was_hidden boolean;
  now_hidden boolean;
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  if action not in ('hide', 'restore', 'dismiss') or kind not in ('listing', 'review', 'message', 'family', 'program') then
    raise exception 'Unknown moderation action' using errcode = '22023';
  end if;
  perform set_config('freerange.moderating', 'on', true);
  if kind = 'listing' then
    select l.seller_family, l.title, l.status = 'suspended' into owner, label, was_hidden from public.listings l where l.id = target;
    update public.listings
       set status = case when action = 'hide' then 'suspended' when status = 'suspended' then 'active' else status end
     where id = target
    returning status = 'suspended' into now_hidden;
  elsif kind = 'review' then
    select rv.family_id, coalesce(l.title, ''), rv.hidden into owner, label, was_hidden
      from public.reviews rv left join public.listings l on l.id = rv.listing_id where rv.id = target;
    update public.reviews set hidden = (action = 'hide') where id = target returning hidden into now_hidden;
  elsif kind = 'family' then
    select p.family_id, p.display_name, p.moderator_hidden into owner, label, was_hidden from public.community_profiles p where p.family_id = public.as_uuid(target);
    update public.community_profiles set moderator_hidden = (action = 'hide') where family_id = public.as_uuid(target) returning moderator_hidden into now_hidden;
  elsif kind = 'program' then
    select pr.family_id, pr.title, pr.moderator_hidden into owner, label, was_hidden from public.programs pr where pr.id = public.as_uuid(target);
    update public.programs set moderator_hidden = (action = 'hide') where id = public.as_uuid(target) returning moderator_hidden into now_hidden;
  else
    select ms.sender_family, left(ms.body, 80), ms.hidden into owner, label, was_hidden from public.messages ms where ms.id = public.as_uuid(target);
    update public.messages set hidden = (action = 'hide') where id = public.as_uuid(target) returning hidden into now_hidden;
  end if;
  perform set_config('freerange.moderating', 'off', true);
  if owner is not null and now_hidden is not null and now_hidden is distinct from was_hidden then
    insert into public.moderation_events (family_id, target_kind, target_id, action, title)
    values (owner, kind, target, case when now_hidden then 'hidden' else 'restored' end, left(coalesce(label, ''), 200));
  end if;
  update public.reports
     set status = case when action = 'hide' then 'actioned' else 'dismissed' end,
         resolution = left(coalesce(note, action), 500), resolved_by = auth.uid(), resolved_at = now()
   where target_kind = kind and target_id = target and status = 'open';
end;
$$;

-- Programs waiting for a moderator: organizers' and families' shared entries.
drop function public.program_queue();
create function public.program_queue()
returns table (id uuid, lister_kind text, title text, description text, age_min smallint, age_max smallint, schedule jsonb, location_kind text, location_name text, location_address text,
               service_area text, city text, state_code text, cost_cents integer, cost_unit text, signup_mode text, signup_url text, submitted_at timestamptz,
               organizer_id uuid, organizer_name text, organizer_phone text, organizer_email text, organizer_badges text[], approved_count bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Moderators only' using errcode = '42501';
  end if;
  return query
  select p.id, p.lister_kind, p.title, p.description, p.age_min, p.age_max, p.schedule, p.location_kind, p.location_name, p.location_address,
         p.service_area, p.city, p.state_code, p.cost_cents, p.cost_unit, p.signup_mode, p.signup_url, p.submitted_at,
         p.organizer_id,
         case when p.lister_kind = 'organizer' then o.display_name else 'Family: ' || coalesce(f.name, 'a Freerange family') end,
         coalesce(o.phone, ''), u.email::text,
         case when p.lister_kind = 'organizer' then public.organizer_badges(p.organizer_id) else '{}'::text[] end,
         case when p.lister_kind = 'organizer'
              then (select count(*) from public.programs q where q.organizer_id = p.organizer_id and q.approved_at is not null)
              else (select count(*) from public.programs q where q.family_id = p.family_id and q.approved_at is not null) end
    from public.programs p
    left join public.organizer_profiles o on o.user_id = p.organizer_id
    left join public.families f on f.id = p.family_id
    left join auth.users u on u.id = p.created_by
   where p.status = 'pending_review'
   order by p.submitted_at nulls last;
end;
$$;
revoke all on function public.program_queue() from public, anon;
grant execute on function public.program_queue() to authenticated;

-- ───────────────────────────── Explicit grants
-- (Production turns off "automatically expose new tables and functions"; see
-- 20261120000104_explicit_grants.sql.) Check constraints run the validators as the
-- requesting role, so they need EXECUTE.
revoke all on function public.program_stale_days(), public.program_meets_on(jsonb, date), public.program_session_minutes(jsonb),
  public.split_minutes(integer, jsonb), public.valid_signup_kids(jsonb) from public;
grant execute on function public.program_stale_days(), public.program_meets_on(jsonb, date), public.program_session_minutes(jsonb),
  public.split_minutes(integer, jsonb), public.valid_signup_kids(jsonb) to authenticated, service_role;
grant execute on function public.program_stale_days() to anon;
grant execute on function public.program_signup_record(uuid, uuid, text, boolean), public.settle_order(text, boolean, text) to service_role;
grant select, insert, update, delete on public.program_confirmations, public.program_signups, public.program_attendance, public.resource_bookmarks to service_role;
