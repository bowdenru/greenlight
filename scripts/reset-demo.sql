-- Reset Greenlight demo data to its starting state (run in the Supabase SQL editor).
-- Keeps staff logins and roles. Removes every post, version, review, promotion and history line,
-- then adds back the 5 demo posts (one in each status) and 5 demo promotions.
truncate public.reviews, public.versions, public.items, public.promotions, public.audit_log restart identity cascade;
select public.seed_demo();
