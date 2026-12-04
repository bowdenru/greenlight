-- Personal Claude connector keys: each staff member connects their own Claude to Greenlight,
-- and it acts as them, with only their role's powers. The key is shown once and stored as a hash.
-- The MCP server calls these functions with the key; each one checks the key, then runs as its
-- owner (auth.uid() = owner), so every Greenlight rule and trigger applies exactly as in the app.

create extension if not exists pgcrypto with schema extensions;

create table public.mcp_keys (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default 'Claude',
  key_hash text not null unique,
  key_hint text not null,                -- last 4 characters, to tell keys apart
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.mcp_keys enable row level security;
revoke all on public.mcp_keys from anon, authenticated;
grant select (id, user_id, label, key_hint, created_at, last_used_at, revoked_at) on public.mcp_keys to authenticated;
create policy "see your own keys, approvers see all" on public.mcp_keys for select to authenticated
  using (user_id = auth.uid() or public.my_role() = 'approver');

create or replace function public.key_hash(p_key text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(p_key, 'sha256'), 'hex')
$$;

create or replace function public.create_mcp_key(p_label text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare k text;
begin
  if public.my_role() is null then raise exception 'Greenlight: only staff can create a Claude key'; end if;
  k := 'gl_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.mcp_keys (user_id, label, key_hash, key_hint)
    values (auth.uid(), coalesce(nullif(trim(p_label), ''), 'Claude'), public.key_hash(k), right(k, 4));
  perform public.log('claude key created', null, jsonb_build_object('label', p_label));
  return k;
end $$;

create or replace function public.revoke_mcp_key(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select user_id into owner from public.mcp_keys where id = p_id;
  if owner is null then raise exception 'Greenlight: no such key'; end if;
  if owner <> auth.uid() and public.my_role() is distinct from 'approver' then
    raise exception 'Greenlight: only the key''s owner or an Approver can revoke it';
  end if;
  update public.mcp_keys set revoked_at = now() where id = p_id and revoked_at is null;
  perform public.log('claude key revoked', null, jsonb_build_object('key', p_id));
end $$;

-- Check a key and act as its owner for the rest of this call. Returns the owner's profile.
create or replace function public.mcp_act(p_key text) returns public.profiles
language plpgsql security definer set search_path = public as $$
declare k public.mcp_keys; p public.profiles;
begin
  select * into k from public.mcp_keys where key_hash = public.key_hash(coalesce(p_key, ''));
  if k.id is null or k.revoked_at is not null then
    raise exception 'Greenlight: not a valid Greenlight key (it may have been revoked)';
  end if;
  select * into p from public.profiles where id = k.user_id;
  if p.id is null then raise exception 'Greenlight: this key''s owner no longer has access'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', p.id, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p.id::text, true);
  update public.mcp_keys set last_used_at = now() where id = k.id;
  return p;
end $$;
revoke execute on function public.mcp_act(text) from public, anon, authenticated;

create or replace function public.mcp_whoami(p_key text) returns table (name text, role text)
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  p := public.mcp_act(p_key);
  return query select p.name, p.role;
end $$;

create or replace function public.mcp_list_items(p_key text, p_status text)
returns table (id bigint, title text, status text, post_on date, latest int, caption text, failed_checks text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.mcp_act(p_key);
  return query
    select i.id, i.title, i.status, i.post_on, v.number, v.caption,
           nullif(concat_ws('; ',
             case when v.id is not null and not v.check_real_photos then 'real photos only' end,
             case when v.id is not null and not v.check_no_closed then 'no closed attractions' end,
             case when v.id is not null and not v.check_brand then 'brand fonts and colors' end,
             case when v.id is not null and not v.check_legal then 'legal line' end,
             case when v.id is not null and not v.check_safe_area then '4:5 safe area' end), '')
    from public.items i
    left join lateral (select * from public.versions x where x.item_id = i.id order by x.number desc limit 1) v on true
    where p_status is null or i.status = p_status
    order by i.post_on nulls last, i.id;
end $$;

create or replace function public.mcp_submit_version(p_key text, p_item bigint, p_caption text, p_media text,
  c_real boolean, c_closed boolean, c_brand boolean, c_legal boolean, c_safe boolean) returns int
language plpgsql security definer set search_path = public as $$
declare p public.profiles; n int;
begin
  p := public.mcp_act(p_key);
  if p.role <> 'content_manager' then raise exception 'Greenlight: only the Content Manager can submit versions'; end if;
  insert into public.versions (item_id, caption, media_url, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
    values (p_item, coalesce(p_caption, ''), p_media, coalesce(c_real, false), coalesce(c_closed, false), coalesce(c_brand, false), coalesce(c_legal, false), coalesce(c_safe, false))
    returning number into n;
  return n;
end $$;

create or replace function public.mcp_mark_ready(p_key text, p_item bigint) returns text
language plpgsql security definer set search_path = public as $$
declare p public.profiles; s text;
begin
  p := public.mcp_act(p_key);
  if p.role <> 'content_manager' then raise exception 'Greenlight: only the Content Manager can mark posts ready'; end if;
  update public.items set status = 'ready' where id = p_item returning status into s;
  if s is null then raise exception 'Greenlight: item % was not found', p_item; end if;
  return s;
end $$;

create or replace function public.mcp_review(p_key text, p_item bigint, p_decision text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare p public.profiles; v bigint;
begin
  p := public.mcp_act(p_key);
  if p.role <> 'approver' then raise exception 'Greenlight: only an Approver can approve or send back'; end if;
  select id into v from public.versions where item_id = p_item order by number desc limit 1;
  if v is null then raise exception 'Greenlight: item % has no version to review', p_item; end if;
  insert into public.reviews (version_id, decision, note) values (v, p_decision, coalesce(p_note, ''));
  return (select status from public.items where id = p_item);
end $$;

revoke execute on function public.create_mcp_key(text), public.revoke_mcp_key(bigint) from public, anon;
grant execute on function public.create_mcp_key(text), public.revoke_mcp_key(bigint) to authenticated;
revoke execute on function public.mcp_whoami(text), public.mcp_list_items(text, text),
  public.mcp_submit_version(text, bigint, text, text, boolean, boolean, boolean, boolean, boolean),
  public.mcp_mark_ready(text, bigint), public.mcp_review(text, bigint, text, text) from public;
-- The key is the credential, so signed-out callers (the MCP server) may call these.
grant execute on function public.mcp_whoami(text), public.mcp_list_items(text, text),
  public.mcp_submit_version(text, bigint, text, text, boolean, boolean, boolean, boolean, boolean),
  public.mcp_mark_ready(text, bigint), public.mcp_review(text, bigint, text, text) to anon, authenticated;
