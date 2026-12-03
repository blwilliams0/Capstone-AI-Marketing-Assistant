# V1 deployment runbook

Use the local workspace for capstone acceptance. This runbook prepares optional hosted adoption. Hosted staging requires separate authorization, and production requires the accepted merge, client-owned services, a clean-data check and a go-live decision. The preferred handoff is December 7–8 Pacific, with December 10, 2026 as the latest target subject to acceptance. [Release checkpoints](V1_RELEASE.md) · [Local rehearsal](DEMO_SCRIPT.md)

## Supabase and application inventory

| Environment | Verified from the repository | Operator work |
| --- | --- | --- |
| Blake’s development project | The generic Supabase integration can point to multiple environments. The shared development ref is `mbreqjzeahistjyrhwto`. Its dashboard settings, migrations and data were outside this review. | Preserve this project. Use distinct refs, credentials and storage for staging and production. |
| New hosted staging | `render.yaml` separates static web, Node 24 API and worker. Real Auth, blocked placeholder ingress, $0 AI and manual deployments are configured. | Approve the protected hosting plan and reviewer ingress, then create a separate Supabase project and test an exact candidate SHA with fictional material. |
| New client production | `render.production.yaml` supplies the same stack and real Auth, with a $100 AI ceiling and manual deployments. Existing code implements signed media, staff roles, invitation and recovery, normal migrations and exact-version approvals. | The Pocket owns the vendor accounts, DNS, billing, administrator recovery and backup storage. Provision fresh services, verify empty data and import only explicitly cleared organizational material. |

## Decisions and access to arrange

1. Name the client’s primary and backup platform owners and approved deploy operator. Give them individual accounts, MFA and access to the client’s password-manager vault. Agree with the repository owners on a client-controlled repository or authorized mirror of the accepted source. In Render, install the GitHub connection for that repository only. Account credentials and billing belong to The Pocket.
2. Approve the staging and production domains, both providers’ U.S. regions, protected reviewer access and separate infrastructure costs. Oregon/US West is the initial locality to compare in both dashboards. Use separate Supabase projects with independent passwords and keys. Where project access must be narrower than organization membership, use separate organizations.
3. For the protected staging template, approve Render Scale or Enterprise and collect allowed reviewer egress CIDRs privately. If Scale is unsuitable, continue local acceptance until the team designs and verifies a lower-cost authenticated edge with protected origins.
4. Supply the approved staff roster privately with the name, email, role and environment for each person. Include the client’s management administrator, a separate management backup, and Deagan’s own account and assigned role. Supply staging test identities separately. Decide the Auth sender domain, recovery contacts, backup retention and monitoring owner. Authorize production AI activation and optional reminder email separately. [Render plans](https://render.com/docs/platform-features-by-plan)

## Supabase dashboard steps for each new project

1. In the approved organization select **New project**, choose the authorized region, and save the unique database password in the client vault. Record the project ref separately. Confirm the plan and charges before commissioning.
2. In **Authentication → URL Configuration**, set **Site URL** and **Redirect URLs** to the exact HTTPS web origin sent by the app. Keep wildcard, localhost and different-environment redirects out. Match the API’s `WEB_ORIGIN` to that origin.
3. In **Authentication → Sign in / Providers** or **General configuration**, enable email/password and confirmation. Turn off **Allow new users to sign up** and **Allow anonymous sign-ins**. Require at least 12 characters. In **Authentication → JWT Signing Keys**, use asymmetric ES256 for each new project. Check its public `/auth/v1/.well-known/jwks.json` lists a signing key. The API verifies the token’s issuer and authenticated audience and reads access from the employee’s database membership. [Auth options](https://supabase.com/docs/guides/auth/general-configuration) · [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) · [Signing keys](https://supabase.com/docs/guides/auth/signing-keys)
4. In **Authentication → Emails → SMTP Settings**, add the approved SMTP host, port, login, password and verified From address. Configure provider-supplied DNS records and disable link rewriting/tracking for Auth mail. Review the invite and reset templates and send authorized staging tests. Supabase’s built-in SMTP delivers to project-team addresses and currently allows two messages per hour. Auth delivery and optional app reminder email use separate settings. [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
5. In **Project Settings → API Keys**, copy the **Publishable key** for the web build and the **Secret key** for API invitations/storage and authorized bootstrap. In **Connect**, choose the **Session pooler** URI on port 5432 for IPv4-only networks. Direct port 5432 is also supported on a suitable network. Use the approved project password with URL encoding and append `?sslmode=verify-full`. If the host needs the project CA, store the Supabase certificate securely and point `NODE_EXTRA_CA_CERTS` at its file. Verify certificate validation in staging. [Postgres connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement) · [API keys](https://supabase.com/docs/guides/api/api-keys)

## Render setup and values

| Service | Set only for the intended environment |
| --- | --- |
| Web | `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the matching project and `VITE_API_URL` from the approved HTTPS API origin. The static build includes the bundle scan and SPA rewrite. |
| API | `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` and `WEB_ORIGIN`. Use template values `API_PORT=10000`, `NODE_ENV=production` and `AUTH_MODE=supabase`. |
| Worker | Matching server-only `DATABASE_URL`. Start with `REMINDER_EMAIL_MODE=disabled`. The worker has no public endpoint. |
| AI and Instagram | Staging uses `AI_MONTHLY_BUDGET_USD=0` with the Anthropic key absent. Production uses `AI_MONTHLY_BUDGET_USD=100` with the key absent until activation. Keep `AI_ISOLATED_EVALUATION=false`, omit `AI_EVALUATION_MAX_CALLS`, and keep `INSTAGRAM_ENABLED=false`. Start all three live photo/feed/reference flags at false. |

In Render, connect the approved repository. **New → Blueprint** can provision billable services. For staging, replace both TEST-NET placeholder ranges in the approved provisioning copy of `render.yaml` with the reviewer CIDRs. For production select the separate `render.production.yaml` path on the accepted main branch. Keep automatic deployments and PR previews off. Deploy each service with **Manual Deploy → Deploy a specific commit** and record the SHA. For branded domains, add the exact DNS records Render supplies, wait for HTTPS verification and use those origins consistently in Auth, API CORS and the web build. [Blueprint spec](https://render.com/docs/blueprint-spec) · [Manual deploys](https://render.com/docs/deploys) · [Inbound IP rules](https://render.com/docs/inbound-ip-rules) · [Custom domains](https://render.com/docs/custom-domains)

Keep `TRUST_PROXY=0` until the operator verifies actual peer addresses, the trusted chain and ingress sanitization. Two controlled clients should receive separate IP buckets after trusted proxies are configured. Adding an earlier spoofed address must leave the client in the same bucket. With trust off, a proxy can share a bucket across callers and application membership limits still apply. Repeat the ingress check in production. [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies.html)

## Exact command sequence for a new database

From the approved checkout with Node 24, load `POCKET_HOSTED_ENV` as staging or production, and `POCKET_HOSTED_PROJECT_REF` from the new project. Load `SUPABASE_URL`, `DATABASE_URL`, `SUPABASE_SECRET_KEY`, `WEB_ORIGIN` and any CA file through the client vault or secure environment injection. The guarded preflight matches the selected ref with the project URL and database URI and rejects Blake’s ref. Independently match the new dashboard project before any write.

```bash
npm ci &&
npm run build -w @the-pocket/shared -w @the-pocket/db &&
node scripts/v1-hosted-preflight.mjs --target-only &&
npm run db:migrate &&
node scripts/v1-hosted-preflight.mjs --empty &&
npm run db:migrate
```

On a fresh launch, enter the new project’s environment values explicitly before each block. Verify the branch and remote shown by Git before running it. A fresh migration run should apply 001–043. The read-only empty check compares the migration ledger and checks application rows, Auth identities and object rows. The final run should apply zero migrations. Run before starting services or inviting staff. On a future populated upgrade take a backup, rehearse on a separate restore and use the approved migration plan for that release.

```bash
node scripts/v1-hosted-preflight.mjs --target-only &&
npm run create-media-bucket -w @the-pocket/api &&
npm run bootstrap-admin -- --email "<approved-owner-email>" --name "<approved-owner-name>" --restaurant "The Pocket"
```

In **Storage → Buckets → post-media**, verify public access is off. Confirm API process health, authenticated membership, private photo upload/viewing and worker startup separately. Have the verified administrator use **Staff Management → Invite someone** for approved individual accounts. Verify password creation, recovery, cross-device synchronization and revocation/restore with real staging identities. Manager and Deagan access follow the approved roster. [Private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals) · [Client initialization](CLEAN_CLIENT_INITIALIZATION.md)

## AI activation and expense controls

In the approved client **Claude Console → Workspaces**, create a dedicated workspace. Under **Spend limits** set the approved monthly limit and notify the management mailbox at agreed thresholds, such as $80 and $95. Create an API key for that workspace and add it only to the production API as `ANTHROPIC_API_KEY` after authorization. Keep the app ceiling at 100 and review vendor invoices monthly. Only enable `AI_LIVE_PHOTO_ADVICE=true` and `AI_LIVE_FEED_REVIEW=true` when their respective workflows are approved. Keep external reference processing off. Its separate activation requires configuration, rights and exact-version consent.

Management can see feature readiness and adjust the effective budget under **Performance Insights → AI operating costs**. Setting the budget to 0 pauses new dispatches, with manual tools still available. Removing the API key and manually redeploying disables the provider. Requests already dispatched can complete. Application estimates and provider billing can differ. [Claude workspace and spend controls](https://support.claude.com/en/articles/9796807-create-and-manage-workspaces-in-the-claude-console)

## Itemized monthly estimate

Public USD price points checked for the December 2 Pacific release review. Confirm dashboard totals before approving purchases. Taxes and usage above quotas are additional.

| Item | Staging | Client production |
| --- | --- | --- |
| Render | Static site plus Standard API $25 and Starter worker $7. The protected ingress option adds Scale at $499/month unless already covered. | Static site plus $32 compute and recommended Pro at $25/month for multiple operators, or $57 total for Render. |
| Supabase | Separate Free may work for short fictional staging with quotas and idle pausing. An additional Micro is normally $10/month after the paid organization’s compute credit. A separate Pro organization starts at $25/month. | Pro starts at $25/month, with a credit for one Micro and seven days of daily DB backups. |
| Anthropic | $0 with no key. | Actual provider charges, within the $100 approved app allowance and separate provider controls. |
| Email | Auth SMTP requires an approved sender. Optional reminder email starts off. | Resend lists $0 for 3,000 transactional emails/month with a 100/day limit, or $20 for 50,000. |
| Bandwidth and file storage | Render Pro includes 25 GB outbound and Scale 1 TB. Overage listed at $0.15/GB. | Supabase Pro lists 250 GB uncached egress then $0.09/GB and 100 GB file storage then $0.0213/GB. Confirm registrar and extra-domain charges separately. |
| Backup and maintenance | Budget restore-project time and encrypted object storage separately. | Optional PITR starts at $100/month. Budget for encrypted object copies, monitoring and operator time for monthly review and restore drills. |

The protected Render staging option is about **$531/month** before Supabase and mail. The recommended separate production baseline is about **$82/month** before AI, mail, overages, backup copies and maintenance. At the full AI allowance the production subtotal would be **$182/month** before those other charges. [Render workspace pricing](https://render.com/docs/new-workspace-plans) · [Render pricing](https://render.com/pricing) · [Supabase pricing](https://supabase.com/pricing) · [Resend pricing](https://resend.com/pricing?product=transactional)

For the capstone, the local rehearsal avoids hosted overhead and keeps the same application workflows. For eventual adoption, compare the existing three-service configuration with a same-origin web/API deployment using the current built assets and Express application. A consolidated entry point could reduce separate configuration and CORS handling. Negotiate actual plans before assuming a compute saving. Validate web caching, proxy/CSP, production Auth redirects, private media, upload limits, PWA and rollback before adopting it. The reminder worker remains independently supervised and Supabase projects stay separated by environment. Retain the existing templates until an alternative passes those hosted gates.

## Recovery and operations

- Track the deployed SHAs, migration ledger, project refs, access owners and alert contacts. Monitor unauthenticated process health and signed-in API health separately, plus worker failures and backlog, Auth delivery, connection pressure, storage errors and provider charges. Triage with sanitized request IDs. Review access when staff depart, and rotate exposed credentials through the client vault.
- Copy private object bytes separately from Postgres backups. Keep the matching snapshot and object manifest with paths, sizes and hashes in approved encrypted storage. Rehearse restoration to a different empty project, restore database and objects, assign new environment credentials, verify Auth settings, and check record counts, hashes, permissions and approval history before cutover. [Supabase backup behavior](https://supabase.com/docs/guides/platform/backups)
- Record the previous healthy web/API/worker builds and a compatible migration plan before deployment. For an incident, pause AI, gather sanitized diagnostics and manually roll the three services back to compatible SHAs. Recheck membership, private access and queue processing. For an incompatible database change, validate a separate restore before an authorized cutover. Preserve the affected database and audit history. [Render rollback](https://render.com/docs/rollbacks)
- Keep email reminders off until separately approved. The existing worker accepts `REMINDER_EMAIL_MODE=resend`, a matching `REMINDER_APP_ORIGIN`, verified `REMINDER_EMAIL_FROM` and a worker-only `RESEND_API_KEY`. Test employee opt-in and failure handling. Serve the app manifest and root service worker with update-friendly caching. The existing PWA uses network-only navigation. [Hosted acceptance matrix](V1_RELEASE.md#hosted-acceptance-and-release)
