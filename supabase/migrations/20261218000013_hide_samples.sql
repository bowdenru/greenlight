-- Go-live: hide the sample and test cards instead of deleting them (12/18/2026).
-- Versions, reviews and history are insert-only, so nothing is deleted; hidden cards simply
-- disappear from the board, calendar, My work, Claude and the summary emails.
-- Only the database owner (Supabase SQL editor) can hide or unhide a card.
alter table public.items add column if not exists hidden boolean not null default false;

create policy "hidden cards are not shown" on public.items as restrictive
  for select to authenticated, anon using (not hidden);

create or replace function public.item_hidden_guard() returns trigger
language plpgsql as $$
begin
  if new.hidden is distinct from old.hidden and auth.uid() is not null then
    raise exception 'Greenlight: only the database owner can hide or unhide a card';
  end if;
  return new;
end $$;
drop trigger if exists item_hidden_guard on public.items;
create trigger item_hidden_guard before update of hidden on public.items
  for each row execute function public.item_hidden_guard();

-- Activity on a hidden card emails nobody.
create or replace function public.queue_alert(p_role text, p_item bigint, p_line text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.items where id = p_item and hidden) then return; end if;
  insert into public.alert_queue (recipient, item_id, line)
    select u.email, p_item, p_line
    from auth.users u join public.profiles p on p.id = u.id
    where p.role = p_role and u.email is not null and u.email not like '%@greenlight.demo'
      and u.id is distinct from auth.uid();
end $$;
revoke execute on function public.queue_alert(text, bigint, text) from public, anon, authenticated;

-- Claude's list skips hidden cards.
create or replace function public.mcp_list_items(p_key text, p_status text)
returns table (id bigint, title text, status text, post_on date, latest int, caption text, failed_checks text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.mcp_act(p_key);
  return query
    select i.id, i.title, i.status, i.post_on, v.number, v.caption,
           nullif(concat_ws('; ',
             case when v.id is not null and not v.check_real_photos then 'real footage only' end,
             case when v.id is not null and not v.check_no_closed then 'no closed attractions' end,
             case when v.id is not null and not v.check_safe_area then 'captions correct' end,
             case when v.id is not null and not v.check_brand then 'brand look' end,
             case when v.id is not null and not v.check_legal then 'offer/legal line' end), '')
    from public.items i
    left join lateral (select * from public.versions x where x.item_id = i.id order by x.number desc limit 1) v on true
    where (p_status is null or i.status = p_status) and not i.hidden
    order by i.post_on nulls last, i.id;
end $$;

revoke execute on function public.mcp_list_items(text, text) from public;
grant execute on function public.mcp_list_items(text, text) to anon, authenticated;
