# Deployment Notes

Status: **no production deployment exists and none has been tested.** This page records what is known today. Infrastructure provisioning and production acceptance are external. See the [client initialization and operations checklist](CLEAN_CLIENT_INITIALIZATION.md). Nothing here authorizes spending money: choosing and paying for hosting is the owner's decision.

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

The architecture calls for an always-on U.S.-region Node host for the API and worker (Render and Railway were named for evaluation) and a static host for the web app. No provider has been selected, priced or tested. Do not enable paid services without the owner's approval.

## Before real client data or live accounts

Follow the pre-handoff checklist in `The_Pocket_Client_Cost_Security_and_Maintenance_v0_1.md`. In particular: vendor account ownership, spending limits, backup and restore test, access review. None of these are done yet.

## Background notification delivery and installation

Run the existing worker continuously even if no browser is open. Keep `REMINDER_EMAIL_MODE=disabled` until management approves the provider and a staging delivery test. `mock` is for development and test. The optional `resend` adapter requires `REMINDER_APP_ORIGIN` set to the authenticated HTTPS origin, `REMINDER_EMAIL_FROM` set to a verified sending identity, and `RESEND_API_KEY` in the worker’s secret store. Verify a sender domain and the applicable SPF/DKIM/DMARC setup. Provide a monitored operational mailbox and monitor failed email jobs without logging payloads or secrets. Confirm current provider pricing and expected volumes before selecting a plan. In-app and mock delivery introduce no email-provider fees.

Keep production app, API and static assets on the intended HTTPS origin or configured authorized origins. Serve the manifest and service worker without immutable cache headers and keep the worker at the application root. The worker uses network-only navigation and never opens a cache. The browser and API use no-store for API requests and responses. Validate native installation on managed devices during acceptance.

SMS remains deferred. An approved implementation would require explicit channel opt-in, a verified number, prompt withdrawal and recognized opt-out handling, tenant/employee rechecks, private storage and minimized retention, anti-burst limits, and approved delivery and registration costs. The current setup collects no phone number.
