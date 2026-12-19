-- 12/19/2026: the Content Manager does all the scheduling; Approvers only approve.
--   1. Only the Content Manager can schedule in Metricool. Anyone on staff can still unschedule
--      (pulling a post back is always safe) or tap "It's posted".
--   2. An Approver can suggest a day (and optionally a time) when approving. The Content Manager
--      sees it pre-filled on the Schedule form and hears about it in the summary email.
--   3. The "submitted" email line now starts with "Waiting on you:" so Approvers see it's their turn.
-- The approval rule is unchanged.

alter table public.items add column if not exists post_time time;

create or replace function public.schedule_item(p_item bigint, p_at timestamptz, p_networks text, p_metricool_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Greenlight: sign in as staff to schedule'; end if;
  if public.my_role() <> 'content_manager' then
    raise exception 'Greenlight: only the Content Manager schedules posts. Suggest a day instead.';
  end if;
  perform set_config('greenlight.scheduling', 'on', true);
  update public.items set status = 'scheduled', scheduled_for = p_at, networks = coalesce(p_networks, ''), metricool_id = p_metricool_id
    where id = p_item;
  perform set_config('greenlight.scheduling', 'off', true);
  if not found then raise exception 'Greenlight: that item does not exist'; end if;
end $$;

create or replace function public.suggest_post(p_item bigint, p_day date, p_time time) returns void
language plpgsql security definer set search_path = public as $$
declare t text; who text;
begin
  if public.my_role() is distinct from 'approver' then
    raise exception 'Greenlight: only an Approver suggests a posting day';
  end if;
  if p_day is null then raise exception 'Greenlight: pick a day to suggest'; end if;
  update public.items set post_on = p_day, post_time = p_time where id = p_item returning title into t;
  if not found then raise exception 'Greenlight: that item does not exist'; end if;
  select name into who from public.profiles where id = auth.uid();
  perform public.log('suggested post day', p_item, jsonb_build_object('day', p_day, 'time', p_time));
  perform public.queue_alert('content_manager', p_item,
    format('%s suggested posting "%s" on %s%s', split_part(coalesce(who, 'An Approver'), ' (', 1), t,
      to_char(p_day, 'Dy Mon DD'), case when p_time is not null then ' at ' || ltrim(to_char(p_time, 'HH12:MI AM'), '0') else '' end));
end $$;
revoke execute on function public.suggest_post(bigint, date, time) from public, anon;
grant execute on function public.suggest_post(bigint, date, time) to authenticated;

create or replace function public.alert_on_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text; who text;
begin
  select title into t from public.items where id = new.item_id;
  select name into who from public.profiles where id = new.submitted_by;
  perform public.queue_alert('approver', new.item_id,
    format('Waiting on you: %s submitted "%s"%s for review', split_part(coalesce(who, 'Someone'), ' (', 1), t,
      case when new.number > 1 then format(' (version %s, with changes)', new.number) else '' end));
  return null;
end $$;
