# Verification record

This record describes observed checks, not a production-readiness guarantee.

## Local environment

- Node.js 26.13.1 on macOS; CI targets Node.js 24 LTS.
- Next.js 16.5.0, Clerk Next.js 7.12.0, Convex 1.51.1.
- Actual local Convex backend, temporary Clerk development application, synthetic lender/borrower/admin users.
- n8n 2.50.7 in Docker, pinned image digest in Compose.

## Observed so far

- Lint and TypeScript checks passed.
- Backend/signature and local-target regression tests passed, including stale-reminder suppression, dispatch failures and refusal of overriding cloud credentials.
- Production build passed with the complete Clerk integration.
- Actual Clerk browser sessions completed listing create/edit, borrowing, approval, return, automation activity, deletion, administrator trust/removal.
- Public browser tested at 1440 px and 390 px without horizontal overflow.
- Actual Convex → n8n webhook → Convex completion passed; duplicate callbacks accepted idempotently.
- All three workflow JSON exports imported and published in n8n. Failed webhook invokes the separate error workflow successfully.
- npm audit reported zero known vulnerabilities after overriding transitive `ws` to the patched release.

## Final integration observations

- Exact exported daily overdue workflow executed through n8n's Execute Workflow Trigger (same handler as the daily schedule).
- Actual signed overdue fetch and write-back passed; repeat preparation retained one loan/day reminder.
- Duplicate callbacks left one actual notification record in Convex.
- Unsigned Convex HTTP and invalid n8n signatures rejected.
- Cold-start integration test waits for n8n readiness; delivery is allowed to exercise the first scheduled retry.
- Repeated browser tests exposed a live-update/native-details rendering issue. Activity now uses a stable event-creation order and a content wrapper; the repeated full browser suite passed after the fix.

## Release gates

Independent review covers the immutable implementation diff and every subsequent code delta. GitHub CI must pass on the final head before merge. The pull request records exact revision/check evidence. Anonymous repository access is checked before submission.

## Limits

Mock notifications are database records, not external email delivery. Local service tests do not establish production scale, availability, disaster recovery or compliance. Production hosting is deliberately not provisioned. The repository can be evaluated locally with dedicated service keys.
