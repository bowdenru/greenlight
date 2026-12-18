-- Who's on it, and editable request details (until posted).

alter table public.items add column if not exists assignee uuid references public.profiles (id);

-- New drafts belong to whoever made them; requests start unassigned.
create or replace function public.item_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.status := case when public.my_role() = 'approver' then 'requested' else 'draft' end;
  new.assignee := case when new.status = 'draft' then auth.uid() end;
  new.posted_at := null;
  return new;
end $$;

-- Same rule as before; adds: pulling into Editing assigns the item, and posted items lock all details.
create or replace function public.item_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'archived' and (new.status is distinct from old.status or new.title is distinct from old.title
      or new.details is distinct from old.details or new.due_on is distinct from old.due_on) then
    raise exception 'Greenlight: "%" is archived and can''t be changed', old.title;
  end if;
  if old.status = 'posted' and new.status is distinct from 'archived'
     and (new.status is distinct from old.status or new.title is distinct from old.title or new.post_on is distinct from old.post_on
          or new.details is distinct from old.details or new.due_on is distinct from old.due_on or new.kind is distinct from old.kind) then
    raise exception 'Greenlight: "%" is already posted and can''t be changed (it can only be archived)', old.title;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'ready' then
      if not public.is_approved(new.id) then
        raise exception 'Greenlight rule: "%" is not approved. Its latest version needs an Approver''s sign-off with every brand check passed before it can be marked ready.', old.title
          using errcode = 'P0001';
      end if;
      perform public.log('status: ready', new.id);
    elsif new.status = 'posted' then
      if old.status <> 'ready' or not public.is_approved(new.id) then
        raise exception 'Greenlight: only an approved item that is ready to post can be marked posted';
      end if;
      new.posted_at := now();
      perform public.log('status: posted', new.id);
    elsif new.status = 'archived' then
      if old.status <> 'posted' then
        raise exception 'Greenlight: only a posted item can be archived';
      end if;
      perform public.log('status: archived', new.id);
    elsif new.status = 'draft' and old.status in ('requested', 'changes_needed') then
      if old.status = 'requested' or new.assignee is null then new.assignee := auth.uid(); end if;
      perform public.log('status: editing', new.id);
    elsif pg_trigger_depth() < 2 then
      raise exception 'Greenlight: status "%" is set by submitting a new version or reviewing, not by hand', new.status;
    end if;
  end if;
  new.id := old.id; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end $$;
