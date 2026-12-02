# DECISIONS.md

## 2026-11-30 · Stack: Next.js on Vercel + Supabase Postgres

**Decision:** A Next.js (TypeScript) web app hosted on Vercel, with Supabase for the Postgres database, login and Row Level Security. The MCP server runs inside the same app as an HTTP route (`/api/mcp`), so there is one thing to deploy.

**Why:**
- The rule has to hold in the database, not just the app. Postgres triggers and Row Level Security refuse a bad write no matter who sends it: the web page, the MCP server, or someone with a direct connection.
- Two roles with different powers map directly to Supabase Auth plus RLS policies.
- Vercel redeploys on every push to `main` and gives a live address; Supabase backs up the database. Both are free at this size ($0/month).
- The park can run it without me: nothing to patch, no server to restart. I stay on as maintainer.

**Revisit if:** the park needs more than the free tiers (over 500 MB of data, or the project pauses from inactivity), Jellystone corporate requires its own hosting, or the park wants automatic results from Connect & Go, which may need a scheduled job.

## 2026-11-30 · Build, not buy

**Decision:** Build. Ziflow ($199/month) and Trello ($5–10/user/month) were compared in the lean canvas.

**Why:** Neither can refuse to mark something ready when it isn't approved, neither knows Jellystone's brand checklist, and neither tracks ROI by promo code.

**Revisit if:** Jellystone corporate adopts a proofing tool for all parks, or the in-house maintainer leaves with no replacement.

## 2026-11-30 · Demo data only

**Decision:** The live app holds made-up names, posts and numbers.

**Why:** Classmates watch the demo video, and real sales data needs the GM's written data consent naming Vercel and Supabase.

**Revisit if:** the GM signs data consent after the class.

## 2026-12-02 · Migrations run in the SQL editor, not by the Supabase GitHub integration

**Decision:** After a migration is merged to `main`, it is run once in the Supabase SQL editor, in file order. Vercel still deploys the app on every push to `main`.

**Why:** Connecting Supabase's GitHub integration needs the owner to approve a GitHub popup; running the two migration files by hand took one minute and keeps the database's history in the repo.

**Revisit if:** there are more than a few migrations a month, or a second person maintains the app; then connect the integration so merges apply migrations automatically.
