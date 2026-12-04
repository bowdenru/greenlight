-- Hardening for real use (see docs/audit-2026-12-03.md).
-- 1. Only people with a Greenlight role can read or add anything (a stray sign-up sees nothing).
-- 2. Approving a ready item again keeps it ready; sending it back still pulls it out.
-- 3. A double-clicked submit can't create a duplicate version.
-- 4. Approvers give new staff a role (and remove it) without SQL.
-- 5. Signed-out visitors can't call the helper functions.

-- ── 1. Reading needs a role ───────────────────────────────────────────────
drop policy "signed-in users read profiles" on public.profiles;
drop policy "signed-in users read promotions" on public.promotions;
drop policy "signed-in users read items" on public.items;
drop policy "signed-in users read versions" on public.versions;
drop policy "signed-in users read reviews" on public.reviews;
drop policy "signed-in users read the audit log" on public.audit_log;

create policy "staff read profiles" on public.profiles for select to authenticated using (public.my_role() is not null);
create policy "staff read promotions" on public.promotions for select to authenticated using (public.my_role() is not null);
create policy "staff read items" on public.items for select to authenticated using (public.my_role() is not null);
create policy "staff read versions" on public.versions for select to authenticated using (public.my_role() is not null);
create policy "staff read reviews" on public.reviews for select to authenticated using (public.my_role() is not null);
create policy "staff read the audit log" on public.audit_log for select to authenticated using (public.my_role() is not null);

-- ── 2. Re-approving a ready item keeps it ready ───────────────────────────
create or replace function public.review_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare item bigint; current text;
begin
  select v.item_id, i.status into item, current
    from public.versions v join public.items i on i.id = v.item_id where v.id = new.version_id;
  if not (current = 'ready' and new.decision = 'approved') then
    update public.items set status = new.decision, updated_at = now() where id = item;
  end if;
  perform public.log('review: ' || new.decision, item, jsonb_build_object('note', new.note));
  return null;
end $$;

-- ── 3. No duplicate versions from a double click ──────────────────────────
create or replace function public.version_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare prev public.versions;
begin
  new.submitted_by := coalesce(auth.uid(), new.submitted_by);
  if new.submitted_by is null then
    raise exception 'Greenlight: a version needs a submitter';
  end if;
  perform 1 from public.items where id = new.item_id for update;
  select * into prev from public.versions where item_id = new.item_id order by number desc limit 1;
  if prev.id is not null
     and prev.submitted_by = new.submitted_by
     and prev.submitted_at > now() - interval '30 seconds'
     and not exists (select 1 from public.reviews r where r.version_id = prev.id)
     and prev.caption is not distinct from new.caption
     and prev.media_url is not distinct from new.media_url
     and (prev.check_real_photos, prev.check_no_closed, prev.check_brand, prev.check_legal, prev.check_safe_area)
         = (new.check_real_photos, new.check_no_closed, new.check_brand, new.check_legal, new.check_safe_area) then
    raise exception 'Greenlight: this exact version was already submitted a moment ago (v%)', prev.number;
  end if;
  new.number := coalesce(prev.number, 0) + 1;
  new.submitted_at := now();
  return new;
end $$;

-- ── 4. Giving staff access ────────────────────────────────────────────────
create or replace function public.pending_users()
returns table (id uuid, email text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if public.my_role() is distinct from 'approver' then
    raise exception 'Greenlight: only an Approver can see who is waiting for access';
  end if;
  return query
    select u.id, u.email::text, u.created_at from auth.users u
    where not exists (select 1 from public.profiles p where p.id = u.id)
    order by u.created_at desc;
end $$;

create or replace function public.set_role(p_user uuid, p_name text, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'approver' then
    raise exception 'Greenlight: only an Approver can give someone access';
  end if;
  if p_role not in ('approver', 'content_manager') then
    raise exception 'Greenlight: role must be approver or content_manager';
  end if;
  if p_user = auth.uid() and p_role <> 'approver' then
    raise exception 'Greenlight: you cannot remove your own access';
  end if;
  insert into public.profiles (id, name, role) values (p_user, coalesce(nullif(trim(p_name), ''), 'New staff'), p_role)
    on conflict (id) do update set name = excluded.name, role = excluded.role;
  perform public.log('access: ' || p_role, null, jsonb_build_object('user', p_user, 'name', p_name));
end $$;

create or replace function public.remove_access(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is distinct from 'approver' then
    raise exception 'Greenlight: only an Approver can remove access';
  end if;
  if p_user = auth.uid() then
    raise exception 'Greenlight: you cannot remove your own access';
  end if;
  delete from public.profiles where id = p_user;
  perform public.log('access removed', null, jsonb_build_object('user', p_user));
end $$;

-- ── 5. Helper functions are for signed-in staff only ─────────────────────
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.is_approved(bigint) from public, anon;
revoke execute on function public.pending_users() from public, anon;
revoke execute on function public.set_role(uuid, text, text) from public, anon;
revoke execute on function public.remove_access(uuid) from public, anon;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_approved(bigint) to authenticated;
grant execute on function public.pending_users() to authenticated;
grant execute on function public.set_role(uuid, text, text) to authenticated;
grant execute on function public.remove_access(uuid) to authenticated;
