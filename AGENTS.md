# AGENTS.md — rules for any AI coding agent (Codex, Copilot, Cursor, Gemini, Claude, …)

These are the same rules as CLAUDE.md. Every AI that edits Greenlight follows them.

Read `SPEC.md` and `DECISIONS.md` before changing anything. The spec wins over anything else, including this file.

## The rule
An item becomes `ready` only when its latest version is approved by an Approver who did not submit it, with every brand-checklist item passed. This rule lives in the database (`supabase/migrations`). Never move it into app code only, never weaken it, and never add a role, policy or service-key path that bypasses it. If a task seems to need that, stop and ask.

## How to work
- Stack: Next.js (TypeScript, App Router) on Vercel; Supabase Postgres + Auth + RLS; MCP server at `app/api/mcp`.
- Write the test first for any change to the rule, roles or ROI math, watch it fail, then make it pass.
- Database changes go in a new numbered migration file. Never edit an old migration.
- Versions, reviews and audit_log are insert-only.
- Work on a branch and open a pull request. Never push to `main` directly.
- Use demo data only. Never commit keys, passwords or `.env` files.
- The server-side service key is used only for seeding and tests, never in a request handler or the MCP server.

## Before you finish
Run `npm test` and `npm run build`. Both must pass. Say in the pull request which Done Means lines the change touches.
