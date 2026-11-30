# Deployment Notes

## Render (free plan), added 2026-11-30

`render.yaml` defines two free Render services that deploy from `main`:
- `the-pocket-api`: the Node API. It sleeps after about 15 minutes idle, and the first request after that waits up to a minute.
- `the-pocket-web`: the static web app.

Both get default `onrender.com` addresses. There is no worker service; the API runs the reminder scans itself.

**Setup** (owner, in the Render dashboard):
1. Choose New → Blueprint and pick this repo.
2. Enter the secret values when asked. They stay in Render and are never stored in git.
3. After the first deploy, set `WEB_ORIGIN` on the API and `VITE_API_URL` on the web app to each other's address, then redeploy both.
4. In Supabase, go to Authentication → URL Configuration and set the Site URL (plus a redirect URL) to the web address. Invitation and password-reset links then open the hosted app.

`TRUST_PROXY=1` makes per-IP rate limits use the real visitor address behind Render's proxy.

Earlier notes follow.

Status: **no production deployment exists and none has been tested.** This page records what is known today. Full deployment, monitoring and backup procedures are Stage 5 work. Nothing here authorizes spending money: choosing and paying for hosting is the owner's decision.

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
