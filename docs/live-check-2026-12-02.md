# Live check · Dec 2, 2026 · https://greenlight-beta-ten.vercel.app

| Done Means | What was done on the live site | Result |
|---|---|---|
| 12 | `GET /api/health` | `{"ok":true,"app":"up","database":"up","ms":711}` |
| 10 | Opened `/` signed out | Sent to `/login` |
| 3 | Signed in as Casey (Content Manager), clicked **Mark ready to post** on "12 Days of Christmas launch post" (in review) | **Refused.** Greenlight rule: "12 Days of Christmas launch post" is not approved. Its latest version needs an Approver's sign-off with every brand check passed before it can be marked ready. |
| 11 | MCP `tools/list` | `submit_version`, `mark_ready` |
| 11 | MCP `mark_ready` item 3 with no token | "Not signed in: send a Greenlight access token as a Bearer token." |
| 11 | MCP `mark_ready` item 3 as Casey | `isError: true`, "Refused by Greenlight: Greenlight rule: … is not approved …" |
| 11 | MCP `submit_version` item 5 as Casey, all checks passed | "Submitted v1 of item 5. It is now in review and needs an Approver's sign-off." |

Demo data seeded on account creation: 4 users (3 Approvers, 1 Content Manager), 5 items in every status, 5 promotions (RV show −92% → drop; Gift of Adventure +300% → keep; Snowbird +279% → keep; Black Friday and 12 Days too early).
