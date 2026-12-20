// Database tests for the Greenlight rule (SPEC.md, "Done means" 1–10).
// Each test acts as a real signed-in user: role `authenticated` with a JWT subject,
// the same way Supabase runs requests from the web app and the MCP server.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';

const ADMIN_URL = process.env.TEST_ADMIN_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';
const DB = 'greenlight_test';
const dbUrl = ADMIN_URL.replace(/\/[^/]*$/, `/${DB}`);

const U = {
  gm: '00000000-0000-0000-0000-0000000000a1',
  agm: '00000000-0000-0000-0000-0000000000a2',
  cm: '00000000-0000-0000-0000-0000000000c1',
  cmApprover: '00000000-0000-0000-0000-0000000000a3', // an approver who also submits
};
const ALL_PASS = { check_real_photos: true, check_no_closed: true, check_brand: true, check_legal: true, check_safe_area: true };

let admin;

async function as(user, fn) {
  const c = new pg.Client({ connectionString: dbUrl });
  await c.connect();
  try {
    await c.query('begin');
    if (user) {
      await c.query('set local role authenticated');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: user, role: 'authenticated' })]);
    } else {
      await c.query('set local role anon');
    }
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    await c.end();
  }
}

const one = async (c, sql, args) => (await c.query(sql, args)).rows[0];

async function newItem(user = U.cm) {
  return as(user, (c) => one(c, `insert into items (title, platforms) values ('Snowbird $699 reel', 'instagram,tiktok') returning *`));
}
async function submit(itemId, checks = ALL_PASS, user = U.cm) {
  return as(user, (c) => one(c,
    `insert into versions (item_id, caption, media_url, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
     values ($1, 'Winter at the park', 'https://drive.example/demo.mp4', $2, $3, $4, $5, $6) returning *`,
    [itemId, checks.check_real_photos, checks.check_no_closed, checks.check_brand, checks.check_legal, checks.check_safe_area]));
}
async function review(versionId, decision, user = U.gm) {
  return as(user, (c) => one(c, `insert into reviews (version_id, decision, note) values ($1, $2, 'demo') returning *`, [versionId, decision]));
}
async function status(itemId) {
  return (await one(admin, 'select status from items where id = $1', [itemId])).status;
}
async function markReady(itemId, user = U.cm) {
  return as(user, (c) => one(c, `update items set status = 'ready' where id = $1 returning status`, [itemId]));
}

before(async () => {
  const root = new pg.Client({ connectionString: ADMIN_URL });
  await root.connect();
  await root.query(`drop database if exists ${DB} with (force)`);
  await root.query(`create database ${DB}`);
  await root.end();
  admin = new pg.Client({ connectionString: dbUrl });
  await admin.connect();
  await admin.query(readFileSync('supabase/test/local-shim.sql', 'utf8'));
  for (const f of readdirSync('supabase/migrations').sort()) {
    await admin.query(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  }
  for (const [k, id] of Object.entries(U)) {
    await admin.query('insert into auth.users (id, email) values ($1, $2)', [id, `${k}@demo.test`]);
    await admin.query('insert into profiles (id, name, role) values ($1, $2, $3)',
      [id, k, k === 'cm' ? 'content_manager' : 'approver']);
  }
});

after(async () => { await admin?.end(); });

beforeEach(async () => {
  await admin.query('truncate reviews, versions, items, promotions, audit_log restart identity cascade');
  await admin.query(`do $$ begin if to_regclass('public.mcp_keys') is not null then truncate public.mcp_keys restart identity; end if; end $$`);
});

test('1. submitting v1 puts the item in review', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  assert.equal(v.number, 1);
  assert.equal(v.submitted_by, U.cm);
  assert.equal(await status(item.id), 'in_review');
});

test('2. an approver approves a fully passed v1, then it can be marked ready', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved');
  assert.equal(await status(item.id), 'approved');
  assert.equal((await markReady(item.id)).status, 'ready');
});

test('3. marking an in-review item ready is refused by the database', async () => {
  const item = await newItem();
  await submit(item.id);
  await assert.rejects(markReady(item.id), /not approved/i);
  assert.equal(await status(item.id), 'in_review');
});

test('4. approving a version with a failed brand check is refused', async () => {
  const item = await newItem();
  const v = await submit(item.id, { ...ALL_PASS, check_no_closed: false });
  await assert.rejects(review(v.id, 'approved'), /brand check/i);
  // sending it back is still allowed
  await review(v.id, 'changes_needed');
  assert.equal(await status(item.id), 'changes_needed');
});

test('5. a content manager cannot review', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await assert.rejects(review(v.id, 'approved', U.cm));
});

test('6. an approver cannot approve their own submission', async () => {
  // Approvers can't submit through the app (test 5's policy), so put a version
  // submitted by an approver straight into the database, as a direct connection could.
  const it = await newItem();
  const v = await one(admin, `insert into versions (item_id, caption, submitted_by, check_real_photos, check_no_closed, check_brand, check_legal, check_safe_area)
                              values ($1, 'self', $2, true, true, true, true, true) returning *`, [it.id, U.cmApprover]);
  assert.equal(v.submitted_by, U.cmApprover);
  await assert.rejects(review(v.id, 'approved', U.cmApprover), /own/i);
  await review(v.id, 'approved', U.gm);
  assert.equal(await status(it.id), 'approved');
});

test('7. a new version after approval goes back to review and blocks ready', async () => {
  const item = await newItem();
  const v1 = await submit(item.id);
  await review(v1.id, 'approved');
  const v2 = await submit(item.id);
  assert.equal(v2.number, 2);
  assert.equal(await status(item.id), 'in_review');
  await assert.rejects(markReady(item.id), /not approved/i);
  // approving the old version again is refused: approvals belong to the latest version
  await assert.rejects(review(v1.id, 'approved'), /latest/i);
  await review(v2.id, 'approved', U.agm);
  assert.equal((await markReady(item.id)).status, 'ready');
});

test('8. versions and reviews can never be changed or deleted, by anyone', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  const r = await review(v.id, 'changes_needed');
  await assert.rejects(as(U.cm, (c) => c.query(`update versions set caption = 'edited' where id = $1`, [v.id])));
  await assert.rejects(as(U.gm, (c) => c.query(`delete from reviews where id = $1`, [r.id])));
  // even the database owner (service key / direct connection) is refused
  await assert.rejects(admin.query(`update versions set check_legal = false where id = $1`, [v.id]), /insert-only/i);
  await assert.rejects(admin.query(`delete from versions where id = $1`, [v.id]), /insert-only/i);
});

test('8b. nobody can set approved or in_review by hand', async () => {
  const item = await newItem();
  await submit(item.id);
  await assert.rejects(as(U.cm, (c) => c.query(`update items set status = 'approved' where id = $1`, [item.id])));
  await assert.rejects(admin.query(`update items set status = 'approved' where id = $1`, [item.id]));
  await assert.rejects(admin.query(`update items set status = 'ready' where id = $1`, [item.id]), /not approved/i);
});

test('9. promotion ROI and keep/drop', async () => {
  await as(U.cm, (c) => c.query(`insert into promotions (name, promo_code, starts_on, ends_on, ad_spend, revenue) values
    ('Snowbird winter', 'SNOW699', '2026-10-01', '2026-10-14', 1000, 1500),
    ('RV show', 'RVSHOW', '2026-02-01', '2026-02-14', 15000, 1200),
    ('Running now', 'NOW', current_date - 3, current_date + 10, 500, 100),
    ('No results yet', 'NORES', '2026-03-01', '2026-03-14', 300, null)`));
  const rows = await as(U.gm, async (c) => (await c.query(`select promo_code, roi_percent, verdict from promotion_roi order by promo_code`)).rows);
  const by = Object.fromEntries(rows.map((r) => [r.promo_code, r]));
  assert.equal(Number(by.SNOW699.roi_percent), 50);
  assert.equal(by.SNOW699.verdict, 'keep');
  assert.equal(Number(by.RVSHOW.roi_percent), -92);
  assert.equal(by.RVSHOW.verdict, 'drop');
  assert.equal(by.NOW.verdict, 'too early');
  assert.equal(by.NORES.verdict, 'no results');
});

test('10. signed-out visitors see no records', async () => {
  const item = await newItem();
  await submit(item.id);
  for (const t of ['items', 'versions', 'reviews', 'promotions', 'profiles', 'audit_log']) {
    await assert.rejects(as(null, (c) => c.query(`select * from ${t}`)), /permission denied/i, t);
  }
});

test('every change is in the audit log', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved');
  await markReady(item.id);
  const { rows } = await admin.query(`select action from audit_log order by id`);
  assert.deepEqual(rows.map((r) => r.action), ['item created', 'version submitted', 'review: approved', 'status: ready']);
});

// ── Hardening for real use (migration 3) ─────────────────────────────────
const STRANGER = '00000000-0000-0000-0000-0000000000f1';
async function ensureStranger() {
  await admin.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com') on conflict do nothing`, [STRANGER]);
  await admin.query(`delete from profiles where id = $1`, [STRANGER]);
}

test('11. a signed-in user with no role sees nothing and can add nothing', async () => {
  await ensureStranger();
  const item = await newItem();
  await submit(item.id);
  const counts = await as(STRANGER, async (c) => {
    const out = {};
    for (const t of ['items', 'versions', 'reviews', 'promotions', 'profiles', 'audit_log']) {
      out[t] = (await c.query(`select count(*)::int n from ${t}`)).rows[0].n;
    }
    return out;
  });
  assert.deepEqual(counts, { items: 0, versions: 0, reviews: 0, promotions: 0, profiles: 0, audit_log: 0 });
  await assert.rejects(as(STRANGER, (c) => c.query(`insert into promotions (name, promo_code, starts_on, ends_on) values ('x','X1','2026-01-01','2026-01-14')`)));
});

test('12. approving a ready item again keeps it ready; sending it back pulls it out of ready', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved');
  await markReady(item.id);
  await review(v.id, 'approved', U.agm);
  assert.equal(await status(item.id), 'ready');
  await review(v.id, 'changes_needed', U.agm);
  assert.equal(await status(item.id), 'changes_needed');
  await assert.rejects(markReady(item.id), /not approved/i);
});

test('13. a double-clicked submit does not create a duplicate version', async () => {
  const item = await newItem();
  await submit(item.id);
  await assert.rejects(submit(item.id), /already submitted/i);
  const { rows } = await admin.query('select count(*)::int n from versions where item_id = $1', [item.id]);
  assert.equal(rows[0].n, 1);
});

test('14. approvers give new staff a role; content managers cannot; nobody removes their own access', async () => {
  await ensureStranger();
  const pending = await as(U.gm, async (c) => (await c.query('select email from pending_users()')).rows.map((r) => r.email));
  assert.ok(pending.includes('stranger@example.com'));
  await assert.rejects(as(U.cm, (c) => c.query(`select set_role($1, 'Sneaky', 'approver')`, [STRANGER])), /only an approver/i);
  await as(U.gm, (c) => c.query(`select set_role($1, 'Heather (Ops)', 'approver')`, [STRANGER]));
  assert.equal((await one(admin, 'select role from profiles where id = $1', [STRANGER])).role, 'approver');
  await assert.rejects(as(U.gm, (c) => c.query(`select remove_access($1)`, [U.gm])), /own access/i);
  await as(U.gm, (c) => c.query(`select remove_access($1)`, [STRANGER]));
  assert.equal((await admin.query('select 1 from profiles where id = $1', [STRANGER])).rowCount, 0);
});

test('15. signed-out visitors cannot call the database helper functions', async () => {
  for (const fn of ['my_role()', 'is_approved(1)', 'pending_users()']) {
    await assert.rejects(as(null, (c) => c.query(`select ${fn}`)), /permission denied/i, fn);
  }
});

// ── Personal Claude connector keys (migration 4) ─────────────────────────
const anonCall = (sql, args) => as(null, (c) => c.query(sql, args));

test('16. a personal Claude key is shown once, stored only as a hash, and identifies its owner', async () => {
  const key = (await as(U.cm, (c) => one(c, `select create_mcp_key('Casey laptop') as k`))).k;
  assert.match(key, /^gl_[0-9a-f]{48}$/);
  const stored = await admin.query('select * from mcp_keys');
  assert.equal(stored.rowCount, 1);
  assert.ok(!JSON.stringify(stored.rows[0]).includes(key.slice(3)), 'the key itself is not stored');
  const who = (await anonCall('select * from mcp_whoami($1)', [key])).rows[0];
  assert.deepEqual({ name: who.name, role: who.role }, { name: 'cm', role: 'content_manager' });
  await assert.rejects(anonCall('select * from mcp_whoami($1)', ['gl_' + '0'.repeat(48)]), /not a valid Greenlight key/i);
});

test('17. personal keys act as their owner, with only that role’s powers', async () => {
  const cmKey = (await as(U.cm, (c) => one(c, `select create_mcp_key('cm') as k`))).k;
  const gmKey = (await as(U.gm, (c) => one(c, `select create_mcp_key('gm') as k`))).k;
  const item = await newItem();
  const n = (await anonCall(`select mcp_submit_version($1, $2, 'From Claude', null, true, true, true, true, true) as n`, [cmKey, item.id])).rows[0].n;
  assert.equal(n, 1);
  assert.equal((await one(admin, 'select submitted_by from versions where item_id = $1', [item.id])).submitted_by, U.cm);
  await assert.rejects(anonCall('select mcp_mark_ready($1, $2)', [cmKey, item.id]), /not approved/i);
  await assert.rejects(anonCall(`select mcp_review($1, $2, 'approved', 'x')`, [cmKey, item.id]), /only an approver/i);
  await assert.rejects(anonCall(`select mcp_submit_version($1, $2, 'gm', null, true, true, true, true, true)`, [gmKey, item.id]), /only the content manager/i);
  await anonCall(`select mcp_review($1, $2, 'approved', 'Looks good, from Claude')`, [gmKey, item.id]);
  assert.equal((await one(admin, 'select reviewer from reviews')).reviewer, U.gm);
  assert.equal((await anonCall('select mcp_mark_ready($1, $2) as s', [cmKey, item.id])).rows[0].s, 'ready');
  const listed = (await anonCall('select * from mcp_list_items($1, null)', [gmKey])).rows;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].status, 'ready');
});

test('18. revoked keys stop working; only the owner or an Approver can revoke', async () => {
  const cmKey = (await as(U.cm, (c) => one(c, `select create_mcp_key('old laptop') as k`))).k;
  const id = (await one(admin, 'select id from mcp_keys order by id desc limit 1')).id;
  await assert.rejects(anonCall('select revoke_mcp_key($1)', [id]), /permission denied/i);
  await as(U.agm, (c) => c.query('select revoke_mcp_key($1)', [id]));
  await assert.rejects(anonCall('select * from mcp_whoami($1)', [cmKey]), /not a valid Greenlight key|revoked/i);
  await assert.rejects(anonCall('select * from mcp_list_items($1, null)', [cmKey]), /not a valid Greenlight key|revoked/i);
});

// ── Board (Phase 1): Request → Editing → Submitted → Revision → Approved → Posted → Archived ──
async function setStatus(itemId, st, user = U.cm) {
  return as(user, (c) => one(c, 'update items set status = $2 where id = $1 returning *', [itemId, st]));
}
async function postIt(itemId) {
  await markReady(itemId);
  return setStatus(itemId, 'posted');
}

test('19. only an approved (ready) item can be marked posted', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await assert.rejects(setStatus(item.id, 'posted'), /ready to post|approved/i);
  await review(v.id, 'approved');
  assert.equal((await postIt(item.id)).status, 'posted');
});

test('20. a posted item is locked; it can only move to archived, which is final', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved');
  await postIt(item.id);
  await assert.rejects(review(v.id, 'changes_needed', U.agm), /already posted/i);
  await assert.rejects(submit(item.id), /already posted/i);
  await assert.rejects(setStatus(item.id, 'ready'), /already posted/i);
  assert.equal((await setStatus(item.id, 'archived')).status, 'archived');
  await assert.rejects(setStatus(item.id, 'posted'), /archived/i);
});

test('21. sending something back needs a note saying what to change', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await assert.rejects(
    as(U.gm, (c) => c.query(`insert into reviews (version_id, decision, note) values ($1, 'changes_needed', '  ')`, [v.id])),
    /say what to change/i);
  assert.equal(await status(item.id), 'in_review');
});

test('22. nobody can create an item that is already approved, ready or posted', async () => {
  for (const st of ['approved', 'ready', 'posted', 'in_review']) {
    const it = await as(U.cm, (c) => one(c, `insert into items (title, status) values ('sneaky', $1) returning status`, [st]));
    assert.equal(it.status, 'draft', `inserting as ${st} must land in draft`);
  }
});

test('23. an approver files a request; the editor pulls it into editing', async () => {
  const req = await as(U.gm, (c) => one(c,
    `insert into items (title, kind, due_on, details) values ('Spring break reel', 'short_form', '2027-03-01', 'Families at the splash pad') returning *`));
  assert.equal(req.status, 'requested');
  assert.equal(req.kind, 'short_form');
  await assert.rejects(setStatus(req.id, 'in_review'), /not by hand|new version/i);
  assert.equal((await setStatus(req.id, 'draft')).status, 'draft');
  await submit(req.id);
  assert.equal(await status(req.id), 'in_review');
});

// ── Phase 2: video review comments and uploads ──────────────────────────────
const comment = (user, versionId, body, at = null) =>
  as(user, (c) => one(c, 'insert into comments (version_id, at_seconds, body) values ($1, $2, $3) returning *', [versionId, at, body]));

test('24. staff leave comments pinned to a moment; signed-out and no-role users cannot', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  const c1 = await comment(U.gm, v.id, 'Swap this shot for a real photo', 12.5);
  assert.equal(c1.author, U.gm);
  assert.equal(Number(c1.at_seconds), 12.5);
  await comment(U.cm, v.id, 'On it');
  await assert.rejects(comment(null, v.id, 'hi', 1), /permission denied|row-level security/i);
  const seen = await as(null, (c) => c.query('select * from comments')).then((r) => r.rows.length, () => 0);
  assert.equal(seen, 0, 'signed-out visitors see no comments');
  await assert.rejects(comment(U.gm, v.id, '   ', 3), /comment|empty|check/i);
  await assert.rejects(comment(U.gm, v.id, 'before the start', -1), /check|time/i);
});

test('25. comments cannot be edited or deleted; they can only be marked resolved', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  const c1 = await comment(U.gm, v.id, 'Music is too loud at the end', 40);
  await assert.rejects(as(U.gm, (c) => c.query(`update comments set body = 'changed' where id = $1`, [c1.id])), /permission denied|cannot be changed/i);
  await assert.rejects(as(U.gm, (c) => c.query('delete from comments where id = $1', [c1.id])), /permission denied|cannot be changed/i);
  await as(U.cm, (c) => c.query('select resolve_comment($1, true)', [c1.id]));
  const r = await one(admin, 'select resolved_by, resolved_at from comments where id = $1', [c1.id]);
  assert.equal(r.resolved_by, U.cm);
  assert.ok(r.resolved_at);
  await as(U.gm, (c) => c.query('select resolve_comment($1, false)', [c1.id]));
  assert.equal((await one(admin, 'select resolved_at from comments where id = $1', [c1.id])).resolved_at, null);
});

test('26. only staff can upload or view files in the media bucket', async () => {
  await admin.query('delete from storage.objects');
  await as(U.cm, (c) => c.query(`insert into storage.objects (bucket_id, name) values ('media', 'items/1/cut-v1.mp4')`));
  await assert.rejects(as(null, (c) => c.query(`insert into storage.objects (bucket_id, name) values ('media', 'x.mp4')`)), /row-level security|permission denied/i);
  await as(null, async (c) => assert.equal((await c.query(`select * from storage.objects where bucket_id = 'media'`)).rows.length, 0));
  await as(U.gm, async (c) => assert.equal((await c.query(`select * from storage.objects where bucket_id = 'media'`)).rows.length, 1));
});

// ── Requests: editing details and who's on it ───────────────────────────────
test('27. pulling a request into Editing assigns it to that person; a new draft is assigned to its maker', async () => {
  const req = await as(U.gm, (c) => one(c, `insert into items (title, kind) values ('Sign for the pool', 'sign') returning *`));
  assert.equal(req.assignee, null);
  assert.equal((await setStatus(req.id, 'draft', U.cm)).assignee, U.cm);
  const own = await newItem();
  assert.equal(own.assignee, U.cm);
});

test('28. request details can be edited until it is posted', async () => {
  const req = await as(U.gm, (c) => one(c, `insert into items (title, kind, details) values ('Splash pad reel', 'short_form', 'Families') returning *`));
  const ed = await as(U.gm, (c) => one(c, `update items set due_on = '2027-04-01', details = 'Families, slow motion', title = 'Splash pad reel v2' where id = $1 returning *`, [req.id]));
  assert.equal(ed.details, 'Families, slow motion');
  await setStatus(req.id, 'draft');
  const v = await submit(req.id);
  await review(v.id, 'approved');
  await postIt(req.id);
  await assert.rejects(as(U.gm, (c) => c.query(`update items set details = 'late change' where id = $1`, [req.id])), /already posted/i);
});

// ── Email alerts: who gets told ─────────────────────────────────────────────
test('29. staff can look up who to alert; signed-out visitors and people without a role cannot', async () => {
  const approvers = await as(U.cm, (c) => c.query(`select email from alert_emails('approver')`));
  assert.deepEqual(approvers.rows.map((r) => r.email).sort(), ['agm@demo.test', 'cmApprover@demo.test', 'gm@demo.test']);
  const cms = await as(U.gm, (c) => c.query(`select email from alert_emails('content_manager')`));
  assert.deepEqual(cms.rows.map((r) => r.email), ['cm@demo.test']);
  await assert.rejects(anonCall(`select * from alert_emails('approver')`), /permission denied/i);
});

// ── Claude connector: create, edit, read details, comment ───────────────────
test('30. a key can create an item with full details, edit it, and read it all back', async () => {
  const cmKey = (await as(U.cm, (c) => one(c, `select create_mcp_key('cm') as k`))).k;
  const gmKey = (await as(U.gm, (c) => one(c, `select create_mcp_key('gm') as k`))).k;
  const id = (await anonCall(`select mcp_create_item($1, 'Reel 8: canyon sunrise', 'short_form', '2026-12-22', '2026-12-24', 'Instagram, TikTok', 'Shots: drone over canyon; Music: upbeat; Ref: https://example.com/ref') as id`, [cmKey])).rows[0].id;
  assert.equal(await status(id), 'draft');
  const req = (await anonCall(`select mcp_create_item($1, 'Request from GM', 'long_form', null, null, null, 'Please make this') as id`, [gmKey])).rows[0].id;
  assert.equal(await status(req), 'requested');
  await anonCall(`select mcp_update_item($1, $2, null, null, '2026-12-23', null, null, 'Shots: drone over canyon; cast: 2 kids')`, [cmKey, id]);
  await anonCall(`select mcp_submit_version($1, $2, 'Sunrise in Zion', 'storage:items/x/cut.mp4', true, true, true, true, true)`, [cmKey, id]);
  await anonCall(`select mcp_add_comment($1, $2, 'Hold the drone shot longer', 3.5)`, [gmKey, id]);
  const got = (await anonCall('select mcp_get_item($1, $2) as j', [cmKey, id])).rows[0].j;
  assert.equal(got.title, 'Reel 8: canyon sunrise');
  assert.equal(got.kind, 'short_form');
  assert.equal(got.due_on, '2026-12-23');
  assert.match(got.details, /cast: 2 kids/);
  assert.equal(got.status, 'in_review');
  assert.equal(got.versions.length, 1);
  assert.equal(got.versions[0].caption, 'Sunrise in Zion');
  assert.equal(got.comments.length, 1);
  assert.equal(Number(got.comments[0].at_seconds), 3.5);
  assert.equal(got.comments[0].version, 1);
});

test('31. connector edits follow the same rules: posted items are locked, bad keys are refused', async () => {
  const cmKey = (await as(U.cm, (c) => one(c, `select create_mcp_key('cm') as k`))).k;
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved');
  await postIt(item.id);
  await assert.rejects(anonCall(`select mcp_update_item($1, $2, 'new title', null, null, null, null, null)`, [cmKey, item.id]), /already posted/i);
  await assert.rejects(anonCall(`select mcp_create_item($1, 'x', 'other', null, null, null, '')`, ['gl_' + '0'.repeat(48)]), /not a valid Greenlight key/i);
  await assert.rejects(anonCall(`select mcp_add_comment($1, $2, '   ', null)`, [cmKey, item.id]), /comment|empty|check/i);
});

// ── Digest emails: changes are collected, then sent as one email every 30 minutes ──
const pending = async () => (await admin.query(`select recipient, line from alert_queue where sent_at is null order by id`)).rows;

test('32. board changes are collected for the right people, never for the person who made them', async () => {
  await admin.query('delete from alert_queue');
  const item = await newItem();                             // Content Manager starts a draft: nobody to tell
  const v = await submit(item.id);                          // submitted: every Approver hears
  let rows = await pending();
  assert.deepEqual([...new Set(rows.map((r) => r.recipient))].sort(), ['agm@demo.test', 'cmApprover@demo.test', 'gm@demo.test']);
  assert.match(rows[0].line, /submitted/i);
  await admin.query('delete from alert_queue');
  await review(v.id, 'changes_needed', U.gm);              // sent back: Content Managers hear, not the GM
  rows = await pending();
  assert.deepEqual(rows.map((r) => r.recipient), ['cm@demo.test']);
  assert.match(rows[0].line, /revision/i);
  await admin.query('delete from alert_queue');
  await comment(U.gm, v.id, 'Swap the opening shot', 2);   // GM comments: Content Managers hear
  rows = await pending();
  assert.deepEqual(rows.map((r) => r.recipient), ['cm@demo.test']);
  assert.match(rows[0].line, /comment/i);
});

test('33. the digest needs no password, hands each change out once, grouped per person', async () => {
  await admin.query('delete from alert_queue');
  const item = await newItem();
  await submit(item.id);
  const got = (await anonCall(`select * from take_digest()`)).rows;
  assert.equal(got.length, 3);                               // one row per Approver
  assert.ok(got.every((r) => r.lines.length === 1 && /submitted/i.test(r.lines[0])));
  assert.equal((await anonCall(`select * from take_digest()`)).rows.length, 0);   // nothing sent twice
});

test('34. hidden sample cards vanish from the board, Claude and emails, and only the database owner can hide them', async () => {
  await admin.query('delete from alert_queue');
  const keep = await newItem();
  const old = await newItem();
  await assert.rejects(as(U.gm, (c) => c.query('update items set hidden = true where id = $1', [old.id])), /hide|permission denied/i);   // not from the app
  await admin.query('update items set hidden = true where id = $1', [old.id]);                                       // owner (SQL editor) can
  const seen = (await as(U.gm, (c) => c.query('select id from items where id = any($1)', [[keep.id, old.id]]))).rows.map((r) => r.id);
  assert.deepEqual(seen.map(String), [String(keep.id)]);
  const key = (await as(U.gm, (c) => one(c, `select create_mcp_key('gm34') as k`))).k;
  const listed = (await anonCall('select * from mcp_list_items($1, null)', [key])).rows.map((r) => String(r.id));
  assert.ok(listed.includes(String(keep.id)) && !listed.includes(String(old.id)));
  await admin.query('delete from alert_queue');
  await submit(old.id);                                       // activity on a hidden card emails nobody
  assert.equal((await pending()).length, 0);
});

test('35. anyone signed in can add ideas and turn one into a Request (never further); strangers and anon cannot', async () => {
  await ensureStranger();
  const idea = await as(U.cm, (c) => one(c, `insert into ideas (body, source) values ('Sunrise canyon drone reel: 20s, golden light', 'ChatGPT') returning *`));
  assert.equal(idea.created_by, U.cm);
  await assert.rejects(as(STRANGER, (c) => c.query(`insert into ideas (body) values ('x idea')`)));
  await assert.rejects(anonCall(`insert into ideas (body) values ('x idea')`));
  // A Content Manager promotes it: it lands in Request (not Editing), linked back to the idea
  const itemId = (await as(U.cm, (c) => one(c, `select promote_idea($1, 'Sunrise canyon reel') as id`, [idea.id]))).id;
  const item = await one(admin, 'select status, title, details from items where id = $1', [itemId]);
  assert.equal(item.status, 'requested');
  assert.match(item.details, /golden light/);
  assert.equal((await one(admin, 'select item_id from ideas where id = $1', [idea.id])).item_id, itemId);
  await assert.rejects(as(U.gm, (c) => c.query(`select promote_idea($1, 'again')`, [idea.id])), /already/i);
  // Dismiss works once; ideas cannot be edited or deleted directly
  const other = await as(U.gm, (c) => one(c, `insert into ideas (body) values ('Hot cocoa bar story') returning *`));
  await as(U.cm, (c) => c.query(`select dismiss_idea($1)`, [other.id]));
  assert.ok((await one(admin, 'select dismissed_at from ideas where id = $1', [other.id])).dismissed_at);
  await assert.rejects(as(U.gm, (c) => c.query(`select promote_idea($1, 'x')`, [other.id])), /dismissed/i);
  await assert.rejects(as(U.cm, (c) => c.query(`update ideas set body = 'changed' where id = $1`, [idea.id])));
  await assert.rejects(as(U.cm, (c) => c.query(`delete from ideas where id = $1`, [idea.id])));
  // A Content Manager's normal new item still starts in Editing
  assert.equal((await newItem()).status, 'draft');
});

const schedule = (user, itemId, at = 'now() + interval \'1 day\'') =>
  as(user, (c) => c.query(`select schedule_item($1, ${at}, 'instagram,facebook,tiktok,youtube', 'mc-123')`, [itemId]));

test('36. only an approved item can be scheduled, and only by the Content Manager', async () => {
  await ensureStranger();
  const item = await newItem();
  const v = await submit(item.id);
  await assert.rejects(schedule(U.cm, item.id), /not approved/i);              // still in review
  await review(v.id, 'approved', U.gm);
  await assert.rejects(schedule(STRANGER, item.id));
  await assert.rejects(schedule(U.gm, item.id), /content manager/i);           // approvers suggest; they don't schedule
  assert.equal(await status(item.id), 'approved');
  await schedule(U.cm, item.id);                                               // the Content Manager does
  assert.equal(await status(item.id), 'scheduled');
  const row = await one(admin, 'select scheduled_for, networks, metricool_id from items where id = $1', [item.id]);
  assert.ok(row.scheduled_for && row.networks.includes('tiktok') && row.metricool_id === 'mc-123');
  // nobody can set "scheduled" by hand
  const other = await newItem();
  await assert.rejects(setStatus(other.id, 'scheduled'));
});

test('37. a scheduled post is frozen: no new versions or reviews until it is unscheduled', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved', U.gm);
  await schedule(U.cm, item.id);
  await assert.rejects(submit(item.id), /scheduled/i);
  await assert.rejects(review(v.id, 'changes_needed', U.agm), /scheduled/i);
  await as(U.cm, (c) => c.query('select unschedule_item($1)', [item.id]));
  assert.equal(await status(item.id), 'ready');
  const row = await one(admin, 'select scheduled_for, metricool_id from items where id = $1', [item.id]);
  assert.equal(row.scheduled_for, null);
  assert.equal(row.metricool_id, null);
  await submit(item.id);                                                       // editable again
  assert.equal(await status(item.id), 'in_review');
});

test('38. the background check can mark a scheduled post as posted, but only once its time has come', async () => {
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved', U.gm);
  await schedule(U.cm, item.id);
  await assert.rejects(anonCall('select mark_published($1)', [item.id]), /not time/i);
  await admin.query(`update items set scheduled_for = now() - interval '1 minute' where id = $1`, [item.id]);
  await anonCall('select mark_published($1)', [item.id]);
  assert.equal(await status(item.id), 'posted');
  // it can't be used to post something that was never scheduled
  const other = await newItem();
  await assert.rejects(anonCall('select mark_published($1)', [other.id]), /not scheduled/i);
  // and a scheduled item can also be marked posted by hand (someone posted it early)
  const third = await newItem();
  const v3 = await submit(third.id);
  await review(v3.id, 'approved', U.gm);
  await schedule(U.cm, third.id);
  await setStatus(third.id, 'posted');
  assert.equal(await status(third.id), 'posted');
});

test('39. an Approver can suggest a day and time; the Content Manager hears about it and cannot suggest', async () => {
  await admin.query('delete from alert_queue');
  const item = await newItem();
  const v = await submit(item.id);
  await review(v.id, 'approved', U.gm);
  await admin.query('delete from alert_queue');
  await as(U.gm, (c) => c.query(`select suggest_post($1, '2026-12-24', '17:30')`, [item.id]));
  const row = await one(admin, 'select post_on, post_time from items where id = $1', [item.id]);
  assert.equal(row.post_on.toISOString().slice(0, 10), '2026-12-24');
  assert.equal(row.post_time, '17:30:00');
  const rows = await pending();
  assert.deepEqual(rows.map((r) => r.recipient), ['cm@demo.test']);
  assert.match(rows[0].line, /suggested/i);
  await assert.rejects(as(U.cm, (c) => c.query(`select suggest_post($1, '2026-12-25', null)`, [item.id])), /approver/i);
  // a day alone is fine; the time can be left to the Content Manager
  await as(U.agm, (c) => c.query(`select suggest_post($1, '2026-12-26', null)`, [item.id]));
  assert.equal((await one(admin, 'select post_time from items where id = $1', [item.id])).post_time, null);
});

test('40. when the Content Manager sends something in, Approvers get a "waiting on you" line', async () => {
  await admin.query('delete from alert_queue');
  const item = await newItem();
  await submit(item.id);
  const rows = await pending();
  assert.ok(rows.length > 0 && rows.every((r) => /^Waiting on you:/.test(r.line)));
});

test('41. someone with emails turned off never gets a summary line, but can still sign in and approve', async () => {
  await admin.query('delete from alert_queue');
  await admin.query(`update profiles set emails_off = true where id = $1`, [U.agm]);
  try {
    const item = await newItem();
    const v = await submit(item.id);
    const rows = await pending();
    assert.ok(rows.length > 0);
    assert.ok(!rows.some((r) => r.recipient === 'agm@demo.test'));
    await review(v.id, 'approved', U.agm);                     // still a working Approver
    assert.equal(await status(item.id), 'approved');
    await assert.rejects(as(U.agm, (c) => c.query(`update profiles set emails_off = false where id = $1`, [U.agm])));   // not from the app
  } finally {
    await admin.query(`update profiles set emails_off = false where id = $1`, [U.agm]);
  }
});

test('42. a video is filed in Drive only once it is scheduled or posted, and never by signed-out visitors', async () => {
  const item = await newItem();
  const add = (user) => as(user, (c) => c.query(`insert into drive_files (item_id, file_id, link, path) values ($1, 'f1', 'https://drive/f1', '2026/12 December/x.mp4')`, [item.id]));
  await assert.rejects(add(U.cm), /row-level security/i);          // still a draft
  const v = await submit(item.id);
  await review(v.id, 'approved', U.gm);
  await postIt(item.id);
  await assert.rejects(add(null));                                 // signed out
  await add(U.gm);                                                 // Emily marking it posted files it too
  assert.equal((await as(U.cm, (c) => c.query('select file_id from drive_files where item_id = $1', [item.id]))).rows[0].file_id, 'f1');
  await assert.rejects(add(U.cm), /duplicate|unique/i);           // one copy per post
  const seen = await as(null, (c) => c.query('select * from drive_files')).then((r) => r.rows.length, () => 0);
  assert.equal(seen, 0);
});
