# Public portfolio demo

Frontend: a dedicated Vercel project and `lendloop.holakirr.com`. Authentication: the owned Clerk production instance with verified domain/email DNS and email/password login. Backend: the dedicated Convex production deployment. Only fictional tool data is seeded.

## Environment boundaries

- Vercel receives only `CLERK_SECRET_KEY`, the public Clerk publishable key, public Convex URL and `NEXT_PUBLIC_DEMO_MODE=true`. Configure the sign-in/sign-up route variables for the existing routes. No automation secrets go to Vercel.
- Convex receives `CLERK_JWT_ISSUER_DOMAIN`, `ADMIN_SUBJECTS`, `DEMO_MODE=true`, both directional integration secrets and `N8N_WEBHOOK_URL`.
- The private Docker deployment receives the Convex HTTP URL, integration keys, its own n8n encryption key and runner auth token. It receives no Clerk secret or Convex deploy key.
- Use ignored files with mode 0600 for local/host secrets. Do not copy the development `.env.local` into the public deployment.

## Automation host

Run `docker compose --env-file /private/path/demo.env -f deploy/compose.demo.yaml ...` from the checkout. Import and publish the three workflows using the same CLI commands as the root README, substituting this Compose file. Start `n8n`/`runners` before the gateway. The editor is loopback-only on port 5690; only the signature-verifying gateway is bound to the private ingress interface on port 5310. Set `GATEWAY_BIND` to that private interface, never a public wildcard.

The edge HTTPS virtual host routes only `/lendloop-webhook` to this private gateway. It retains its existing fallback upstream for every other path. Review the exact host configuration diff, validate it and back it up before a graceful Caddy reload. The gateway rejects unsigned/stale/oversized messages before starting n8n work. n8n then repeats signature validation inside the workflow. The runner is a separate container with no database volume; its module allowlist contains only crypto and its forwarded integration environment is explicit.

The site banner tells visitors this is a portfolio demo and requests synthetic information. Demo-only backend limits allow 20 successful writes/account/minute, 10 active listings/account, 60 stored listings globally and 300 stored requests globally. Deletion does not free the global history capacity. Ordinary self-hosted installations are unchanged unless `DEMO_MODE=true` is set. Public registration still uses Clerk; administrators are never assigned by the browser.

## Release and rollback

1. Review the immutable full diff, run CI including both TypeScript projects and meaningful limit/gateway tests.
2. Configure owned auth, verify DNS/TLS, create the JWT template named `convex` with audience `convex`, and verify a token against Convex.
3. Deploy the reviewed backend, isolated automation stack and frontend with explicit environment targets. Seed fictional listings using an operator-only import; do not make a public seed function or publish admin credentials.
4. Check anonymous projection, real member listing/request/approval/return, foreign-access rejection, signed callback/daily reminder deduplication and invalid signature rejection over the public HTTPS path. Verify all other paths on the shared ingress still use their original service.
5. Record exact frontend source/deployment, backend target, host release revision and observed results in the private job-search work log. Put the verified public URL in the root README.

Rollback removes the exact gateway path from the edge config and restores its previous file/reloads Caddy, reverts the Vercel frontend deployment, and redeploys the previous compatible Convex functions. Keep the n8n volume and deployment secrets; never remove another application's containers or volumes. The new `writeLimits` table is additive; rolling back functions does not require deleting it. If this initial demo has no previous deployment, unpublish its frontend/domain and stop only the `lendloop-demo` Compose project. Domain records created solely for the demo are recorded separately so they can be removed without touching the parent zone.
