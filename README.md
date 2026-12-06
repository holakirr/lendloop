# LendLoop

Borrow what you need. Lend what you don’t.

A neighborhood tool-lending board built with **Next.js App Router, TypeScript, Clerk, Convex and n8n**. It includes a real authentication integration, server-side authorization, transactional reservations, and signed, retryable automation. Notifications are deliberately **logged mocks** stored in Convex; no email or messaging provider is needed.

## Public demo

[LendLoop demo](https://lendloop.holakirr.com) — no local setup. Visitors can view the public catalog; create an account with email and password to try member actions. Use synthetic information. Listings are fictional and notifications are logged mocks. Admin access stays private.

The hosted demo caps successful writes at 20 per account per minute, active listings at 10 per account, stored listings at 60 and stored loan requests at 300. See [deployment and recovery instructions](deploy/README.md) for the isolated automation setup.

## What you can do

- Visitors see currently available tool names and categories, without owner details or descriptions. Active and overdue loans stay out of the public catalog until returned.
- Members browse/filter/search listings, create/edit/remove their own tools, request inclusive UTC date ranges, and track incoming and outgoing requests.
- Lenders approve or decline; borrowers cancel pending requests. Either participant can record a return.
- Admins can remove any listing, inspect every loan, mark a lender trusted, inspect workflow failures and retry exhausted deliveries.
- Each loan shows automation status, retry attempts and the time its mock notification was recorded.

Deletion hides a listing and retains its loan history. Members must resolve pending/approved loans first. Admin removal declines pending requests, retains approved loans and still allows participants to record returns.

## Quick start

Requires Node.js 24 LTS, npm, and Docker Compose. Use a disposable development deployment and synthetic accounts for evaluation.

```sh
npm ci
npx convex dev
```

Choose **Start without an account** to run Convex locally, or select your own development project. Keep this terminal running. It creates `.env.local` with the deployment URLs. The first push reports a missing Clerk issuer until you complete the next step.

In another terminal:

```sh
npx -y clerk@latest init --accountless --framework next --pm npm --no-skills --yes
```

This provisions temporary Clerk development keys into `.env.local`. If the CLI modifies `app/layout.tsx`, keep the existing `Providers` wrapper and remove any additional outer `ClerkProvider`: `app/providers.tsx` already owns both providers. Existing Clerk users can configure a dedicated application in the Clerk dashboard instead of using accountless setup.

Create a Clerk JWT template named **convex**, with the Convex preset (audience `convex`); set its issuer domain in Convex:

```sh
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-instance.clerk.accounts.dev
```

The actual issuer comes from your Clerk instance, not this example. Convex validates the JWT signature, issuer and audience. No issuer means no authenticated access. There is no demo identity or frontend role override.

Then:

```sh
npm run dev
```

Open [localhost:3000](http://localhost:3000). Sign in to list or borrow. Optionally populate a local synthetic catalog with `node scripts/seed-demo.mjs`. For administrator access, set the exact Clerk **user ID**, not an email address:

```sh
npx convex env set ADMIN_SUBJECTS user_your_admin_id
```

Multiple administrator IDs can be comma-separated. Changing the environment is an operator action; members cannot assign roles or trust themselves through the API. Sign out/in or refresh after a role configuration change.

## n8n setup

1. Generate **three distinct random values**, each at least 32 characters: `CONVEX_TO_N8N_SECRET`, `N8N_TO_CONVEX_SECRET`, and `N8N_ENCRYPTION_KEY`. A password manager or `openssl rand -hex 32` works. Do not copy real values into source files, workflow JSON or screenshots.
2. Add them to the ignored `.env.local`. Add `CONVEX_SITE_URL`, the Convex **HTTP** URL. Cloud deployments use `https://your-deployment.convex.site`. For the local backend, Docker must use `http://host.docker.internal:3211` (use the actual HTTP port printed by your CLI).
3. Set both directional secrets in the **Convex deployment environment**, using the same values. Set `N8N_WEBHOOK_URL` to `http://localhost:5678/webhook/lendloop-events` for a host-based local Convex backend. A cloud Convex backend needs a reachable HTTPS n8n webhook instead.
4. Import and publish all three workflows before starting n8n:

```sh
docker compose --env-file .env.local run --rm n8n import:workflow --separate --input=/workflows
docker compose --env-file .env.local run --rm n8n publish:workflow --id=lendloop-errors
docker compose --env-file .env.local run --rm n8n publish:workflow --id=lendloop-notifications
docker compose --env-file .env.local run --rm n8n publish:workflow --id=lendloop-overdue
docker compose --env-file .env.local up -d
```

Open [localhost:5678](http://localhost:5678) and finish the local owner-account setup to inspect executions. The Docker volume persists workflow state and the encrypted n8n database. The editor binds to loopback. `N8N_SECURE_COOKIE=false` is for this local HTTP setup only. Stop the container before reimporting workflows, then publish the updated versions and restart it.

### Workflows

| File                             | Trigger                              | Behavior                                                                                                                                               |
| -------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `n8n/request-notifications.json` | Signed webhook                       | Verifies the inbound envelope, then sends a signed callback which atomically records one mock notification. Responds only after the callback succeeds. |
| `n8n/overdue-reminders.json`     | Daily at 09:00 UTC (or operator run) | Fetches overdue loans through a signed Convex HTTP request, verifies the signed response, and records each reminder through a signed callback.         |
| `n8n/error-handler.json`         | Failed workflow                      | Records only workflow/execution references in Convex. Its own failures remain visible in n8n execution history.                                        |

JSON exports contain code and environment-variable **names**, never secret values. `scripts/generate-workflows.mjs` regenerates them. The Code nodes require the built-in `crypto` module and access to the named integration environment variables; Compose enables these. **Only trusted operators may edit these workflows**, because editor access confers access to the integration environment. The local Compose uses n8n's internal JavaScript runner; use isolated external runners and a dedicated secrets scope before production.

## Architecture

```mermaid
flowchart LR
    Browser[Next.js browser] --> Clerk[Clerk session]
    Browser --> Convex[Convex queries and mutations]
    Clerk -->|verified JWT / convex audience| Convex
    Convex --> DB[(Tools / loans / events)]
    DB --> Outbox[Scheduled outbox delivery]
    Outbox -->|HMAC A| Webhook[n8n request workflow]
    Timer[n8n daily schedule] -->|HMAC B| HTTP[Convex HTTP actions]
    Webhook -->|HMAC B callback| HTTP
    HTTP -->|HMAC A response| Timer
    HTTP --> DB
    Error[n8n error workflow] -->|HMAC B / reference only| HTTP
```

- **Next.js** renders the public/member workspace. Clerk manages identity. Snow UI's button primitive and theme tokens support the custom responsive layout; native modal dialogs provide focus containment and Escape handling. React escapes listing text.
- **Convex** owns every permission and transition. User IDs come from `ctx.auth`, never request arguments. Public functions project only names/categories. Private loans are queried by participant, with an explicit administrator branch.
- **Reservations** use inclusive ISO calendar dates in UTC, up to 90 days. Both request and approval check overlaps; Convex's serializable mutations prevent concurrent approvals from both winning. Pending requests do not reserve a tool. An overdue active loan blocks further approvals until returned.
- **Outbox** insertion happens in the same mutation as the loan transition. The event stores only the loan ID, opaque recipient subject, kind and status. Created requests notify the lender; decisions notify the borrower; cancellation/return notify the other participant.
- **Delivery** uses a Convex scheduled action with a 20-second timeout, five attempts and exponential backoff (1, 2, 4, 8 minutes before exhaustion). A five-minute recovery cron catches due pending events. Exhausted events stay visible; admins can retry.
- **Mock notifications** are records in `notifications`, inserted transactionally with event completion. Repeated or concurrent callbacks create one record. This proves idempotence for the chosen mock sink. A real external mail provider would need its own event-based idempotency key and delivery ledger; this project does not claim exactly-once email delivery.
- **Reminders** use a unique `loan:reminder:UTC-day` key. The daily workflow writes back immediately; a five-minute outbox fallback handles interrupted runs. A return occurring before completion suppresses a stale reminder. n8n nodes retry three times; failure references and event history make failures inspectable.

## Integration contract

All n8n/Convex integration requests and responses use JSON envelopes:

```json
{
  "timestamp": "Unix-seconds",
  "payload": "base64-encoded-UTF8-JSON",
  "signature": "hex-HMAC-SHA256"
}
```

The signature covers the exact string `timestamp.payload`. Messages expire after five minutes. Separate secrets restrict the two directions. Payload encoding avoids JSON reserialization differences; it is **not encryption**. Use HTTPS beyond local loopback. Convex caps inbound bodies at 16 KiB, verifies signatures before parsing the inner schema, and ignores client-supplied recipient/status in write-backs. A callback only supplies `eventId`; the stored outbox is authoritative.

| Endpoint                    | Signed inner payload                          | Signed response                                                                                |
| --------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `POST /automation/overdue`  | `{}`                                          | List of overdue reminder jobs, containing event/loan IDs, opaque recipient, kind and status    |
| `POST /automation/complete` | `{ "eventId": "..." }`                        | `{ "ok": true, "duplicate": true/false }`, or a skipped marker for a no-longer-needed reminder |
| `POST /automation/error`    | `{ "executionId": "...", "workflow": "..." }` | `{ "ok": true }`                                                                               |

Replays within the freshness window are harmless for notification writes and error references. Overdue preparation deduplicates by loan/day. Invalid signatures get a non-success response; invalid operations cannot create notifications for unknown events.

## Privacy and production decisions

No healthcare data is used. Clerk holds authentication identifiers; Convex uses opaque Clerk subjects rather than copying emails or profile names. Visitors receive no owner IDs. Integration events contain no addresses, email addresses, listing descriptions or authentication tokens. Listing forms ask users to exclude personal details. Even tool names can contain user-entered personal information; moderation and abuse controls would be required for a public community.

There are no source-embedded credentials, default administrator accounts or published test-user passwords. `.env*`, `.clerk`, local Convex state, test traces and build output are excluded from Git. Successful n8n execution data is not retained; failed execution data is pruned after seven days and must remain operator-only. Convex failure messages are fixed text, so credentials and external response bodies do not reach members.

Before production:

- Use owned Clerk/Convex production instances, managed secrets, HTTPS ingress, appropriate regions and verified service agreements. Temporary accountless Clerk/local Convex are evaluation tools.
- Isolate n8n editor access, use external task runners with restricted environment forwarding, disable insecure cookies, rotate directional keys, and monitor dead letters and error-workflow failures externally.
- Add pagination and indexed status/date queries. This small-board implementation scans tools/loans; a larger board requires a paginated queue, fair batching and load tests to prevent starvation. Do not use the unbounded catalog for an Internet-scale deployment.
- Add per-user request/creation limits, administrator audit records, moderation, data-export/deletion procedures and a documented retention policy. Soft deletion intentionally retains histories; it is not an account erasure mechanism.
- Add provider idempotency before replacing logged mocks with external notifications, reconciliation for ambiguous deliveries, deployment backups, tested restoration and alerting. Configure clock synchronization for signatures.
- For a clinical product, perform a separate data-flow/threat assessment, define access purposes and minimum necessary fields, agree retention and contractual obligations, and validate the applicable requirements. This tool-sharing prototype makes no healthcare compliance claim.

Rollback: redeploy the previous app and Convex function revision, preserve the current n8n workflow export and database volume, and restore compatible versions together. This initial schema has no destructive migration. Take a Convex export and n8n backup before schema changes; test restoration before using real data.

## Verification

```sh
npm run check              # lint, types, backend/signature tests, production build
npm run test:e2e           # browser smoke; full Clerk scenarios when test env is configured
npm audit
```

The backend suite exercises public projection, anonymous/foreign access, role escalation attempts, listing validation, concurrent reservation conflicts, all loan transitions, administrator removal, retry exhaustion, reminder deduplication and signed HTTP rejection paths.

For **real** Clerk/Convex/n8n tests on a disposable local setup:

```sh
node scripts/setup-test-users.mjs
npm run test:e2e
node scripts/integration-check.mjs
```

`setup-test-users` creates three synthetic users in a **Clerk development** instance, stores credentials only in ignored `.env.test.local`, and configures the synthetic admin. It changes `ADMIN_SUBJECTS`, so never run it on a shared deployment. Browser tests use Clerk's supported testing helper to establish real sessions, then drive actual UI mutations without a production auth bypass.

The evaluation scripts load `.env.local` and optional `.env` with the same precedence as the Convex CLI, then require a local/anonymous deployment and a parsed loopback Convex origin. They refuse inherited deployment keys, token aliases and self-hosted overrides, because those can otherwise take precedence over the local selection. It creates synthetic loan data through normal API operations and an operator-only import for an overdue fixture; it executes the exact exported n8n reminder workflow without waiting for the clock. It verifies actual webhook delivery, signed callbacks, duplicate callbacks, daily deduplication and signature rejection. Historical synthetic test records remain in the local database.

CI runs lint, types, backend tests, build and the no-credentials browser smoke. Live service tests require a separate disposable environment; no development credentials are committed or handed to pull requests. See [docs/VERIFICATION.md](docs/VERIFICATION.md) for the recorded verification scope and limitations.

## AI assistance

OpenAI **Codex** was used to implement the project, write tests and documentation, and investigate integration failures. Verification results and remaining operational limitations are recorded explicitly. There are no production LLM features in this application.
