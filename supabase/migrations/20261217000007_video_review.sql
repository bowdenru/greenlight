-- Phase 2: video review. Files live in a private "media" bucket; comments can be pinned
-- to a moment in a version. Comments are never edited or deleted, only marked resolved.

-- 1. Comments
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  version_id bigint not null references public.versions (id),
  at_seconds numeric(10,2) check (at_seconds is null or at_seconds >= 0),
  body text not null check (btrim(body) <> ''),
  author uuid not null default auth.uid() references public.profiles (id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id)
);
create index if not exists comments_version on public.comments (version_id);
alter table public.comments enable row level security;
revoke all on public.comments from anon;
revoke update, delete on public.comments from authenticated;
grant select on public.comments to authenticated;
grant insert (version_id, at_seconds, body) on public.comments to authenticated;
drop policy if exists "staff read comments" on public.comments;
create policy "staff read comments" on public.comments for select to authenticated using (public.my_role() is not null);
drop policy if exists "staff add comments" on public.comments;
create policy "staff add comments" on public.comments for insert to authenticated
  with check (public.my_role() is not null and author = auth.uid());

create or replace function public.comment_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.author := coalesce(auth.uid(), new.author);
  new.created_at := now(); new.resolved_at := null; new.resolved_by := null;
  return new;
end $$;
drop trigger if exists comments_before on public.comments;
create trigger comments_before before insert on public.comments
  for each row execute function public.comment_before();

-- Marking resolved (or reopening) is the only change allowed, and only through this function.
create or replace function public.resolve_comment(p_id bigint, p_resolved boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() is null then raise exception 'Greenlight: you need access to do that'; end if;
  update public.comments
     set resolved_at = case when p_resolved then now() end,
         resolved_by = case when p_resolved then auth.uid() end
   where id = p_id;
end $$;
revoke execute on function public.resolve_comment(bigint, boolean) from public, anon;
grant execute on function public.resolve_comment(bigint, boolean) to authenticated;

create or replace function public.comment_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.log('comment', (select item_id from public.versions where id = new.version_id),
    jsonb_build_object('at', new.at_seconds, 'note', left(new.body, 200)));
  return null;
end $$;
drop trigger if exists comments_log on public.comments;
create trigger comments_log after insert on public.comments
  for each row execute function public.comment_log();

-- 2. Private media bucket (videos and photos). 50 MB on the free plan; raise it on Pro.
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "staff upload media" on storage.objects;
create policy "staff upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.my_role() is not null);
drop policy if exists "staff read media" on storage.objects;
create policy "staff read media" on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.my_role() is not null);
