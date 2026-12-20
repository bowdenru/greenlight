-- 12/20/2026: every posted (or scheduled) video is copied into the park's Drive folder.
-- One row per item: which Drive file Greenlight made for it. Has no part in the approval rule.
create table if not exists public.drive_files (
  item_id bigint primary key references public.items(id) on delete cascade,
  file_id text not null,
  link text not null,
  path text not null,
  filed_at timestamptz not null default now(),
  filed_by uuid not null default auth.uid() references auth.users(id)
);
alter table public.drive_files enable row level security;

drop policy if exists "staff read drive files" on public.drive_files;
create policy "staff read drive files" on public.drive_files for select to authenticated
  using (public.my_role() is not null);
drop policy if exists "staff file videos" on public.drive_files;
create policy "staff file videos" on public.drive_files for insert to authenticated
  with check (public.my_role() is not null and filed_by = auth.uid()
    and (select status from public.items where id = item_id) in ('scheduled', 'posted', 'archived'));
-- Unscheduling takes the copy back out, so the Content Manager can remove a row while it's scheduled.
drop policy if exists "cm unfiles scheduled videos" on public.drive_files;
create policy "cm unfiles scheduled videos" on public.drive_files for delete to authenticated
  using (public.my_role() = 'content_manager');
grant select, insert, delete on public.drive_files to authenticated;
