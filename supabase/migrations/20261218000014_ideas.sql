-- Ideas: the step before Request. Paste ideas from any AI (ChatGPT, Grok, Claude...) and anyone
-- signed in can turn one into a Request. Promoting never skips ahead: it always lands in Request,
-- so the approval rule is untouched. Ideas are never edited or deleted, only promoted or dismissed.
create table public.ideas (
  id bigint generated always as identity primary key,
  body text not null check (length(btrim(body)) between 3 and 4000),
  source text not null default '' check (length(source) <= 60),
  created_by uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  item_id bigint references public.items (id),
  dismissed_at timestamptz,
  dismissed_by uuid references public.profiles (id)
);
alter table public.ideas enable row level security;
create policy "staff read ideas" on public.ideas for select to authenticated using (public.my_role() is not null);
create policy "staff add ideas" on public.ideas for insert to authenticated
  with check (public.my_role() is not null and created_by = auth.uid() and item_id is null and dismissed_at is null);
grant select, insert on public.ideas to authenticated;
revoke update, delete on public.ideas from authenticated, anon;

-- A promoted idea always enters as a Request, whoever promotes it.
create or replace function public.item_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := case when public.my_role() = 'approver' or current_setting('greenlight.from_idea', true) = 'on'
                     then 'requested' else 'draft' end;
  new.assignee := case when new.status = 'draft' then auth.uid() end;
  new.posted_at := null;
  return new;
end $$;

create or replace function public.promote_idea(p_idea bigint, p_title text) returns bigint
language plpgsql security definer set search_path = public as $$
declare i public.ideas; new_id bigint;
begin
  if public.my_role() is null then raise exception 'Greenlight: sign in as staff to use ideas'; end if;
  select * into i from public.ideas where id = p_idea for update;
  if not found then raise exception 'Greenlight: that idea does not exist'; end if;
  if i.item_id is not null then raise exception 'Greenlight: that idea is already a request'; end if;
  if i.dismissed_at is not null then raise exception 'Greenlight: that idea was dismissed'; end if;
  perform set_config('greenlight.from_idea', 'on', true);
  insert into public.items (title, kind, details, created_by)
    values (coalesce(nullif(btrim(p_title), ''), left(split_part(i.body, E'\n', 1), 80)), 'short_form',
            i.body || case when i.source <> '' then E'\n\n(Idea from ' || i.source || ')' else '' end, auth.uid())
    returning id into new_id;
  perform set_config('greenlight.from_idea', 'off', true);
  update public.ideas set item_id = new_id where id = p_idea;
  return new_id;
end $$;

create or replace function public.dismiss_idea(p_idea bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Greenlight: sign in as staff to use ideas'; end if;
  update public.ideas set dismissed_at = now(), dismissed_by = auth.uid()
    where id = p_idea and item_id is null and dismissed_at is null;
  if not found then raise exception 'Greenlight: that idea is already used or dismissed'; end if;
end $$;

revoke execute on function public.promote_idea(bigint, text), public.dismiss_idea(bigint) from public, anon;
grant execute on function public.promote_idea(bigint, text), public.dismiss_idea(bigint) to authenticated;
