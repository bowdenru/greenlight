-- Board (Phase 1): a "Posted" column at the end of the workflow, and notes on send-backs.
-- The approval rule is unchanged: ready still requires is_approved(); posted requires ready.

-- 1. New final status
alter table public.items drop constraint if exists items_status_check;
alter table public.items add constraint items_status_check
  check (status in ('draft', 'in_review', 'changes_needed', 'approved', 'ready', 'posted'));
alter table public.items add column if not exists posted_at timestamptz;

-- 2. The guard: ready needs approval (as before); posted needs ready + approval; posted is final.
create or replace function public.item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'posted' and (new.status is distinct from old.status
      or new.title is distinct from old.title or new.post_on is distinct from old.post_on) then
    raise exception 'Greenlight: "%" is already posted and can''t be changed', old.title;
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
        raise exception 'Greenlight: only an item that is ready to post can be marked posted';
      end if;
      new.posted_at := now();
      perform public.log('status: posted', new.id);
    elsif pg_trigger_depth() < 2 then
      raise exception 'Greenlight: status "%" is set by submitting or reviewing, not by hand', new.status;
    end if;
  end if;
  new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;

-- 3. Posted items take no new versions or reviews; a send-back needs a note.
create or replace function public.posted_lock_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select status from public.items where id = new.item_id) = 'posted' then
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
  if (select i.status from public.items i join public.versions v on v.item_id = i.id where v.id = new.version_id) = 'posted' then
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
