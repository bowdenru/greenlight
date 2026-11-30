# Greenlight — Product Build drafts, Parts 1–4

Paste each section into its box on VivoLearn. Edit into your own words where you want.

---

## Part 1 · Team and track

**Track:** Track A — a real business

**Who you'll interview, and about what:**
> Emily Bowden, General Manager of Jellystone Park Zion, about how marketing posts and promotions get approved before they go live and how she judges whether a promotion paid off.

**Consent:** re-upload `Consent form - Emily Bowden.pdf` from the AI Agents Project (the page says an earlier form is fine if it covers this). Skip the data-consent upload: we use made-up data.

---

## Part 2 · Interview notes

Sources: phone interview Oct 27, 2026 (~35 min, recorded, consent signed) plus written follow-up answers Nov 30, 2026.

**Who would use it, and how many**
- 4 people. The GM, the Assistant GM and the Operations Manager review and approve marketing. One Content Manager builds and submits posts and promos (that's me today; it has to keep working when someone else holds the job).
- Marketing moves fully in-house on Jan 1, when the outside agency ($8,000/month: $3,500 ad spend, $4,500 services) ends. GM: "It's after January that I'm lost."

**Who approves what, and who must never**
- Any of the three managers (GM, AGM, Ops) can approve or reject a post or promotion.
- The Content Manager builds and submits but must never approve their own work.
- Automation (the 5am idea run, any AI client) must never approve, post or delete.

**Where the records live today, and what goes wrong**
- Ideas, drafts and approvals are spread across texts, email, Google Drive, and Ziflow (used only through another marketing company). No single place shows what is approved.
- **Biggest problem, in her words: "an unapproved post going live that included content that did not comply with Jellystone's brand guidelines."**
- ROI is checked once a year: they pull reports from Connect & Go and compare against ad spend when deciding next year's sales. Example of the cost of weak tracking: an RV-show campaign cost about $15,000 and brought in about $1,200 in reservations.
- Promotions usually run two weeks. Goal: "all of our promotions for the upcoming year planned and developed by January 30."

**What it must never allow**
- Anything going live without a manager's approval of that exact version.
- Content that breaks the 2027 brand standards, including "No AI-generated or AI-altered imagery of the park is ever published. Real photos only."
- Overwriting an approved version.

**What it connects to**
- Connect & Go (ticketing/POS) and Camp Spot (reservations) for promo results; Metricool for scheduling; Google Drive for footage. For now, results are typed in from Connect & Go reports.

**What they've tried, or could buy**
- Never used Trello, Asana or shared spreadsheets for approvals. Ziflow only through another company. In her words, they "really need to figure out a system that can work for changes."

**What would make them stop using it**
- If it changes things she didn't ask for: she prefers tools where she can fix one thing (like Canva) over ones that change everything. If it's more work than texting an approval.

**Recent cases**
- Black Friday and 12 Days of Christmas promos (meetings Monday and Wednesday, products created in the systems, agency designing ads).
- Winter snowbird promo: $699/month, Oct 1–Mar 31, no child or pet fees; off-limits footage (Water Zone, slides); 7 rounds of revisions.

---

## Part 3 · Draft features

1. **Approval queue.** The Content Manager submits a post or promo version; any one of the three managers approves it or rejects it with a note. *Why:* the GM said the biggest problem was "an unapproved post going live," and any of the three can approve.
2. **Brand checklist gate.** Every submission must pass a short brand checklist (real photos only, no closed attractions, legal line, brand fonts and colors) before it can be approved. *Why:* the post that went live "did not comply with Jellystone's brand guidelines."
3. **Versions that never overwrite.** Each change creates v2, v3…; an approval belongs to one version, so editing after approval sends it back for review. *Why:* she "really need[s] to figure out a system that can work for changes," and the winter promo took 7 rounds.
4. **Promotion planner.** A year view of promotions, each with a two-week run, a promo code and a status, so the year is planned by Jan 30. *Why:* "all of our promotions for the upcoming year planned and developed by January 30," and "typically active for two weeks."
5. **Promo ROI.** Enter ad spend and the Connect & Go revenue for each promo's code; the app shows return and a keep-or-drop flag. *Why:* they "track ROI by pulling reports from Connect&Go and comparing the results against our advertising spend," only once a year; the RV show cost about $15,000 for about $1,200.

---

## Part 4 · Lean canvas

### What's already out there

Today the managers approve by text, email and in person, footage lives in Google Drive, and ROI is a once-a-year comparison of Connect & Go reports against ad spend. Ziflow is used only through another marketing company.

- **Ziflow** (online proofing): Standard is $199/month for 15 users (Pro $329). Strong at comments on images and video, but it doesn't know Jellystone's brand rules, doesn't track promo codes or ROI, and is sized for agencies; they only touch it through another company.
- **Trello** (task boards): Free for up to 10 collaborators, Standard $5/user/month, Premium $10/user/month. Easy to plan a year of promos on, but an "approved" column is just a card someone can drag; nothing stops an unapproved post, and there's no ROI.

Neither one can refuse to mark something ready when it hasn't been approved, which is the exact failure she named.

### The nine boxes

**Problem** · *They told us*
1. An unapproved, off-brand post went live.
2. After Jan 1, marketing is in-house and there's no system for changes and approvals.
3. ROI is only checked once a year, so money keeps going to promos that don't pay back ($15,000 → $1,200).

**Solution** · *Our guess*
1. Approval queue where any of three managers signs off on one exact version.
2. Brand checklist that must pass before approval.
3. Promo planner with ROI per promo code and a keep/drop flag.

**Unique value proposition** · *Our guess*
Nothing at Jellystone Zion goes live until a manager has approved that exact, on-brand version, and every promo shows whether it paid for itself while it's still running, not at year end.

**Unfair advantage** · *They told us*
Built around Jellystone Zion's own brand standards, its three approvers and its promo-code system, and maintained by someone already inside the business who knows the workflow and the footage.

**Customer segments** · *They told us*
Users: the GM, AGM and Ops Manager (approvers) and the Content Manager (builder). Payer: the park. First user: the Content Manager, starting with the 2027 promo plan due Jan 30.

**Key metrics** · *Our guess*
1. Posts live without approval: target 0.
2. Days from submission to approval.
3. Share of promos with ROI known within two weeks of ending (today 0% until year end).

**Channels** · *Our guess*
The Content Manager introduces it at the weekly marketing meeting; approvers get a link and a login, and approving is one click. A one-page guide lives in the app.

**Cost structure** · *Our guess*
Hosting: Vercel Hobby and Supabase Free, $0/month at this size (about $45/month if it ever needs paid tiers). AI usage: only when an AI client calls the MCP server, a few dollars a month at most. Build: about 25 hours. Upkeep: about 1 hour a month, by me.

**Revenue streams** · *Our guess*
Saves roughly 2–3 hours a week of chasing approvals and tracking results (about $2,000–$3,000 a year at $20/hour). Catching one bad promo a year early is worth more: the RV show alone lost about $13,800. Compared with buying Ziflow at $199/month ($2,388/year), it costs nothing to run.
