-- Digest alerts: board changes are collected here, and a job every 30 minutes sends each person
-- one summary email. Nobody is told about their own changes; demo logins are skipped.

create table if not exists public.alert_queue (
  id bigint generated always as identity primary key,
  recipient text not null,
  item_id bigint references public.items (id) on delete cascade,
  line text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.alert_queue enable row level security;
revoke all on public.alert_queue from anon, authenticated;

-- One-row table holding the hash of the digest job's secret. Nobody but the database reads it.
create table if not exists public.digest_secret (hash text not null);
alter table public.digest_secret enable row level security;
revoke all on public.digest_secret from anon, authenticated;

-- Queue a line for everyone in a role, except whoever made the change.
create or replace function public.queue_alert(p_role text, p_item bigint, p_line text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.alert_queue (recipient, item_id, line)
    select u.email, p_item, p_line
    from auth.users u join public.profiles p on p.id = u.id
    where p.role = p_role and u.email is not null and u.email not like '%@greenlight.demo'
      and u.id is distinct from auth.uid();
end $$;
revoke execute on function public.queue_alert(text, bigint, text) from public, anon, authenticated;

create or replace function public.alert_on_version() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text; who text;
begin
  select title into t from public.items where id = new.item_id;
  select name into who from public.profiles where id = new.submitted_by;
  perform public.queue_alert('approver', new.item_id, format('%s submitted v%s of "%s" for review', coalesce(who, 'Someone'), new.number, t));
  return null;
end $$;
drop trigger if exists versions_alert on public.versions;
create trigger versions_alert after insert on public.versions for each row execute function public.alert_on_version();

create or replace function public.alert_on_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text; it bigint; who text;
begin
  select i.title, i.id into t, it from public.items i join public.versions v on v.item_id = i.id where v.id = new.version_id;
  select name into who from public.profiles where id = new.reviewer;
  perform public.queue_alert('content_manager', it,
    case when new.decision = 'approved' then format('%s approved "%s"', coalesce(who, 'An Approver'), t)
         else format('%s sent "%s" to revision: %s', coalesce(who, 'An Approver'), t, new.note) end);
  return null;
end $$;
drop trigger if exists reviews_alert on public.reviews;
create trigger reviews_alert after insert on public.reviews for each row execute function public.alert_on_review();

create or replace function public.alert_on_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if new.status = 'requested' then
    select name into who from public.profiles where id = auth.uid();
    perform public.queue_alert('content_manager', new.id,
      format('%s filed a new request: "%s"%s', coalesce(who, 'An Approver'), new.title,
        case when new.due_on is not null then ', due ' || to_char(new.due_on, 'Mon DD') else '' end));
  end if;
  return null;
end $$;
drop trigger if exists items_alert on public.items;
create trigger items_alert after insert on public.items for each row execute function public.alert_on_request();

create or replace function public.alert_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text; it bigint; who text; role text;
begin
  select i.title, i.id into t, it from public.items i join public.versions v on v.item_id = i.id where v.id = new.version_id;
  select name, p.role into who, role from public.profiles p where id = new.author;
  perform public.queue_alert(case when role = 'approver' then 'content_manager' else 'approver' end, it,
    format('%s commented on "%s"%s: %s', coalesce(who, 'Someone'), t,
      case when new.at_seconds is not null then format(' at %s:%s', floor(new.at_seconds / 60)::int, lpad((floor(new.at_seconds)::int % 60)::text, 2, '0')) else '' end,
      left(new.body, 140)));
  return null;
end $$;
drop trigger if exists comments_alert on public.comments;
create trigger comments_alert after insert on public.comments for each row execute function public.alert_on_comment();

-- The digest job (every 30 minutes) collects what's waiting, grouped per person, and marks it sent.
create or replace function public.take_digest(p_secret text)
returns table (recipient text, lines text[], first_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.digest_secret where hash = encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')) then
    raise exception 'Greenlight: not allowed';
  end if;
  return query
    with taken as (
      update public.alert_queue q set sent_at = now() where q.sent_at is null returning q.recipient, q.line, q.created_at, q.id
    )
    select t.recipient, array_agg(t.line order by t.id), min(t.created_at) from taken t group by t.recipient;
end $$;
revoke execute on function public.take_digest(text) from public;
grant execute on function public.take_digest(text) to anon, authenticated;
