# SPEC.md — Greenlight for Jellystone Park Zion

## 1. Purpose

Greenlight is where Jellystone Park Zion's marketing posts and promotions get submitted, checked against the brand rules, approved, and judged for return. It exists because an unapproved, off-brand post went live, marketing moves in-house on Jan 1, 2027, and promotion ROI is only checked once a year. The park must be able to run it day to day without the person who built it.

## 2. Roles

| Role | Who (demo) | Can | Can never |
|---|---|---|---|
| **Approver** | GM, Assistant GM, Ops Manager (any one is enough) | See everything; approve or reject a submitted version with a note; enter promo results; give staff access on the Team page | Approve a version they submitted; edit a version |
| **Content Manager** | Whoever holds the job | Create items and promotions; upload new versions; tick the brand checklist; submit for review; mark an approved item ready to post | Approve or reject anything; change or delete a version once it exists |

Every page that shows a record requires a login, and a login with no Greenlight role sees nothing ("Waiting for access"). The MCP server has its own password (`MCP_KEY`) and acts as one configured Greenlight user (`MCP_USER_EMAIL`); it reads that user's role from the database and checks it before each tool runs. A model can't claim a different role.

## 3. Records (Supabase Postgres)

- **profiles** — user id, name, role (`approver` | `content_manager`).
- **promotions** — name, promo code (unique), start date, end date (default two weeks), ad spend, revenue (typed in from Connect & Go), notes.
- **items** — a post or promo asset: title, platform(s), planned post date, optional promotion, status (`draft` → `in_review` → `approved` | `changes_needed` → `ready`), created by.
- **versions** — item, version number (1, 2, 3… never reused), caption, media link, brand checklist answers, submitted by, submitted at. Insert-only.
- **reviews** — version, reviewer, decision (`approved` | `changes_needed`), note, time.
- **audit_log** — who did what, when, to which record. Insert-only.

ROI per promotion = (revenue − ad spend) ÷ ad spend. Keep if ROI ≥ 0 after the promotion ends, drop if below 0, "too early" while running or with no results entered.

## 4. The rule that must never break

**An item can only become `ready` (ready to post) when its latest version has been approved by an Approver who did not submit it, and every item on that version's brand checklist is passed.**

The database enforces this with a trigger, not just the app. It also enforces:
- Versions and reviews are insert-only: no update, no delete, for any role.
- A new version on an approved item sends the item back to `in_review`; the old approval does not carry over.
- Only Approvers can insert reviews; a reviewer can't review their own version.

Brand checklist (from the 2027 brand standards and the winter promo):
1. Real photos and video only; no AI-generated or AI-altered park imagery.
2. No closed or off-season attractions in frame (Water Zone, slides in winter).
3. Brand fonts and colors.
4. Required legal or offer line present.
5. Text inside the 4:5 safe area.

## 5. Done means

Each line is a check the tests run.

1. A Content Manager creates an item and submits v1 → item is `in_review`.
2. An Approver approves v1 with all checklist items passed → item is `approved`; the Content Manager can mark it `ready`.
3. A Content Manager tries to mark an `in_review` item `ready` → **refused by the database**.
4. v1 has one checklist item failed; an Approver tries to approve it → **refused**.
5. A Content Manager tries to insert a review → **refused**.
6. An Approver who submitted v1 tries to approve v1 → **refused**.
7. An approved item gets v2 → item goes back to `in_review`; marking it `ready` is **refused** until v2 is approved.
8. Anyone tries to update or delete a version → **refused**.
9. A promotion with $1,000 ad spend and $1,500 revenue that has ended shows ROI 50% and "Keep"; $15,000 spend and $1,200 revenue shows −92% and "Drop".
10. A signed-out visitor sees no records.
11. With the server password, MCP tool `submit_version` (acting as the Content Manager) creates a version, and `mark_ready` on an unapproved item returns the database's refusal. Without the password, every tool call is refused.
12. `/api/health` returns 200 and the database's status.
13. A signed-in user with no role reads nothing and adds nothing.
14. Approving a `ready` item again keeps it `ready`; "changes needed" pulls it out.
15. Submitting the exact same version twice within 30 seconds (a double click) is refused.
16. An Approver gives a new login a role on the Team page; a Content Manager can't; nobody removes their own access.
17. MCP `list_items` lists items with status and failed checks, for any staff role.
18. A personal Claude key (Connect to Claude page) is shown once and stored only as a hash; it acts as its owner with only that role's tools (Approvers: `list_items`, `review_version`; Content Manager: `list_items`, `submit_version`, `mark_ready`).
19. A revoked key stops working; only its owner or an Approver can revoke it.
20. Board with Emily's columns: Request → Editing → Submitted → Revision → Approved → Posted → Archived. A drag does exactly what the matching button does, so the rule above still decides.
21. Only an approved item can be marked posted; a posted item takes no new versions or reviews and can only be archived; archived is final.
22. Sending something to Revision needs a note saying what to change.
23. A new item always starts at the beginning (Request for Approvers, Editing for Content Managers); nobody can create one already approved, ready or posted.
24. Approvers can file requests (name, type, due date, details).
25. Video review: a cut is uploaded into Greenlight (private storage, staff only) or linked; staff leave comments pinned to a moment, shown as markers on the timeline.
26. Comments are never edited or deleted; they can only be marked resolved or reopened.
27. Only staff can upload or view files in the media bucket; signed-out visitors see nothing.
28. Pulling a request into Editing assigns it to that person; the card shows who is on it.
29. Request details (name, type, dates, details) can be edited until the item is posted.
30. The board is the home page; the old queue is "My work".
31. Email alerts come as one summary per person every 30 minutes, only when something changed: Approvers hear about submissions and comments; Content Managers hear about requests, revisions, approvals and comments. Nobody hears about their own changes; demo logins get nothing.
32. The brand checklist is written for video: real footage, no closed attractions, captions correct, brand look, offer/legal line.
33. The Claude connector (personal keys) can also read one item in full, create items, edit details and add comments, always as the key's owner and under the same rules.
34. Sample and test cards can be hidden (never deleted) by the database owner; hidden cards are left off the board, calendar, My work, Claude and the summary emails. The app and Claude cannot hide or unhide anything.
35. Ideas come before Request: anyone signed in can paste ideas from any AI (each list line becomes a card) and turn one into a Request or dismiss it. A promoted idea always enters as a Request, never further along; ideas are never edited or deleted.
37. Simple mode: every item page shows a 5-step progress strip, one "next step" box saying whose turn it is, and only the one action that fits the viewer's role; details, earlier versions and history are folded away. Board cards say whose turn it is. Everything works on a phone: one column at a time with tabs, big buttons, and a short top bar (Board, My work, More).
38. The top bar lists every page in one row, most-used first (Board, My work, Calendar, How it works, Promotions, Team, Connect your AI), then your name and Sign out; on a phone the row scrolls sideways. A "How it works" guide explains the steps, the one rule, each role's job and the brand checks.
39. An approved post goes out one of two ways: Schedule (sent to Metricool for Instagram, Facebook, TikTok and YouTube Shorts; the card moves to a Scheduled column and is marked Posted automatically once Metricool publishes it) or Post it yourself (download, copy caption, post from Instagram/Edits, then It's posted). Scheduling requires the same approval as ready; a scheduled post takes no new versions or reviews until it is unscheduled.
36. The footer no longer says "Demo data only" (live since 12/18/2026).
35. Only the Content Manager can schedule a post in Metricool; an Approver who tries is refused by the database. Anyone on staff can unschedule.
36. An Approver can suggest a posting day (and optional time) when approving or afterwards; the Content Manager sees it pre-filled and hears about it in the summary email. A Content Manager can't suggest.
37. When the Content Manager submits a version, each Approver's summary line starts "Waiting on you:" and the email subject says how many posts are waiting on them.
38. The Analytics page (any staff) shows posts, views, interactions, engagement and new followers for 24 hours, a week, month, 90 days, 180 days, a year or 3 years, with plain-language findings, best and worst posts, results by platform, day, time of day and type, follower trends, and every post sortable. Posts link to their Greenlight card by caption.
39. Analytics works like YouTube Studio: four tabs (views, likes/comments/shares/saves, posts, new followers), each with a green ▲ or red ▼ change against the period before, over one big chart of the chosen tab with the period before as a dashed line and an optional split by platform. Dragging or tapping along any chart, including each platform's follower chart, shows the exact numbers for that point. Every chart has a table view. Follower charts start at zero by default (Full scale) so small changes look small, with a Zoom in switch. "What's working" is at most three short lines. The platform table shows ▲▼ for each number.
40. The Content Manager can switch on "See it as the GM": pages show what an Approver sees, with a banner and every button hidden. Actions still run as the Content Manager and the database still checks the real role, so this view can never approve or schedule. Demo logins are switched off in production.
41. Brand rules from the park's brand folder are built in. The caption box checks the words as you type: full character and park names, ™ on first use and never on a possessive, never plural, and alcohol/smoking/weapons words. The reviewer sees the same check under the caption, the MCP server gives every connected AI the rules and checks each submitted caption, and the guide has a Brand rules section with the legal line for the current year. The check advises and never blocks; the one rule is unchanged.
42. When a post is scheduled or marked Posted, its final video is copied into the park's Drive folder ("Videos from Russell") by itself, filed as Year / Month / "YYYY-MM-DD Title.mp4" by its post day. Unscheduling moves the copy to Drive's trash. The item page links to the saved copy, or offers Save to Drive if the copy is missing. Greenlight uses its own Google service account (GOOGLE_SERVICE_ACCOUNT_JSON); it can only add to that folder.

## 6. Won't do, and open questions

**Won't do (this version):** post to social media or connect to Metricool; pull results automatically from Connect & Go or Camp Spot (typed in for now); edit images or video; generate content with AI; store real guest or sales data (demo data only until the GM signs data consent).

**Open questions:**
- Does any post ever need two approvers instead of one? — GM decides.
- Who adds and removes users when staff change? — GM decides (default: any Approver).
- Should the brand checklist change by season? — GM and Content Manager decide.
