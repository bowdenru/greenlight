-- Publishing (12/18/2026): an approved post goes out one of two ways.
--   1. Scheduled in Metricool (Instagram, Facebook, TikTok, YouTube Shorts), then marked posted automatically.
--   2. Posted by hand from Instagram/Edits (for trending audio), then someone taps "It's posted".
-- The approval rule is unchanged: "scheduled" and "posted" both still require is_approved().
alter table public.items drop constraint if exists items_status_check;
alter table public.items add constraint items_status_check
  check (status in ('requested', 'draft', 'in_review', 'changes_needed', 'approved', 'ready', 'scheduled', 'posted', 'archived'));
alter table public.items add column if not exists scheduled_for timestamptz;
alter table public.items add column if not exists networks text not null default '';
alter table public.items add column if not exists metricool_id text;

create or replace function public.item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'archived' and (new.status is distinct from old.status or new.title is distinct from old.title
      or new.details is distinct from old.details or new.due_on is distinct from old.due_on) then
    raise exception 'Greenlight: "%" is archived and can''t be changed', old.title;
  end if;
  if old.status = 'posted' and new.status is distinct from 'archived'
     and (new.status is distinct from old.status or new.title is distinct from old.title or new.post_on is distinct from old.post_on
          or new.details is distinct from old.details or new.due_on is distinct from old.due_on or new.kind is distinct from old.kind) then
    raise exception 'Greenlight: "%" is already posted and can''t be changed (it can only be archived)', old.title;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'ready' then
      if not public.is_approved(new.id) then
        raise exception 'Greenlight rule: "%" is not approved. Its latest version needs an Approver''s sign-off with every brand check passed before it can be marked ready.', old.title
          using errcode = 'P0001';
      end if;
      perform public.log('status: ready', new.id);
    elsif new.status = 'scheduled' then
      if current_setting('greenlight.scheduling', true) is distinct from 'on' then
        raise exception 'Greenlight: use the Schedule button to schedule a post';
      end if;
      if old.status not in ('approved', 'ready') or not public.is_approved(new.id) then
        raise exception 'Greenlight rule: "%" is not approved, so it can''t be scheduled', old.title using errcode = 'P0001';
      end if;
      perform public.log('status: scheduled', new.id);
    elsif new.status = 'posted' then
      if old.status not in ('ready', 'scheduled') or not public.is_approved(new.id) then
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
      if old.status = 'requested' or new.assignee is null then new.assignee := auth.uid(); end if;
      perform public.log('status: editing', new.id);
    elsif pg_trigger_depth() < 2 then
      raise exception 'Greenlight: status "%" is set by submitting a new version or reviewing, not by hand', new.status;
    end if;
  end if;
  new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;


-- A scheduled post is frozen until it is unscheduled, so what goes out is exactly what was approved.
create or replace function public.posted_lock_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text := (select status from public.items where id = new.item_id);
begin
  if st in ('posted', 'archived') then
    raise exception 'Greenlight: this item is already posted; start a new item for a new post';
  end if;
  if st = 'scheduled' then
    raise exception 'Greenlight: this post is scheduled. Unschedule it first, then upload the new version';
  end if;
  return new;
end $$;

create or replace function public.posted_lock_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text := (select i.status from public.items i join public.versions v on v.item_id = i.id where v.id = new.version_id);
begin
  if st in ('posted', 'archived') then
    raise exception 'Greenlight: this item is already posted and can''t be reviewed again';
  end if;
  if st = 'scheduled' then
    raise exception 'Greenlight: this post is scheduled. Unschedule it first if it needs changes';
  end if;
  if new.decision = 'changes_needed' and coalesce(btrim(new.note), '') = '' then
    raise exception 'Greenlight: when you send something back, say what to change';
  end if;
  return new;
end $$;

-- Staff schedule an approved post (after Metricool accepts it).
create or replace function public.schedule_item(p_item bigint, p_at timestamptz, p_networks text, p_metricool_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Greenlight: sign in as staff to schedule'; end if;
  perform set_config('greenlight.scheduling', 'on', true);
  update public.items set status = 'scheduled', scheduled_for = p_at, networks = coalesce(p_networks, ''), metricool_id = p_metricool_id
    where id = p_item;
  perform set_config('greenlight.scheduling', 'off', true);
  if not found then raise exception 'Greenlight: that item does not exist'; end if;
end $$;

create or replace function public.unschedule_item(p_item bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Greenlight: sign in as staff to unschedule'; end if;
  if (select status from public.items where id = p_item) is distinct from 'scheduled' then
    raise exception 'Greenlight: that post is not scheduled';
  end if;
  update public.items set status = 'ready', scheduled_for = null, metricool_id = null where id = p_item;
end $$;

-- The 30-minute background check marks a post live once Metricool has published it.
-- It can only ever move a scheduled post whose time has come to posted.
create or replace function public.mark_published(p_item bigint) returns void
language plpgsql security definer set search_path = public as $$
declare i public.items;
begin
  select * into i from public.items where id = p_item;
  if not found or i.status <> 'scheduled' then raise exception 'Greenlight: that post is not scheduled'; end if;
  if i.scheduled_for > now() then raise exception 'Greenlight: not time yet'; end if;
  update public.items set status = 'posted' where id = p_item;
end $$;

-- Scheduled posts the background check should look at.
create or replace function public.due_scheduled() returns table (id bigint, metricool_id text)
language sql security definer set search_path = public as $$
  select id, metricool_id from public.items where status = 'scheduled' and scheduled_for <= now() and metricool_id is not null;
$$;

revoke execute on function public.schedule_item(bigint, timestamptz, text, text), public.unschedule_item(bigint) from public, anon;
grant execute on function public.schedule_item(bigint, timestamptz, text, text), public.unschedule_item(bigint) to authenticated;
revoke execute on function public.mark_published(bigint), public.due_scheduled() from public;
grant execute on function public.mark_published(bigint), public.due_scheduled() to anon, authenticated;
