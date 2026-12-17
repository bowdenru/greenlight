-- Board (Phase 1), matching Emily's workflow:
--   Request → Editing → Submitted → Revision → Approved → Posted → Archived
-- The approval rule is unchanged: ready/posted still require is_approved().
-- Also closes a gap: a new item can no longer be inserted already approved/ready.

-- 1. Statuses and request details
alter table public.items drop constraint if exists items_status_check;
alter table public.items add constraint items_status_check
  check (status in ('requested', 'draft', 'in_review', 'changes_needed', 'approved', 'ready', 'posted', 'archived'));
alter table public.items add column if not exists kind text not null default 'other'
  check (kind in ('short_form', 'long_form', 'photo', 'sign', 'other'));
alter table public.items add column if not exists due_on date;
alter table public.items add column if not exists details text not null default '';
alter table public.items add column if not exists posted_at timestamptz;
grant insert (kind, due_on, details), update (kind, due_on, details) on public.items to authenticated;

-- 2. New items start at the beginning: Approvers file requests, Content Managers start drafts.
create or replace function public.item_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := case when public.my_role() = 'approver' then 'requested' else 'draft' end;
  new.posted_at := null;
  return new;
end $$;
drop trigger if exists items_before_insert on public.items;
create trigger items_before_insert before insert on public.items
  for each row execute function public.item_before_insert();

drop policy if exists "content managers add items" on public.items;
drop policy if exists "staff add items" on public.items;
create policy "staff add items" on public.items for insert to authenticated
  with check (public.my_role() in ('content_manager', 'approver'));

-- 3. The guard
create or replace function public.item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'archived' and (new.status is distinct from old.status or new.title is distinct from old.title) then
    raise exception 'Greenlight: "%" is archived and can''t be changed', old.title;
  end if;
  if old.status = 'posted' and new.status is distinct from 'archived'
     and (new.status is distinct from old.status or new.title is distinct from old.title or new.post_on is distinct from old.post_on) then
    raise exception 'Greenlight: "%" is already posted and can''t be changed (it can only be archived)', old.title;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'ready' then
      if not public.is_approved(new.id) then
        raise exception 'Greenlight rule: "%" is not approved. Its latest version needs an Approver''s sign-off with every brand check passed before it can be marked ready.', old.title
          using errcode = 'P0001';
      end if;
      perform public.log('status: ready', new.id);
    elsif new.status = 'posted' then
      if old.status <> 'ready' or not public.is_approved(new.id) then
        raise exception 'Greenlight: only an approved item that is ready to post can be marked posted';
      end if;
      new.posted_at := now();
      perform public.log('status: posted', new.id);
    elsif new.status = 'archived' then
      if old.status <> 'posted' then
        raise exception 'Greenlight: only a posted item can be archived';
      end if;
      perform public.log('status: archived', new.id);
    elsif new.status = 'draft' and old.status in ('requested', 'changes_needed') then
      perform public.log('status: editing', new.id);   -- pulled into editing
    elsif pg_trigger_depth() < 2 then
      raise exception 'Greenlight: status "%" is set by submitting a new version or reviewing, not by hand', new.status;
    end if;
  end if;
  new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;

-- 4. Posted/archived items take no new versions or reviews; a send-back needs a note.
create or replace function public.posted_lock_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select status from public.items where id = new.item_id) in ('posted', 'archived') then
    raise exception 'Greenlight: this item is already posted; start a new item for a new post';
  end if;
  return new;
end $$;
drop trigger if exists versions_posted_lock on public.versions;
create trigger versions_posted_lock before insert on public.versions
  for each row execute function public.posted_lock_version();

create or replace function public.posted_lock_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select i.status from public.items i join public.versions v on v.item_id = i.id where v.id = new.version_id) in ('posted', 'archived') then
    raise exception 'Greenlight: this item is already posted and can''t be reviewed again';
  end if;
  if new.decision = 'changes_needed' and coalesce(btrim(new.note), '') = '' then
    raise exception 'Greenlight: when you send something back, say what to change';
  end if;
  return new;
end $$;
drop trigger if exists reviews_posted_lock on public.reviews;
create trigger reviews_posted_lock before insert on public.reviews
  for each row execute function public.posted_lock_review();
