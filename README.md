# Greenlight · Jellystone Park Zion

**Nothing posts until it has the green light.** An approval desk for the park's marketing: the Content Manager submits a version, any Approver (GM, AGM or Ops) signs off or sends it back, and the database refuses to mark anything ready to post until its latest version is approved with every brand check passed. Each promotion shows its ROI and a keep-or-drop verdict.

- What it must do: [SPEC.md](SPEC.md) · Why this stack: [DECISIONS.md](DECISIONS.md) · Rules for AI agents: [CLAUDE.md](CLAUDE.md)
- The rule: `supabase/migrations/20261130000001_greenlight.sql` (`item_guard`, `review_before`, `refuse_change`)
- Tests: `npm test` (database, against a local Postgres) · `node scripts/smoke.mjs` (the live site)
- MCP server: `POST /api/mcp` with `Authorization: Bearer <MCP_KEY>`, `?key=`, or at `/api/mcp/<MCP_KEY>`. It acts as the user in `MCP_USER_EMAIL` and checks that user's role before each tool. Tools: `list_items` (read), `submit_version` and `mark_ready` (Content Manager only).
- Health: `GET /api/health`

## Running it
Hosted on Vercel (deploys on every push to `main`) with Supabase (database, login, Row Level Security). Database changes are new files in `supabase/migrations`, run in order in the Supabase SQL editor after the pull request is merged (see DECISIONS.md). Demo data only.

## Installing it as an app
Chrome or Edge: open the site → the install icon in the address bar (or ⋮ → Install Greenlight). Safari on a Mac: File → Add to Dock. It gets its own icon and window.

## Connecting someone's own Claude
In Greenlight → **Claude** → Make my Claude connection → copy the address → in Claude: Settings → Connectors → Add custom connector. It acts as that person, with their role only. Revoke it on the same page.

## Adding staff
1. Supabase → Authentication → Add user (their email, a temporary password, Auto Confirm).
2. An Approver opens **Team** in Greenlight → the new login is under "Waiting for access" → name + role → Give access.
3. To remove someone: Team → Remove access.

## Before a demo
Run `scripts/reset-demo.sql` in the Supabase SQL editor to put the demo data back to its starting state (staff logins are kept).

## If something breaks
1. Open `/api/health`. `database: down` → check the Supabase project isn't paused (free projects pause after a week idle; click Restore).
2. Check the latest deploy in Vercel; roll back with "Promote to production" on the last good one.
3. Maintainer: Russell (Content Manager).
