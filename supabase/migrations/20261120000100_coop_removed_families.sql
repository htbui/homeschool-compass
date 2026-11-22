-- A family the teacher removed from a co-op class can't rejoin with the old
-- code (or a new one shared by another family). Only the teacher lets them
-- back in. Families who leave on their own can rejoin as before.

create table public.coop_class_removals (
  class_id text not null references public.coop_classes (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  family_label text not null default '',
  removed_at timestamptz not null default now(),
  primary key (class_id, family_id)
);
alter table public.coop_class_removals enable row level security;
-- No policies: teachers and families go through the functions below.

create or replace function public.coop_remove_family(cid text, fid uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  lbl text;
begin
  if not exists (select 1 from public.coop_classes where id = cid and teacher_user = auth.uid()) then
    raise exception 'Class not found' using errcode = 'P0002';
  end if;
  delete from public.coop_class_members where class_id = cid and family_id = fid returning family_label into lbl;
  if lbl is not null then
    insert into public.coop_class_removals (class_id, family_id, family_label)
    values (cid, fid, lbl)
    on conflict (class_id, family_id) do update set removed_at = now(), family_label = excluded.family_label;
  end if;
end;
$$;

-- Families the teacher removed (so they can be let back in).
create or replace function public.coop_removed_families(cid text)
returns table (family_id uuid, family_label text, removed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.coop_classes where id = cid and teacher_user = auth.uid()) then
    raise exception 'Class not found' using errcode = 'P0002';
  end if;
  return query
  select r.family_id, r.family_label, r.removed_at from public.coop_class_removals r where r.class_id = cid order by r.removed_at desc;
end;
$$;

-- The teacher lets a removed family join again (with the class's current code).
create or replace function public.coop_readmit_family(cid text, fid uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.coop_classes where id = cid and teacher_user = auth.uid()) then
    raise exception 'Class not found' using errcode = 'P0002';
  end if;
  delete from public.coop_class_removals where class_id = cid and family_id = fid;
end;
$$;

-- What an invite code opens, plus whether the teacher removed this family.
create or replace function public.coop_class_preview(class_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'id', c.id, 'title', c.title, 'teacher_name', c.teacher_name, 'description', c.description, 'subjects', to_jsonb(c.subjects),
           'grade_min', c.grade_min, 'grade_max', c.grade_max, 'lessons_per_week', c.lessons_per_week, 'minutes_per_lesson', c.minutes_per_lesson,
           'parent_involvement', c.parent_involvement, 'family_style', c.family_style, 'cover', c.cover, 'color', c.color,
           'status', c.status, 'version', c.version, 'max_families', c.max_families,
           'families', (select count(*) from public.coop_class_members m where m.class_id = c.id),
           'lessons', (select count(*) from public.coop_class_releases r, jsonb_array_elements(r.content -> 'units') u, jsonb_array_elements(u -> 'lessons') le
                        where r.class_id = c.id and r.version = c.version),
           'joined', exists (select 1 from public.coop_class_members m where m.class_id = c.id and m.family_id = public.my_family_id()),
           'removed', exists (select 1 from public.coop_class_removals x where x.class_id = c.id and x.family_id = public.my_family_id()))
    from public.coop_classes c
   where c.code = upper(btrim(class_code)) and auth.uid() is not null;
$$;

create or replace function public.coop_join_class(class_code text, label text, share boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  fid uuid := public.my_family_id();
  cls public.coop_classes;
begin
  if fid is null then
    raise exception 'Create or join a family first' using errcode = '42501';
  end if;
  select * into cls from public.coop_classes where code = upper(btrim(coalesce(class_code, ''))) for update;
  if not found then
    raise exception 'That class code isn''t valid' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.coop_class_members where class_id = cls.id and family_id = fid) then
    if exists (select 1 from public.coop_class_removals where class_id = cls.id and family_id = fid) then
      raise exception 'The teacher removed your family from this class. Ask them to let you back in.' using errcode = '42501';
    end if;
    if cls.status <> 'open' then
      raise exception 'This class isn''t taking new families' using errcode = '42501';
    end if;
    if (select count(*) from public.coop_class_members where class_id = cls.id) >= cls.max_families then
      raise exception 'This class is full' using errcode = '54000';
    end if;
    if (select count(*) from public.coop_class_members where family_id = fid) >= 30 then
      raise exception 'You''re in a lot of classes already. Leave one first.' using errcode = '54000';
    end if;
    insert into public.coop_class_members (class_id, family_id, family_label, share_names)
    values (cls.id, fid, left(coalesce(nullif(btrim(label), ''), public.family_display_name(fid)), 60), coalesce(share, false));
  end if;
  return public.coop_class_preview(cls.code) || jsonb_build_object('content', public.coop_class_content(cls.id));
end;
$$;

revoke all on function public.coop_removed_families(text), public.coop_readmit_family(text, uuid) from public, anon;
grant execute on function public.coop_removed_families(text), public.coop_readmit_family(text, uuid) to authenticated;
