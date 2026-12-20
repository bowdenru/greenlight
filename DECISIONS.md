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

## 2026-12-03 · Personal Claude keys, checked by the database

**Decision:** Each person makes their own Claude connection key. The key is stored only as a SHA-256 hash; the MCP server passes it to database functions (`mcp_*`) that check it and run as its owner, so the Greenlight rule, triggers and role checks apply exactly as in the app. The shared `MCP_KEY` connection still works and acts as the Content Manager.

**Why:** A single shared connection would let anyone's Claude act as the Content Manager. Personal keys keep every action tied to a real person and role, and can be revoked one at a time. No service key is needed.

**Revisit if:** Claude connectors at Jellystone move to an organization plan with OAuth sign-in; then replace keys with sign-in.

## 2026-12-19 · The Content Manager owns scheduling; analytics read from Metricool

**Decision:** Only the Content Manager schedules in Metricool. Approvers approve and can suggest a day and time. Analytics are read live from Metricool's API (cached 15 minutes), not copied into the database.

**Why:** Emily wants to approve and nothing more; Russell does the rest. Reading analytics live keeps the database small and always matches Metricool.

**Revisit if:** a second Content Manager joins, or Metricool's API gets slow or rate-limited for 3-year ranges (then store daily snapshots).

## 2026-12-19: Analytics charts, YouTube Studio style

**Decision:** The Analytics page leads with metric tabs and one scrubbable line chart (this period vs. the period before, dashed). Each platform gets its own follower chart. Charts are hand-drawn SVG in a client component, with no chart library. Platform colours are fixed: Instagram #257de0, Facebook #f47230, TikTok #00b894, YouTube #f2a600. These were checked for colour-blind separation on the paper background. Up is juniper ▲ and down is oxide ▼.

**Why:** Russell asked for YouTube Studio's feel: exact numbers on hover, and green/red arrows. Metricool gives each post's lifetime views, not views per day. So the views chart counts a post's views on the day it went out, and the page says so.

**Revisit if:** Metricool exposes daily views per account. Then chart those instead.

## 2026-12-19: GM view instead of a second login

**Decision:** Russell wanted to keep GM-level access after the demo logins were switched off. Instead of keeping the demo GM account, the Content Manager gets a read-only "See it as the GM" switch. It is a cookie that changes only what pages show.

**Why:** With a GM login of his own, Russell could approve his own posts. That would get around the one rule.

**Revisit if:** Russell needs to act as an Approver. In that case Emily should add him on the Team page, and he still can't approve his own submissions.

## 2026-12-19: Brand rules built in, as advice

**Decision:** Captions are checked against the Warner Bros. naming rules from the park's brand folder: full names, ™ on first use and never on a possessive, never plural. Restricted words are flagged too. The check shows warnings and doesn't block. The brand checklist and the Approver stay the gate.

**Why:** Russell wants every AI and every person using Greenlight to follow the brand. A hard block on a word pattern would refuse legitimate captions, such as "ask our park ranger".

**Settled (Dec 19):** Russell confirmed the park doesn't put the legal line on social posts. The caption box still shows it in a fold-out in case a promo needs it.

## Finished videos are filed in Drive automatically (Dec 20, 2026)

**Decision:** When a post is scheduled or marked Posted, Greenlight copies the latest version's video into the park's shared Drive folder "Videos from Russell", in Year / Month folders, named by post day and title. Scheduled posts are filed when scheduled (named by their post day), because the 30-minute background check only has the public key and can't read the private video files. Unscheduling trashes the copy. The upload runs after the page answers, and the item page has Save to Drive as a fallback.

**Why:** Russell wants every finished, posted video archived and organized without doing it himself. A Google service account keeps it working without anyone's personal Google login, and it's never used for anything but this folder.
