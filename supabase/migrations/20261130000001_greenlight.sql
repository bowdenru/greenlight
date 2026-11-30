-- Greenlight for Jellystone Park Zion: records, the ready rule, and who may do what.
-- See SPEC.md §3–§5. The rule lives here so it holds for the web app, the MCP server
-- and any direct connection alike.

-- ── Records ────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null check (role in ('approver', 'content_manager'))
);

create table public.promotions (
  id bigint generated always as identity primary key,
  name text not null,
  promo_code text not null unique,
  starts_on date not null,
  ends_on date not null,
  ad_spend numeric(12,2) not null default 0 check (ad_spend >= 0),
  revenue numeric(12,2) check (revenue >= 0),
  notes text,
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table public.items (
  id bigint generated always as identity primary key,
  title text not null,
  platforms text not null default '',
  post_on date,
  promotion_id bigint references public.promotions (id),
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'changes_needed', 'approved', 'ready')),
  created_by uuid default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.versions (
  id bigint generated always as identity primary key,
  item_id bigint not null references public.items (id),
  number int not null,
  caption text not null default '',
  media_url text,
  check_real_photos boolean not null default false,  -- real photos/video only, no AI-made or AI-altered park imagery
  check_no_closed boolean not null default false,    -- no closed or off-season attractions in frame
  check_brand boolean not null default false,        -- brand fonts and colors
  check_legal boolean not null default false,        -- required legal or offer line present
  check_safe_area boolean not null default false,    -- text inside the 4:5 safe area
  submitted_by uuid references public.profiles (id),
  submitted_at timestamptz not null default now(),
  unique (item_id, number)
);

create table public.reviews (
  id bigint generated always as identity primary key,
  version_id bigint not null references public.versions (id),
  reviewer uuid references public.profiles (id),
  decision text not null check (decision in ('approved', 'changes_needed')),
  note text not null default '',
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  item_id bigint,
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);

-- ── Helpers ────────────────────────────────────────────────────────────────
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.log(p_action text, p_item bigint, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_log (actor, action, item_id, detail) values (auth.uid(), p_action, p_item, p_detail)
$$;

-- ── Insert-only records ────────────────────────────────────────────────────
create or replace function public.refuse_change() returns trigger
language plpgsql as $$
begin
  raise exception 'Greenlight: % is insert-only; add a new record instead of changing or deleting one', tg_table_name
    using errcode = 'P0001';
end $$;

create trigger versions_insert_only before update or delete on public.versions
  for each row execute function public.refuse_change();
create trigger reviews_insert_only before update or delete on public.reviews
  for each row execute function public.refuse_change();
create trigger audit_insert_only before update or delete on public.audit_log
  for each row execute function public.refuse_change();

-- ── Items: created ─────────────────────────────────────────────────────────
create or replace function public.item_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.log('item created', new.id, jsonb_build_object('title', new.title));
  return null;
end $$;
create trigger items_created after insert on public.items
  for each row execute function public.item_created();

-- ── Versions: numbered, then the item goes back to review ─────────────────
create or replace function public.version_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.submitted_by := coalesce(auth.uid(), new.submitted_by);
  if new.submitted_by is null then
    raise exception 'Greenlight: a version needs a submitter';
  end if;
  perform 1 from public.items where id = new.item_id for update;
  select coalesce(max(number), 0) + 1 into new.number from public.versions where item_id = new.item_id;
  new.submitted_at := now();
  return new;
end $$;
create trigger versions_before before insert on public.versions
  for each row execute function public.version_before();

create or replace function public.version_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.items set status = 'in_review', updated_at = now() where id = new.item_id;
  perform public.log('version submitted', new.item_id, jsonb_build_object('version', new.number));
  return null;
end $$;
create trigger versions_after after insert on public.versions
  for each row execute function public.version_after();

-- ── Reviews: only the latest version, never your own, never a failed check ─
create or replace function public.review_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.versions; latest int;
begin
  new.reviewer := coalesce(auth.uid(), new.reviewer);
  if new.reviewer is null or (select role from public.profiles where id = new.reviewer) is distinct from 'approver' then
    raise exception 'Greenlight: only an Approver can review';
  end if;
  select * into v from public.versions where id = new.version_id;
  select max(number) into latest from public.versions where item_id = v.item_id;
  if v.number <> latest then
    raise exception 'Greenlight: only the latest version (v%) can be reviewed', latest;
  end if;
  if v.submitted_by = new.reviewer then
    raise exception 'Greenlight: you cannot review your own submission';
  end if;
  if new.decision = 'approved' and not (v.check_real_photos and v.check_no_closed and v.check_brand and v.check_legal and v.check_safe_area) then
    raise exception 'Greenlight: every brand check must pass before approval';
  end if;
  new.created_at := now();
  return new;
end $$;
create trigger reviews_before before insert on public.reviews
  for each row execute function public.review_before();

create or replace function public.review_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare item bigint;
begin
  select item_id into item from public.versions where id = new.version_id;
  update public.items set status = new.decision, updated_at = now() where id = item;
  perform public.log('review: ' || new.decision, item, jsonb_build_object('note', new.note));
  return null;
end $$;
create trigger reviews_after after insert on public.reviews
  for each row execute function public.review_after();

-- ── THE RULE: ready only when the latest version is approved ──────────────
create or replace function public.is_approved(p_item bigint) returns boolean
language sql stable security definer set search_path = public as $$
  with v as (
    select * from public.versions where item_id = p_item order by number desc limit 1
  ), r as (
    select r.* from public.reviews r join v on r.version_id = v.id order by r.id desc limit 1
  )
  select coalesce((
    select r.decision = 'approved'
       and r.reviewer <> v.submitted_by
       and (select role from public.profiles where id = r.reviewer) = 'approver'
       and v.check_real_photos and v.check_no_closed and v.check_brand and v.check_legal and v.check_safe_area
    from v join r on r.version_id = v.id
  ), false)
$$;

create or replace function public.item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'ready' then
      if not public.is_approved(new.id) then
        raise exception 'Greenlight rule: "%" is not approved. Its latest version needs an Approver''s sign-off with every brand check passed before it can be marked ready.', old.title
          using errcode = 'P0001';
      end if;
      perform public.log('status: ready', new.id);
    elsif pg_trigger_depth() < 2 then
      -- in_review / approved / changes_needed are set only by submitting and reviewing
      raise exception 'Greenlight: status "%" is set by submitting or reviewing, not by hand', new.status;
    end if;
  end if;
  new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
create trigger items_guard before update on public.items
  for each row execute function public.item_guard();

-- ── ROI per promotion ─────────────────────────────────────────────────────
create view public.promotion_roi with (security_invoker = true) as
select p.*,
  case when p.revenue is null or p.ad_spend = 0 then null
       else round((p.revenue - p.ad_spend) / p.ad_spend * 100) end as roi_percent,
  case when p.ends_on >= current_date then 'too early'
       when p.revenue is null then 'no results'
       when p.revenue >= p.ad_spend then 'keep'
       else 'drop' end as verdict
from public.promotions p;

-- ── Who may do what (Row Level Security) ──────────────────────────────────
alter table public.profiles enable row level security;
alter table public.promotions enable row level security;
alter table public.items enable row level security;
alter table public.versions enable row level security;
alter table public.reviews enable row level security;
alter table public.audit_log enable row level security;

revoke all on public.profiles, public.promotions, public.items, public.versions, public.reviews, public.audit_log, public.promotion_roi from anon;
grant select on public.profiles, public.promotions, public.items, public.versions, public.reviews, public.audit_log, public.promotion_roi to authenticated;
grant insert, update on public.promotions to authenticated;
grant insert, update (title, platforms, post_on, promotion_id, status) on public.items to authenticated;
grant insert (item_id, caption, media_url, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area) on public.versions to authenticated;
grant insert (version_id, decision, note) on public.reviews to authenticated;
revoke execute on function public.log(text, bigint, jsonb) from public, anon, authenticated;

create policy "signed-in users read profiles" on public.profiles for select to authenticated using (true);
create policy "signed-in users read promotions" on public.promotions for select to authenticated using (true);
create policy "signed-in users add promotions" on public.promotions for insert to authenticated with check (public.my_role() is not null);
create policy "signed-in users update promotions" on public.promotions for update to authenticated using (public.my_role() is not null);
create policy "signed-in users read items" on public.items for select to authenticated using (true);
create policy "content managers add items" on public.items for insert to authenticated with check (public.my_role() = 'content_manager');
create policy "signed-in users update items" on public.items for update to authenticated using (public.my_role() is not null);
create policy "signed-in users read versions" on public.versions for select to authenticated using (true);
create policy "content managers submit versions" on public.versions for insert to authenticated with check (public.my_role() = 'content_manager');
create policy "signed-in users read reviews" on public.reviews for select to authenticated using (true);
create policy "approvers review" on public.reviews for insert to authenticated with check (public.my_role() = 'approver');
create policy "signed-in users read the audit log" on public.audit_log for select to authenticated using (true);
