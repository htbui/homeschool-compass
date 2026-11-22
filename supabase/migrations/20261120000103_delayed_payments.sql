-- Delayed payment methods (e.g. US bank debits): Stripe completes the
-- Checkout session unpaid, then later sends
-- checkout.session.async_payment_succeeded or ..._failed. The stripe-webhook
-- function calls settle_delayed_payment() for those: it settles the order
-- like settle_order() (paid unlocks it; failed cancels it and gives the
-- coupon use back) and tells the buyer in the app through order_events.
-- Replayed events change nothing and notify no one twice.

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  -- The family that placed the order (the giver, for a gift).
  family_id uuid not null references public.families (id) on delete cascade,
  order_id text not null,
  kind text not null check (kind in ('payment_succeeded', 'payment_failed')),
  title text not null default '' check (char_length(title) <= 200),
  gift boolean not null default false,
  created_at timestamptz not null default now()
);
create index order_events_family_idx on public.order_events (family_id, created_at desc);
alter table public.order_events enable row level security;
create policy "families see their own order updates" on public.order_events
  for select to authenticated using (public.is_family_member(family_id));
grant select on public.order_events to authenticated;
alter publication supabase_realtime add table public.order_events;
-- Written only by settle_delayed_payment() (service role).

create or replace function public.settle_delayed_payment(sid text, paid boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  lead_row public.purchases;
  g public.gifts;
  fam uuid;
  what text;
  oid text;
  is_gift boolean := false;
  n integer;
begin
  if coalesce(sid, '') = '' then
    raise exception 'Bad request' using errcode = '22023';
  end if;
  -- Lock the order's rows so two deliveries of the same event settle (and notify) once.
  select * into lead_row from public.purchases where provider_session = sid for update;
  if found and lead_row.status = 'pending' then
    fam := lead_row.family_id;
    oid := coalesce(lead_row.order_id, lead_row.id);
    select count(*) into n from public.purchases where order_id = oid or id = oid;
    what := coalesce((select b.title from public.bundles b where b.id = lead_row.bundle_id), lead_row.title)
            || case when n > 1 and lead_row.bundle_id is null then format(' and %s more', n - 1) else '' end;
  else
    select * into g from public.gifts where provider_session = sid for update;
    if found and g.status = 'pending' then
      fam := g.giver_family;
      oid := g.id;
      what := g.title;
      is_gift := true;
    end if;
  end if;
  perform public.settle_order(sid, paid, null);
  if fam is null then
    return jsonb_build_object('settled', false);
  end if;
  insert into public.order_events (family_id, order_id, kind, title, gift)
  values (fam, oid, case when paid then 'payment_succeeded' else 'payment_failed' end, left(coalesce(what, ''), 200), is_gift);
  return jsonb_build_object('settled', true, 'paid', paid, 'order_id', oid);
end;
$$;
revoke all on function public.settle_delayed_payment(text, boolean) from public, anon, authenticated;
grant execute on function public.settle_delayed_payment(text, boolean) to service_role;
