-- 12/19/2026: some people (the owner) keep a login but never want the summary emails.
-- Set emails_off = true for them in the SQL editor; the app can't change it.
alter table public.profiles add column if not exists emails_off boolean not null default false;

create or replace function public.queue_alert(p_role text, p_item bigint, p_line text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.items where id = p_item and hidden) then return; end if;
  insert into public.alert_queue (recipient, item_id, line)
    select u.email, p_item, p_line
    from auth.users u join public.profiles p on p.id = u.id
    where p.role = p_role and not p.emails_off and u.email is not null and u.email not like '%@greenlight.demo'
      and u.id is distinct from auth.uid();
end $$;
revoke execute on function public.queue_alert(text, bigint, text) from public, anon, authenticated;
