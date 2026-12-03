# Clean client initialization

Use a new, authorized client database and private media storage. Start with the guarded target and empty-state commands in the [V1 deployment runbook](DEPLOYMENT.md#exact-command-sequence-for-a-new-database). Never clone the practice, evaluation, or team database into the client project. Adopt a release commit and review pending migration numbers with the team before running them. Back up a staging database before testing upgrades.

| Workspace | Identity | Database and material | AI |
| --- | --- | --- | --- |
| Practice | Explicit local mock roles | Dedicated loopback practice PostgreSQL, fictional materials and media | Mock |
| Isolated evaluation | Explicit local mock roles | Separate evaluation PostgreSQL and evaluation-only fictional material and history | Approved live key, persistent spending and call limits |
| Staging | Individual Supabase staging identities | Separate staging project and authorized test material | Disabled unless a separate evaluation is approved |
| Production | Individual Supabase client identities | Fresh client database and private media | Client-approved service and spending controls |

## Provisioning checklist

1. Obtain approvals for hosting, region, account ownership, retention, backups and cost. Assign separate database, Supabase and provider credentials. Scope the allowlisted Auth redirect to the HTTPS client origin. Confirm asymmetric Auth keys, disabled public signup and protected invitation and recovery delivery.
2. Configure the web build using the public project URL, publishable key and API URL. Run the bundle check. Put server-only settings in the service secret store and restrict deployment access. Use explicit production Node and Auth settings. Keep live evaluation and fictional Instagram flags off.
3. With the operator's approved production environment loaded, apply ordered migrations with `npm run db:migrate`. Ordinary migrations create schemas, privileges and domain protections. Practice fixtures are invoked separately by the dedicated preview launcher. Never run the practice seed scripts against the client database.
4. Verify empty domain tables and no practice restaurant identifier. Run `npm run bootstrap-admin -- --email "<authorized-owner-email>" --name "<authorized-owner-name>" --restaurant "The Pocket"` once. Use a single operator for this first invitation. A repeat for the same initial administrator reuses the tenant and membership. Additional administrators use Staff Management. An unrelated or practice tenant is rejected by initialization.
5. Verify sign-in, denied roles, empty workspaces, private storage, browser origins, a staged approval and export. Check `/health` for process readiness and separately verify an authorized database-backed endpoint. Verify app and worker startup and restore before authorized cutover.
6. Onboard approved knowledge through Brand Studio. Keep development and client administrators separate. Review development access during handoff and preserve only explicitly authorized accounts.

## Knowledge onboarding

- Map the Restaurant Knowledge Profile and the AI Knowledge and Testing Register to individually attributable fact proposals. Include a source, verifier, verification date and applicable expiry. Use tighter expiry for menus, hours exceptions, offers and events.
- Turn the Proposed Brand Identity Guide and approved marketing strategy into individual versions. Review the Management Meeting Worksheet in Brand Interviews or with management. Leave disagreement and unverified statements pending. Approve exact versions and select only stable guidance for the brand core.
- Use the Photography and Visual Identity Guide for Visual Standards and approved reference versions. Obtain separate image rights, team sharing and live-input permission where required. Upload operational menus as working documents as needed. Work in Advisor and attachments do not establish approved facts.
- Never transfer practice content, media, albums, feed data, interviews, performance data, conversations, preferences, approvals, postings, audit history, evaluation usage or reservations from another environment.

## Individual administrator invitation

1. An authorized application administrator signs in to the intended staging or client workspace with their own account and opens **Staff Management**.
2. In **Invite someone**, they enter the approved person's individual email and name, select **Admin**, and click **Send invitation**.
3. The recipient opens the invitation addressed to them, checks the application address, and enters and confirms their own password of at least 12 characters in **Choose your password**.
4. The recipient signs in with their own email and password. In **Staff Management → People with access**, check their row shows **Admin** and **Active**, and verify **Invite someone** is available. The server authorizes capabilities from the restaurant membership tied to their verified identity. The original administrator retains a separate account.
5. For an expired invitation, use password recovery with the same email and approved app URL, or ask the staging Auth operator to recover delivery. For a removed employee, an application administrator uses **Restore access** and selects the authorized role. The person can sign in with their original account or use recovery. Restoring access does not create a new identity or send a new email. Validate actual recovery and invitation delivery in staging.

Project dashboard membership does not grant restaurant administrator rights. Preserve one active administrator. Review authorization before adding client staff or changing account roles.

For the official workspace, The Pocket management controls infrastructure, billing, and the administrator roster. Begin with a management-approved owner administrator. Management authorizes separately invited accounts for Deagan, the internal trainer and primary support contact, and any other approved administrators. Invite other employees with the least-privileged appropriate role. Review standing access before handoff and verify the management primary and separate backup administrator accounts can both sign in.

## Operations and retention

- Terminate HTTPS at a controlled ingress. Route API calls and health checks to the isolated API process and configure static SPA fallback for the web app. Apply ingress body and timeout controls that accommodate documented upload limits and long AI requests. The application currently does not trust forwarded client-IP headers. Verify IP-based limits behind the selected ingress before enabling proxy trust. Keep the API and worker private to the deployment network where supported.
- Record safe request IDs, status and bounded error categories. Review provider and worker health separately and keep raw secrets, prompts, and provider responses out of shared logs. Configure incident response and rotation procedures.
- Back up PostgreSQL and private media together. Include database-host Auth backup coverage as documented by the host. Export object manifests and hashes to approved encrypted storage. Test a full restore to a separate empty project, recover database and media, compare record counts and hashes, then verify sign-in, role restrictions, signed access and approval integrity. Keep the staging database and original backups intact. A database dump alone does not include external storage objects.
- Revocation removes access at membership check. Content, exact approval history and approved contributions remain operational records. Private conversations, personal preferences, private reviews and private media remain scoped to their owners. Explicitly shared assets retain their existing sharing controls. Management should approve retention periods and deletion procedures for conversations, interviews, user-owned media, derivatives, reviews, evaluations, audit, and usage records. Existing bounded extract cleanup remains active. No blanket production purge or OCR was introduced.

## Guide outlines

- **Staff** · Sign-in and recovery, At a Glance, Advisor and private attachments, Brand Studio, photo and feed work, human approval, manual publication and privacy.
- **Administrator** · Staff and permissions, Brand Studio approval, visual consent, performance verification and exports, AI allowance, data retention, backups, recovery and handoff.

Phase 4F.3 adds `planning_entries`, `planning_notification_preferences` and `planning_email_receipts`. Verify each is empty before client onboarding. Verify there are no queued `reminders.email` jobs or fictional planning notifications. An optional worker can add system scan jobs after startup. Use default settings until each employee opts into email. Never copy practice or evaluation planning data, jobs or receipts.
