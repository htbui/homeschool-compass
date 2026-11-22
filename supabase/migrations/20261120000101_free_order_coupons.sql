-- A coupon typed on an order that's already free (a free listing, or a bundle
-- whose remaining curricula cost nothing) no longer uses up one of its uses.
-- quote_order skips the coupon when the price before it is $0, so
-- checkout_record (which takes a use only when the quote carries a coupon_id,
-- atomically, under the coupon's row lock) never counts one. The quote says
-- 'coupon_unused' so the app can tell the buyer.

create or replace function public.quote_order(target_kind text, target_id text, coupon_code text, fid uuid, buyer uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.listings;
  b public.bundles;
  cp public.coupons;
  creator uuid;
  items jsonb := '[]'::jsonb;
  owned text[] := '{}';
  list_total numeric := 0;
  price numeric := 0;
  sale integer;
  discount numeric := 0;
  total numeric;
  share numeric;
  left_over numeric;
  n integer;
  i integer := 0;
  title text;
  seller text;
  sale_ends timestamptz;
  item record;
  out_items jsonb := '[]'::jsonb;
  coupon_unused boolean := false;
begin
  if target_kind = 'listing' then
    select * into l from public.listings where id = target_id and status = 'active';
    if not found then
      raise exception 'That listing is no longer available' using errcode = 'P0002';
    end if;
    if (fid is not null and l.seller_family = fid) or (buyer is not null and l.creator_user = buyer) then
      raise exception 'You can''t buy your own listing' using errcode = '42501';
    end if;
    creator := l.creator_user;
    title := l.title;
    seller := l.seller_name;
    list_total := l.price;
    if l.sale_percent is not null and l.sale_ends_at > now() then
      sale := l.sale_percent;
      sale_ends := l.sale_ends_at;
    end if;
    price := round(l.price * (100 - coalesce(sale, 0)) / 100, 2);
    items := jsonb_build_array(jsonb_build_object('listing_id', l.id, 'title', l.title, 'seller', l.seller_name, 'esa_eligible', l.esa_eligible, 'list_price', l.price, 'weight', price));
  elsif target_kind = 'bundle' then
    select * into b from public.bundles where id = target_id and status = 'active';
    if not found then
      raise exception 'That bundle is no longer available' using errcode = 'P0002';
    end if;
    if buyer is not null and b.creator_user = buyer then
      raise exception 'You can''t buy your own bundle' using errcode = '42501';
    end if;
    creator := b.creator_user;
    title := b.title;
    seller := b.seller_name;
    for item in
      select x.id, x.title, x.seller_name, x.esa_eligible, x.price,
             round(x.price * (100 - case when x.sale_percent is not null and x.sale_ends_at > now() then x.sale_percent else 0 end) / 100, 2) as now_price,
             (fid is not null and public.owns_listing(fid, x.id)) as have
        from unnest(b.listing_ids) with ordinality u(lid, ord)
        join public.listings x on x.id = u.lid and x.status = 'active'
       order by u.ord
    loop
      if item.have then
        owned := owned || item.id;
      else
        list_total := list_total + item.price;
        price := price + item.now_price;
        items := items || jsonb_build_object('listing_id', item.id, 'title', item.title, 'seller', item.seller_name, 'esa_eligible', item.esa_eligible, 'list_price', item.price, 'weight', item.price);
      end if;
    end loop;
    if jsonb_array_length(items) = 0 then
      raise exception 'You already have everything in this bundle' using errcode = '23505';
    end if;
    -- The bundle price, unless the curricula still needed cost less on their own.
    price := least(b.price, price);
  else
    raise exception 'Unknown item' using errcode = '22023';
  end if;

  -- Nothing to pay before the coupon (a free listing, or a bundle you already
  -- mostly own): the code isn't applied, so checkout never takes one of its uses.
  if nullif(btrim(coalesce(coupon_code, '')), '') is not null and price <= 0 then
    coupon_unused := true;
  elsif nullif(btrim(coalesce(coupon_code, '')), '') is not null then
    select * into cp from public.coupons c
     where c.creator_user = creator and c.code = upper(btrim(coupon_code)) and c.active;
    if not found or creator is null or (cp.listing_id is not null and (target_kind <> 'listing' or cp.listing_id <> target_id)) then
      raise exception 'That coupon code doesn''t work for this curriculum' using errcode = '22023';
    end if;
    if cp.expires_at is not null and cp.expires_at <= now() then
      raise exception 'That coupon code has expired' using errcode = '22023';
    end if;
    if cp.max_uses is not null and cp.uses >= cp.max_uses then
      raise exception 'That coupon code has been used up' using errcode = '22023';
    end if;
    discount := case when cp.kind = 'percent' then round(price * cp.amount / 100, 2) else least(cp.amount, price) end;
  end if;
  total := greatest(price - discount, 0);

  -- Split the total across the curricula (by list price), so each sale is recorded at what it brought in.
  n := jsonb_array_length(items);
  left_over := total;
  for item in select value as v from jsonb_array_elements(items) loop
    i := i + 1;
    if i = n then
      share := left_over;
    else
      share := case when (select sum((x ->> 'weight')::numeric) from jsonb_array_elements(items) x) > 0
                    then round(total * (item.v ->> 'weight')::numeric / (select sum((x ->> 'weight')::numeric) from jsonb_array_elements(items) x), 2)
                    else 0 end;
      share := least(share, left_over);
    end if;
    left_over := left_over - share;
    out_items := out_items || ((item.v - 'weight') || jsonb_build_object('price', share));
  end loop;

  return jsonb_build_object(
    'kind', target_kind, 'id', target_id, 'title', title, 'seller', seller,
    'list_price', list_total, 'sale_percent', sale, 'sale_ends_at', sale_ends, 'price', price,
    'coupon_id', cp.id, 'coupon_code', cp.code, 'discount', discount, 'total', total,
    'items', out_items, 'owned', to_jsonb(owned), 'coupon_unused', coupon_unused);
end;
$$;
revoke all on function public.quote_order(text, text, text, uuid, uuid) from public, anon, authenticated;
