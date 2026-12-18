-- Claude connector: create items, edit details, read everything about one item, and comment.
-- Each call acts as the key's owner (mcp_act), so every database rule still applies.

create or replace function public.mcp_create_item(p_key text, p_title text, p_kind text, p_due date, p_post date,
  p_platforms text, p_details text) returns bigint
language plpgsql security definer set search_path = public as $$
declare p public.profiles; new_id bigint;
begin
  p := public.mcp_act(p_key);
  if coalesce(btrim(p_title), '') = '' then raise exception 'Greenlight: give the item a name'; end if;
  insert into public.items (title, kind, due_on, post_on, platforms, details, created_by)
    values (btrim(p_title), coalesce(nullif(p_kind, ''), 'other'), p_due, p_post, coalesce(p_platforms, ''), coalesce(p_details, ''), p.id)
    returning id into new_id;
  return new_id;
end $$;

-- Pass null for anything that should stay as it is.
create or replace function public.mcp_update_item(p_key text, p_item bigint, p_title text, p_kind text, p_due date,
  p_post date, p_platforms text, p_details text) returns text
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  perform public.mcp_act(p_key);
  update public.items set
      title = coalesce(nullif(btrim(p_title), ''), title),
      kind = coalesce(nullif(p_kind, ''), kind),
      due_on = coalesce(p_due, due_on),
      post_on = coalesce(p_post, post_on),
      platforms = coalesce(p_platforms, platforms),
      details = coalesce(p_details, details)
    where id = p_item
    returning status into s;
  if s is null then raise exception 'Greenlight: item % was not found', p_item; end if;
  return s;
end $$;

create or replace function public.mcp_get_item(p_key text, p_item bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j jsonb;
begin
  perform public.mcp_act(p_key);
  select jsonb_build_object(
    'id', i.id, 'title', i.title, 'status', i.status, 'kind', i.kind, 'due_on', i.due_on, 'post_on', i.post_on,
    'platforms', i.platforms, 'details', i.details,
    'assignee', (select name from public.profiles where id = i.assignee),
    'versions', coalesce((select jsonb_agg(jsonb_build_object(
        'number', v.number, 'caption', v.caption, 'media', v.media_url,
        'submitted_by', (select name from public.profiles where id = v.submitted_by), 'submitted_at', v.submitted_at,
        'checks', jsonb_build_object('real_footage', v.check_real_photos, 'no_closed_attractions', v.check_no_closed,
          'captions_correct', v.check_safe_area, 'brand_look', v.check_brand, 'offer_legal_line', v.check_legal),
        'reviews', coalesce((select jsonb_agg(jsonb_build_object('decision', r.decision, 'note', r.note,
            'by', (select name from public.profiles where id = r.reviewer), 'at', r.created_at) order by r.created_at)
          from public.reviews r where r.version_id = v.id), '[]'::jsonb)
      ) order by v.number) from public.versions v where v.item_id = i.id), '[]'::jsonb),
    'comments', coalesce((select jsonb_agg(jsonb_build_object(
        'version', v.number, 'at_seconds', c.at_seconds, 'note', c.body,
        'by', (select name from public.profiles where id = c.author), 'resolved', c.resolved_at is not null)
        order by v.number, c.at_seconds nulls last, c.id)
      from public.comments c join public.versions v on v.id = c.version_id where v.item_id = i.id), '[]'::jsonb)
  ) into j from public.items i where i.id = p_item;
  if j is null then raise exception 'Greenlight: item % was not found', p_item; end if;
  return j;
end $$;

-- Comment on the latest version (or a given version number), optionally pinned to a moment in seconds.
create or replace function public.mcp_add_comment(p_key text, p_item bigint, p_body text, p_at numeric, p_version int default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint; new_id bigint;
begin
  perform public.mcp_act(p_key);
  select id into v from public.versions where item_id = p_item and (p_version is null or number = p_version)
    order by number desc limit 1;
  if v is null then raise exception 'Greenlight: item % has no version to comment on yet', p_item; end if;
  insert into public.comments (version_id, at_seconds, body) values (v, p_at, p_body) returning id into new_id;
  return new_id;
end $$;

-- Same list as before, with the checklist named for video.
create or replace function public.mcp_list_items(p_key text, p_status text)
returns table (id bigint, title text, status text, post_on date, latest int, caption text, failed_checks text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.mcp_act(p_key);
  return query
    select i.id, i.title, i.status, i.post_on, v.number, v.caption,
           nullif(concat_ws('; ',
             case when v.id is not null and not v.check_real_photos then 'real footage only' end,
             case when v.id is not null and not v.check_no_closed then 'no closed attractions' end,
             case when v.id is not null and not v.check_safe_area then 'captions correct' end,
             case when v.id is not null and not v.check_brand then 'brand look' end,
             case when v.id is not null and not v.check_legal then 'offer/legal line' end), '')
    from public.items i
    left join lateral (select * from public.versions x where x.item_id = i.id order by x.number desc limit 1) v on true
    where p_status is null or i.status = p_status
    order by i.post_on nulls last, i.id;
end $$;

revoke execute on function public.mcp_create_item(text, text, text, date, date, text, text),
  public.mcp_update_item(text, bigint, text, text, date, date, text, text),
  public.mcp_get_item(text, bigint), public.mcp_add_comment(text, bigint, text, numeric, int) from public;
-- The key is the credential, so the MCP server (signed out) may call these.
grant execute on function public.mcp_create_item(text, text, text, date, date, text, text),
  public.mcp_update_item(text, bigint, text, text, date, date, text, text),
  public.mcp_get_item(text, bigint), public.mcp_add_comment(text, bigint, text, numeric, int) to anon, authenticated;
