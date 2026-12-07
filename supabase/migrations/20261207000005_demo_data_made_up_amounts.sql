-- Demo data with made-up amounts only (the course video rules: no real names, customers or amounts on screen).
-- Replaces the trade-show figures from the interview and the real snowbird price.
create or replace function public.seed_demo() returns void
language plpgsql security definer set search_path = public as $$
declare
  gm uuid; agm uuid; ops uuid; cm uuid;
  p_rv bigint; p_snow bigint; p_val bigint; p_bf bigint; p_12 bigint;
  i bigint; v bigint;
begin
  select id into gm from profiles where name = 'Gina (GM)';
  select id into agm from profiles where name = 'Alex (AGM)';
  select id into ops from profiles where name = 'Owen (Ops)';
  select id into cm from profiles where name = 'Casey (Content)';
  if gm is null or agm is null or ops is null or cm is null or exists (select 1 from items) then
    return;
  end if;

  insert into promotions (name, promo_code, starts_on, ends_on, ad_spend, revenue, created_by) values
    ('Trade show booth', 'EXPO26', '2026-02-02', '2026-02-15', 9500, 700, cm) returning id into p_rv;
  insert into promotions (name, promo_code, starts_on, ends_on, ad_spend, revenue, created_by) values
    ('Gift of Adventure (Valentine''s)', 'GIFTADV', '2026-02-07', '2026-02-20', 800, 3200, cm) returning id into p_val;
  insert into promotions (name, promo_code, starts_on, ends_on, ad_spend, revenue, created_by) values
    ('Snowbird monthly stay', 'SNOWBIRD', '2026-10-01', '2026-10-14', 2400, 9100, cm) returning id into p_snow;
  insert into promotions (name, promo_code, starts_on, ends_on, ad_spend, revenue, created_by) values
    ('Black Friday', 'BF2026', '2026-11-27', '2026-12-10', 1500, null, cm) returning id into p_bf;
  insert into promotions (name, promo_code, starts_on, ends_on, ad_spend, revenue, created_by) values
    ('12 Days of Christmas', '12DAYS', '2026-12-12', '2026-12-25', 1200, null, cm) returning id into p_12;

  -- Ready to post: approved v1, then marked ready
  insert into items (title, platforms, post_on, promotion_id, created_by)
    values ('Black Friday story', 'Instagram, Facebook', '2026-11-27', p_bf, cm) returning id into i;
  insert into versions (item_id, caption, media_url, submitted_by, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
    values (i, 'Black Friday at the park: lock in next summer for less.', 'https://drive.example/demo/bf-story.mp4', cm, true, true, true, true, true) returning id into v;
  insert into reviews (version_id, reviewer, decision, note) values (v, gm, 'approved', 'Good to go.');
  update items set status = 'ready' where id = i;

  -- Approved, not yet marked ready
  insert into items (title, platforms, post_on, promotion_id, created_by)
    values ('Snowbird monthly stay reel', 'Instagram, Facebook, TikTok, YouTube', '2026-12-03', p_snow, cm) returning id into i;
  insert into versions (item_id, caption, media_url, submitted_by, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
    values (i, 'Spend the winter in Zion with one simple monthly rate.', 'https://drive.example/demo/snowbird-v1.mp4', cm, true, false, true, true, true) returning id into v;
  insert into reviews (version_id, reviewer, decision, note) values (v, agm, 'changes_needed', 'Slides are in the background at 0:04. Cut that shot.');
  insert into versions (item_id, caption, media_url, submitted_by, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
    values (i, 'Spend the winter in Zion with one simple monthly rate.', 'https://drive.example/demo/snowbird-v2.mp4', cm, true, true, true, true, true) returning id into v;
  insert into reviews (version_id, reviewer, decision, note) values (v, agm, 'approved', 'Slides are gone. Approved.');

  -- Waiting for review
  insert into items (title, platforms, post_on, promotion_id, created_by)
    values ('12 Days of Christmas launch post', 'Instagram, Facebook', '2026-12-12', p_12, cm) returning id into i;
  insert into versions (item_id, caption, media_url, submitted_by, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
    values (i, '12 days, 12 deals. Day 1 starts now.', 'https://drive.example/demo/12days.png', cm, true, true, true, true, true);

  -- Sent back: a failed brand check
  insert into items (title, platforms, post_on, created_by)
    values ('Hot tub winter static', 'Instagram', '2026-12-08', cm) returning id into i;
  insert into versions (item_id, caption, media_url, submitted_by, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
    values (i, 'Steam rising, red rock all around.', 'https://drive.example/demo/hottub.png', cm, false, true, true, true, true) returning id into v;
  insert into reviews (version_id, reviewer, decision, note) values (v, ops, 'changes_needed', 'The sky was replaced with AI. Real photos only.');

  -- Draft
  insert into items (title, platforms, post_on, created_by)
    values ('Pickleball court reveal', 'TikTok, YouTube', '2026-12-15', cm);
end $$;
revoke execute on function public.seed_demo() from public, anon, authenticated;
