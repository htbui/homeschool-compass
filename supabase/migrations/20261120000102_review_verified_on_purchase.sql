-- A review written before buying showed "not verified" until the family
-- edited it. The badge is now re-derived whenever that family's purchase of
-- the curriculum lands or changes (paid, free, a settled pending order, a
-- bundle item, a claimed gift), and existing reviews are brought up to date.
-- The badge still can't be claimed: reviews_protect derives it on every
-- write from a user, and this trigger only ever sets it from owns_listing().

create or replace function public.purchases_verify_reviews()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  fid uuid := coalesce(new.family_id, old.family_id);
  lid text := coalesce(new.listing_id, old.listing_id);
begin
  if fid is not null and lid is not null then
    update public.reviews r
       set verified = public.owns_listing(fid, lid)
     where r.family_id = fid and r.listing_id = lid
       and r.verified is distinct from public.owns_listing(fid, lid);
  end if;
  return null;
end;
$$;
revoke all on function public.purchases_verify_reviews() from public, anon, authenticated;

create trigger purchases_verify_reviews
  after insert or delete or update of status, family_id, listing_id on public.purchases
  for each row execute function public.purchases_verify_reviews();

-- Reviews written before this migration by families who have since bought the curriculum.
update public.reviews r
   set verified = true
 where r.family_id is not null and not r.verified and public.owns_listing(r.family_id, r.listing_id);
