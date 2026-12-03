# V1 release finalization and client handoff

The December 2, 2026 consultation approved the proposed brand and creative direction and authorized an application AI allowance up to $100 per month. The Pocket calls its outdoor dining space the **Pergola**. Restaurant marketing remains separate from the Inn, with authorized referrals considered individually. The private consultation addendum holds the staffing clarification and its provenance. Historical research and interview transcripts retain their original wording. Management approves exact knowledge and content versions, publications, permissions and spending. A direction-level approval leaves individual facts, image rights, AI transmission and advertising approval subject to their own controls.

On December 3, 2026 Pacific time, the owner confirmed personal Mac testing and accepted `e7aaf909086d9311b98ca0f7fa8b57ef2b9604ff` for the Capstone Festival presentation and pre-production client handoff. She authorized the PR #9 merge and the V1 freeze. The acceptance record is a documentation-only follow-up to the tested source. The tag and release notes identify the verified merge and its checks. The Mac can continue running the accepted checkout and its existing workspace. [V1.0.0 release](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/releases/tag/v1.0.0) · [PR #9](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/pull/9) · [Mac rehearsal](DEMO_SCRIPT.md)

Capstone work now focuses on creative preparation, rehearsal, academic deliverables and final client documentation. Remaining live AI cases, native Safari and physical-device checks are tracked separately. Client-owned accounts, infrastructure costs, supplier setup and production rollout require a separate management decision. [Acceptance plan](CAPSTONE_LIVE_ACCEPTANCE.md) · [Deployment runbook](DEPLOYMENT.md)

## Phase 1 · Application candidate

| Checkpoint | Inspected and delivered | Verification and next gate |
| --- | --- | --- |
| A. Repository and existing acceptance | Compared remote `main` at `9f032d7`, PR #9 and the published feature baseline `a48bdb0`. Verified `integration-baseline-2026-11-30` points to the integrated main. Reviewed migrations 001–043, test history and previous release notes. | Owner reported live passes for recalling a prior four-week plan, opening its conversation link, finding the exact pending pricing proposal without using it as approved knowledge, reaching the response end and persisting recall after refresh. The response recalled the framework and acknowledged gaps in the week-by-week detail. V1 retains bounded recall. |
| B. AI availability | Extended existing assistant/feed status and administrator usage responses. Visual Studio, Photo Editor and Feed Planner display available, simulated, disabled, paused or unavailable states. Manual editing, Media Library, Feed Planner, and prior eligible feed evaluations remain accessible through their existing paths. | API tests cover disabled photo, available feed, simulated, paused and missing provider, with administrator-only controls. Chromium covers mock and suppressed controls in the desktop editor, library and mobile feed. Separate live subject-photo and feed acceptance requires authorized credentials and images. |
| C. Client knowledge | Prepared a private eight-entry proposal manifest with consultation provenance and source fingerprints. Active app guidance uses Pergola while historical records retain their original wording. The private package includes positioning, staffing and Inn boundary, four audiences, the six editorial series, five campaign concepts, posting cadence and visual-rights guidance. | Native PostgreSQL verified eight dry-run entries, eight pending versions and idempotent re-import. Confirm exact versions and separately verify current events, capacity, pricing, menus, hours, availability and published destinations before use. The manifest is an addendum to the existing private source package. The earlier curated `brand-package-revised-2026-11-30.json` was unavailable here. Select authorized earlier records from the owner’s private materials. |
| D. Photography | Reviewed the existing 46-image catalog and prepared a private metadata-only rights worksheet. The cleared-reference intake uses existing private photo upload, controlled sharing, Visual Standards and versioned approval. | The supplied catalog records a hold for all 46 and contains no completed permission evidence. The final image-bearing guide and in-app reference set need management’s selected file IDs, actual originals, rights/credit evidence, subject consent and approved audiences/channels. External AI needs its own permission. The worksheet holds the categories and guidance while those decisions are pending. |
| E. Regression and integration | Rehearsed the fresh and populated native database paths, automated role/data checks, full app suite, bundle scan and focused browser flows. The owner subsequently accepted `e7aaf90` and authorized the merge. | The release records the exact verified merge, migration ledger and recovery SHA. Hosted acceptance remains separate. [Test log](TEST_LOG.md) · [V1.0.0 release](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/releases/tag/v1.0.0) |

## Private organizational onboarding

1. Keep the dated manifest and original source files in the client-owned private archive. After the target has passed the clean launch gate and a management administrator can sign in, verify the hosted project and workspace UUID. From the approved checkout with the authorized `DATABASE_URL` in the environment, run the existing importer first without `--apply`.

```bash
node scripts/v1-hosted-preflight.mjs --target-only &&
npm run import-brand-package -w @the-pocket/api -- \
  --manifest "/secure/path/pocket-v1-brand-proposals-2026-12-02.json" \
  --workspace "<authorized-workspace-uuid>" \
  --as-email "<authorized-active-admin-email>" \
  --authorized-hosted
```

2. Review the dry-run outcomes and exact entries. Repeat with `--apply` only after authorization. Any collision or changed existing record needs review through Brand Studio. Approve exact versions individually and include only stable, approved facts and guidance in Brand Core. Existing pending evaluation proposals belong to that evaluation workspace. [Existing import procedure](BRAND_INTELLIGENCE.md#storage-and-repeatable-import)
3. Confirm each image ID, original file/hash, license, subject consent, credited author, permitted audience and channels, expiry date and approver in the private rights worksheet. Keep archive-only inspiration, organizational reference, publicly publishable images and external-AI permission distinct. For an eligible team reference cleared for the shared media workflow, the authorized custodian uploads the approved file privately, applies the approved sharing level, then opens **Visual Standards → Add visual standard → Reference**. Select the exact saved image and add the documented classification, rights rationale and credit. Management reviews and approves that version. Test read access as a contributor. Use only cleared images and credits in the final guide. The shared media picker has no separate publication-license flag. Keep reference-only files in the approved private guide and archive if public selection must be prevented. Their authorized text guidance can still be recorded in Brand Studio.
4. Public marketing clearance is a separate editorial and rights decision. The existing appraisal/approval workflow still binds the exact media and copy for publication. Keep external reference transmission off. If later authorized, verify current sharing and obtain the asset owner’s exact-version live-image consent in Visual Standards before enabling external reference processing. Retire or restrict records when rights expire or change.

## Phase 2 · Hosted preparation

| Checkpoint | Inspected and delivered | Owner or operator decision |
| --- | --- | --- |
| F. Hosted architecture | Reviewed Render’s templates, access plan, pricing, vendor setup and Supabase integration. The two templates use manual deployments, real Auth and separate values. | Confirm staging ingress and actual plan price, client owners, region, domains, authorized repository access, database and mail credentials, and deployment windows. [Hosted setup and costs](DEPLOYMENT.md) |
| G. AI financial protection | Hosted startup rejects a ceiling above $100. The existing workspace budget API enforces the configured maximum and logs changes. Request reservations, unknown-usage diagnostics and actual settlement remain on the current Pacific-month ledger. The isolated evaluation retains its cumulative 100-call and $10 protections. | Staging starts at $0. On separately approved production activation set the client workspace limit and alerts and verify priority workflows. Earlier-month unresolved records remain auditable; production uses current-month reservations and the existing short cross-month hold for in-flight work. |
| H. Clean initialization | Added the hosted target and empty-state preflight around existing migration/bootstrap operations. It rejects the shared development ref, matches the new project, and checks strict transport, exact ledger, Auth, application and storage tables. | Create fresh projects. Capture empty-state evidence before initialization. Import selected organizational knowledge and approved materials only. Prior personal data, practice accounts, approvals, media and reservations belong to their original environments. |
| I. Real employee accounts | Existing Supabase invitation/remediation, recovery, active role enforcement, revoke/restore and last-admin protection were reviewed. | Approve roster, roles, sender domain and tested delivery. Confirm a separate management backup administrator and Deagan’s individual approved role. Use individual staging and production identities. |
| J. Recovery and readiness | Added step-by-step dashboard, credential, provisioning, monitoring, backup, restore and rollback instructions with an acceptance matrix. | Accept actual infrastructure, restore drill, Safari/mobile and production smoke results before cutover. [Deployment runbook](DEPLOYMENT.md) |

## Presentation preflight

- Before the meeting, identify the workspace and test each workflow using fictional assets. Open **Performance Insights → AI operating costs → AI capability readiness**. Confirm writing, **Creative Photo Review and AI editing**, and **Feed evaluation** independently. Test manual editing and a saved layout with AI paused.
- The local practice launcher uses the simulated provider. For a separately authorized isolated live demonstration, keep the existing 100 cumulative calls and $10 allowance. In the launch block set `AI_LIVE_PHOTO_ADVICE=true` for subject review/editing and `AI_LIVE_FEED_REVIEW=true` for feed review. Leave `AI_LIVE_REFERENCE_IMAGES=false`. Review consent and permitted fictional subjects before sending. Verify staged features with the lowest-call test sequence and check remaining allowance. [Isolated demo launch](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)
- **Disabled** means a supported feature is off in this environment. **Unavailable** means the app cannot confirm service setup or reach the status endpoint. **Paused** means the workspace effective budget is zero. **Simulated** is local practice. **Available** means configured, with permissions, consent and financial checks still applied when a request is submitted.

## Hosted acceptance and release

| Gate | Pass evidence |
| --- | --- |
| Source and local | Review the published SHA and diff. Record build, typecheck, lint, automated tests, bundle scan, native migration, app entry points and browser results for that SHA. |
| Staging accounts and privacy | Two signed-in browser sessions on separate devices. Verify invite, password creation/recovery, no direct public signup, denied roles, immediate access revocation, restoration, and separate conversations, recall, documents, personal media, reviews and preferences. Verify authorized shared records and refresh across devices. |
| Staging business workflows | Use fictional knowledge and photos. Verify exact-version review and manual publication recording, protected media, notifications with both browsers closed, a simulated or authorized provider check, no unexpected email, and stable transport under representative uploads. |
| Staging physical devices and recovery | Native Safari and physical iOS/Android sign-in, camera/file inputs, install and launch, sign-out and recovery. Verify monitoring and a separate encrypted DB/private-object restoration with counts, file hashes, authorization, live DNS/TLS and a rehearsed rollback. |
| Production | Owner confirms accepted main SHA and release tag, verified clean data and role roster, management/backup access, worker, budget and monitored health. Approve intentionally selected data and any live provider dispatch. Record cutover and rollback evidence and hand off the client-owned vault and administrator guides. |

### Release checkpoint after the authorized merge

From the team repository, make a separate verification checkout once PR #9 has merged through review.

```bash
git fetch origin main &&
git worktree add --detach ../pocket-v1-verification FETCH_HEAD &&
cd ../pocket-v1-verification &&
git log -1 --oneline &&
npm ci &&
npm run build &&
npm run typecheck &&
npm run lint &&
npm test &&
npm run check:bundle
```

Confirm the displayed SHA matches the reviewed merge. If hosted staging was authorized, record its verified SHA separately. After approval to publish the release checkpoint, create the annotated tag on the verified merge commit.

```bash
git tag -a v1.0.0 -m "The Pocket Marketing Studio V1" HEAD &&
git push origin refs/tags/v1.0.0
```

Have the operator record the SHA, service deploys, backup and rollback evidence. Practice invitations, Brand Studio review, private media, calendar reminders and manual posting during the handoff with management and Deagan. Give staff the [employee guide](EMPLOYEE_GUIDE.md) and give the approved administrator the [administrator guide](ADMINISTRATOR_GUIDE.md).

### Post-handoff V2 backlog

Management expressed interest in Instagram connection and direct publication on December 2. Treat connection, synchronization, direct/scheduled publication and analytics as a separate V2 project in a new development branch and staging environment. Continue the established manual Feed Planner and exact-version publication record in V1.
