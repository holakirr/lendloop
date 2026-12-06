# Verification record

This record describes observed checks, not a production-readiness guarantee.

## Local environment

- Node.js 26.13.1 on macOS; CI targets Node.js 24 LTS.
- Next.js 16.5.0, Clerk Next.js 7.12.0, Convex 1.51.1.
- Actual local Convex backend, temporary Clerk development application, synthetic lender/borrower/admin users.
- n8n 2.50.7 in Docker, pinned image digest in Compose.

## Observed so far

- Lint and TypeScript checks passed.
- 15 backend/signature tests passed, including stale-reminder suppression and dispatch failures.
- Production build passed with the complete Clerk integration.
- Actual Clerk browser sessions completed listing create/edit, borrowing, approval, return, automation activity, deletion, administrator trust/removal.
- Public browser tested at 1440 px and 390 px without horizontal overflow.
- Actual Convex → n8n webhook → Convex completion passed; duplicate callbacks accepted idempotently.
- All three workflow JSON exports imported and published in n8n. Failed webhook invokes the separate error workflow successfully.
- npm audit reported zero known vulnerabilities after overriding transitive `ws` to the patched release.

## Pending before publication

- Final signed overdue workflow and regression pass.
- Independent review of the complete immutable diff and fixes.
- GitHub CI and anonymous repository access.

## Limits

Mock notifications are database records, not external email delivery. Local service tests do not establish production scale, availability, disaster recovery or compliance. Production hosting is deliberately not provisioned. The repository can be evaluated locally with dedicated service keys.
