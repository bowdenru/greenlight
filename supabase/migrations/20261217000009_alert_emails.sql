-- Email alerts: staff can look up the emails of everyone in a role (to notify them).
-- Demo logins (@greenlight.demo) are skipped: those addresses don't exist.
create or replace function public.alert_emails(p_role text) returns table (email text)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Greenlight: you need access to do that'; end if;
  return query select u.email::text from auth.users u join public.profiles p on p.id = u.id
    where p.role = p_role and u.email is not null
      and u.email not like '%@greenlight.demo';   -- demo logins are made-up addresses
end $$;
revoke execute on function public.alert_emails(text) from public, anon;
grant execute on function public.alert_emails(text) to authenticated;
