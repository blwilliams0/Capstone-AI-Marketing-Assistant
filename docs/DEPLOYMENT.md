# Deployment Notes

Status: **no production deployment exists and none has been tested.** This page records what is known today. Infrastructure provisioning and production acceptance are external. See the [client initialization and operations checklist](CLEAN_CLIENT_INITIALIZATION.md). Nothing here authorizes spending money: choosing and paying for hosting is the owner's decision.

## Render staging proposal

`render.yaml` adapts Blake's `95d4f3a` proposal for the release candidate. It defines a static web app, a Node 24 API, and a separate Node 24 background worker. Each service points to `integration/pocket-release-candidate` with automatic deployment disabled. The API and web site have a documentation-only IPv4 allowlist placeholder. Local validation passed against Render's published Blueprint schema. Render's account-specific validation belongs to the separately authorized staging setup. Importing a Blueprint can provision billable services. [Blueprint specification](https://render.com/docs/blueprint-spec)

| Component | Proposed service | Operational requirement |
| --- | --- | --- |
| Web | Static site, built with public staging Auth and API values | HTTPS, SPA fallback, production bundle check and approved reviewer ingress. |
| API | One paid `1c-2g` Node web service, with `/health` | Real Supabase Auth, private media, exact `WEB_ORIGIN`, and server-only DB and Auth-admin credentials. Validate concurrent document and media processing under the selected plan. One instance keeps the current in-memory IP and user rate limits in one process. |
| Worker | Paid `0.5c-512mb` background worker running `node apps/worker/dist/index.js` | Same staging database as the API, with its own server-side connection configuration. It continuously scans and delivers in-app reminders, and has no public listener. |

Render lists $25/month for the proposed API compute and $7/month for the worker, about $32/month for these two compute instances. Workspace costs, bandwidth, Supabase and later provider charges are separate. Render requires a Scale or Enterprise workspace for inbound IP rules on web services and static sites. Its free web instance sleeps after idle time and free compute does not cover the background worker. The original $25 application AI budget is an unapproved proposal. This staging template sets the application budget to $0 and omits live AI and email credentials. [Compute plans](https://render.com/docs/compute-plans) · [Pricing](https://render.com/pricing) · [Free limits](https://render.com/docs/free) · [Inbound IP rules](https://render.com/docs/inbound-ip-rules)

### Trusted ingress and rate limits

Render documents a public request path through Cloudflare and its load balancer. A forwarded chain can also contain entries supplied by the caller. `TRUST_PROXY` defaults to `0`. In production mode with Supabase auth, set a comma-separated list of verified proxy IP addresses or CIDRs only after confirming the actual path. The API resolves the client from the socket inward through trusted proxies and uses the first untrusted address. Invalid forwarded IP text falls back to the socket. Unspecific settings such as `1`, `true`, and unrestricted CIDRs are rejected. The local launcher explicitly keeps trust off. [Render ingress and forwarded addresses](https://render.com/articles/how-to-proxy-analytics-through-your-own-domain) · [Express proxy behavior](https://expressjs.com/en/guide/behind-proxies.html)

Before enabling trust in staging, confirm the actual application-side proxy peers, including every hop you intend to trust. Verify that the approved edge appends or overwrites the actual client address and sanitizes forwarded host and protocol, and that direct or private-network paths cannot present an approved proxy identity. Use two controlled clients to confirm distinct IP buckets and confirm that changing caller-supplied earlier addresses leaves one client in the same bucket. Keep the setting off if the path or peer ranges are uncertain. With trust off, requests arriving through one proxy share its IP bucket, and signed-in users still have their own application limits. Local regressions exercise direct untrusted peers, multiple trusted hops, spoofed earlier entries and malformed addresses. Live ingress verification remains part of staging acceptance.

### Authorized staging and later production

1. Approve the Render workspace, access-control plan, compute costs and the separate staging Supabase project. Use a protected staging environment, replace both placeholder allowlists with approved reviewer egress ranges, and review the chosen settings in Render's Blueprint validator before importing. Keep automatic deployments and PR previews disabled.
2. Prepare the staging database, private storage and Auth settings before starting the API or worker. Apply approved migrations intentionally. Supply the API and worker connection values through server-only environment settings. Check that the browser receives only the staging API URL, Supabase URL and public key.
3. Set Supabase Auth's Site URL and allowed invite/recovery redirect to the exact HTTPS staging web origin. Set the API's `WEB_ORIGIN` to that same origin. Verify real sign-in, private photo storage, the separate worker and least-privileged roles before inviting testers. Keep external integrations disabled during integration verification.
4. For a later approved production deployment, create separate client-owned services and databases with the approved release revision, production origins, private storage, authorized settings and a continuously running worker. Keep proxy trust off until verified on production ingress independently. Confirm a management-approved AI budget and provider credentials before enabling production AI. Review worker email and Instagram separately. Use explicit deploy and verified rollback plans. [Client initialization](CLEAN_CLIENT_INITIALIZATION.md)

## What must run

| Piece | How it runs | Needs |
|---|---|---|
| API | Always-on Node 24 process: `node apps/api/dist/index.js` after `npm run build` | `NODE_ENV=production`, `AUTH_MODE=supabase`, `SUPABASE_URL`, `DATABASE_URL`, `WEB_ORIGIN`, optionally `SUPABASE_SECRET_KEY` for invitations |
| Worker | Always-on Node 24 process: `node apps/worker/dist/index.js` | `DATABASE_URL` |
| Web app | Static files in `apps/web/dist` served by any static host | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_API_URL` at build time |
| Database and sign-in | Supabase (already created for development) | `npm run db:migrate` once, then after each new migration |

The web app is built with the public values compiled in. Server secrets are never sent to the browser; `npm run check:bundle` verifies that after every build.

## Safety guards built in

- The API **refuses to start** if `AUTH_MODE=mock` unless `NODE_ENV` is `development` or `test`. An unset `NODE_ENV` counts as production.
- The API refuses to start in real mode without `SUPABASE_URL` and `DATABASE_URL`.
- CORS allows only `WEB_ORIGIN`.

## Supabase requirement to confirm

The API verifies sign-in tokens using the Supabase project's public signing keys, published at `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`. This requires the project to use **asymmetric JWT signing keys** (ES256/RS256). If that address lists no keys, the project still uses the legacy shared secret and the verifier must be changed before sign-in will work. This has **not** been checked against the real project yet.

## Hosting

The architecture calls for an always-on U.S.-region Node host for the API and worker and a static host for the web app. Render is the documented staging proposal. Hosting selection, the workspace plan and deployment remain pending owner approval.

## Before real client data or live accounts

Follow the pre-handoff checklist in `The_Pocket_Client_Cost_Security_and_Maintenance_v0_1.md`. In particular: vendor account ownership, spending limits, backup and restore test, access review. None of these are done yet.

## Background notification delivery and installation

Run the existing worker continuously even if no browser is open. Keep `REMINDER_EMAIL_MODE=disabled` until management approves the provider and a staging delivery test. `mock` is for development and test. The optional `resend` adapter requires `REMINDER_APP_ORIGIN` set to the authenticated HTTPS origin, `REMINDER_EMAIL_FROM` set to a verified sending identity, and `RESEND_API_KEY` in the worker’s secret store. Verify a sender domain and the applicable SPF/DKIM/DMARC setup. Provide a monitored operational mailbox and monitor failed email jobs without logging payloads or secrets. Confirm current provider pricing and expected volumes before selecting a plan. In-app and mock delivery introduce no email-provider fees.

Keep production app, API and static assets on the intended HTTPS origin or configured authorized origins. Serve the manifest and service worker without immutable cache headers and keep the worker at the application root. The worker uses network-only navigation and never opens a cache. The browser and API use no-store for API requests and responses. Validate native installation on managed devices during acceptance.

SMS remains deferred. An approved implementation would require explicit channel opt-in, a verified number, prompt withdrawal and recognized opt-out handling, tenant/employee rechecks, private storage and minimized retention, anti-burst limits, and approved delivery and registration costs. The current setup collects no phone number.
