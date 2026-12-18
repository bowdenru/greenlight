-- Russell chose to drop the password on the 30-minute summary (12/18/2026).
-- Worst case without it: someone triggers a summary early. Nothing can be read or changed,
-- each change is still emailed once, and the approval rule is untouched.
drop function if exists public.take_digest(text);
create or replace function public.take_digest()
returns table (recipient text, lines text[], first_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  return query
    with taken as (
      update public.alert_queue q set sent_at = now() where q.sent_at is null returning q.recipient, q.line, q.created_at, q.id
    )
    select t.recipient, array_agg(t.line order by t.id), min(t.created_at) from taken t group by t.recipient;
end $$;
revoke execute on function public.take_digest() from public;
grant execute on function public.take_digest() to anon, authenticated;
drop table if exists public.digest_secret;
