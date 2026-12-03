# Developer handoff

V1 application development is frozen. The owner accepted `e7aaf90` on her Mac for the Capstone Festival and pre-production handoff, and the verified merge is identified by `v1.0.0`. Keep her presentation checkout and isolated evaluation workspace in place. For later, independently authorized work, use a separate checkout at the release tag. If management chooses hosting, follow the existing protected staging and client-production runbook with separate Supabase projects and client-owned credentials. [V1.0.0 release](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/releases/tag/v1.0.0) · [Mac rehearsal](DEMO_SCRIPT.md) · [Hosted setup and recovery](DEPLOYMENT.md)

The Brand Intelligence candidate adds private Advisor recall and a populated 042-to-043 upgrade path. Verify personal recall and existing proposal status in the same preserved evaluation workspace. [Architecture, Mac update, and owner acceptance](BRAND_REMEDIATION.md#cross-conversation-advisor-acceptance)

Welcome. This page is for a teammate who will write code on The Pocket AI Marketing Assistant. Read it once before your first change. It takes about 15 minutes.

For historical recovery, `integration-baseline-2026-11-30` identifies the verified PR #8 merge, which retains the accepted `eabaf6c` application tree, migrations 001–040 and both authentication modes. The V1 handoff retains migrations 001–043. Hosting, real sign-in and client acceptance have their own gates. Instagram integration and direct publishing are deferred to V2. [Integration record](RELEASE_CANDIDATE.md) · [Deployment prerequisites](DEPLOYMENT.md)

## 1. What the app is

A browser app for one restaurant, The Pocket in Carmel-by-the-Sea. It is a CSUMB capstone project for a real client.

- Management controls the brand. They approve the facts, rules and strategy the AI may use.
- Staff ask the AI assistant questions and have it draft posts.
- Nothing is published without a recorded human approval of the **exact** version, and a person always does the final post by hand. The app never posts to social media itself.

The full specification is `The_Pocket_AI_Marketing_Assistant_PRD_v0_4.md` and `The_Pocket_AI_Architecture_Addendum_v0_4.md` (the v0.3 files are history). The current state is in `docs/STATUS.md`.

**Dates:** finished product about Dec 10, Capstone Festival Dec 17.

## 2. Where things stand

The integration candidate keeps Studio's application behavior and schema at `63b030e` and adds the protected Render proposal, explicit proxy configuration and a native Windows PostgreSQL launcher path. The branch is ready for manual acceptance. Hosted staging remains a separate approval. [Release inventory, verification and acceptance](RELEASE_CANDIDATE.md)

The current handoff includes the 100-call cumulative isolated evaluation limit, task-specific response bounds, private draft-photo pinning and migration 040. The API owns production onboarding progress by membership. A browser with an older local completion record imports it when that member next enters. Practice onboarding uses the launcher’s compiled mock-auth mode and resets its session marker on deliberate sign-in. The response reveal is browser presentation of fully available content and is separate from provider dispatch, validation, persistence and settlement. [Current acceptance record](ACCEPTANCE_REMEDIATION.md#targeted-reliability-and-demonstration)

Implemented on the feature branch:

- Sign-in, staff roles and invitations
- Knowledge library with approval (brand rules, facts, strategy, reference)
- AI assistant (Claude) that answers with sources, and post drafting
- Approval of exact post versions, self-approval rules, assisted posting with a record
- Brand interview (typed answers or an uploaded transcript) that produces proposed brand rules
- Marketing calendar, in-app reminders, photos on posts, home screen
- Performance measurement, verified manual KPIs, and authorized exports
- The approved P.I.P.A. orb in Welcome, AI Advisor, and the guided tour

The feature freeze limits remaining work to confirmed defects, separately authorized live AI evaluation, security, reliability, deployment and client handoff. Obtain explicit owner approval for any new feature or redesign. Coordinate assignments with Blake before starting work. [Current status](STATUS.md) · [Release and handoff gates](#release-and-handoff-gates)

## 3. Rules that must never break

These are the core of the project. A change that weakens any of them is a bug, even if it looks convenient.

1. **Deny by default.** Every API route is added through `PolicyRouter` (`apps/api/src/policy.ts`) and needs a capability or `'member'`. Roles come from the `memberships` table, never from the sign-in token.
2. **The server enforces everything.** The web app hides buttons only for convenience.
3. **Integrity lives in the database.** Rules are checked twice: in the API for friendly errors, and by Postgres triggers as the real guarantee. History tables are append-only.
4. **Never edit a migration that has been applied.** Migrations 001 to 010 are live. Add a new numbered file in `db/migrations/` instead.
5. **Every new migration must:**
   - enable row-level security (RLS) on its tables
   - revoke table, function **and** sequence access from `anon` and `authenticated`, plus `REVOKE EXECUTE ON ALL FUNCTIONS ... FROM PUBLIC`
   - set `search_path = public, pg_temp` on new functions

   `migrations.test.ts` fails if you forget.
6. **The AI never acts.** It has no tools. It cannot approve, publish, invite or change permissions. Text from users that goes into prompts is treated as data.
7. **Secrets stay on the server.** Never commit `.env.local`, never print keys, never add a server secret to the web bundle. `npm run check:bundle` checks the bundle.
8. **Paid services and live AI dispatch require the appropriate client management and environment authorization.** Coordinate any separate shared development work with Blake. Automated tests never call the real AI.

## 4. Setting up your laptop

You need Node 24 or newer and Git.

```bash
git clone https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant.git
cd Capstone-AI-Marketing-Assistant
npm install
npm run build
npm test
```

**The tests need no setup.** They use an in-process Postgres (PGlite) and a mock AI, so you can work on most features with tests alone.

**Running the app in a browser needs a database and Supabase sign-in.** Copy `.env.example` to `.env.local` and fill it in. Choose one option with Blake:

- **Option A, your own free Supabase project (recommended for experiments).** Create a free project, put its values in `.env.local`, then run `npm run db:migrate` and `npm run bootstrap-admin -- --email you@example.com --name "Your Name"` to make yourself admin (it emails you an invitation). Your data is separate, so nothing you try can break the shared database.
- **Option B, the team's dev project.** Blake adds you to the Supabase project, and you copy the keys from the dashboard yourself. Never send keys by chat, email or GitHub. The dev project is outside the V1 staged and client rollout. New hosted work uses separate projects.

Leave `ANTHROPIC_API_KEY` empty. The app then uses a labelled mock AI at no cost.

Then run, each in its own terminal:

```bash
npm run dev:api    # API on http://localhost:3000 (restart it after changing .env.local)
npm run dev:web    # web app on http://localhost:5173
```

## 5. Map of the code

```
apps/api         Express 5 REST API: all business rules
apps/web         React 19 + Vite + Tailwind v4 + React Router 7
apps/worker      background jobs (reminder scans; deliberately no publishing)
packages/shared  roles and capabilities, zod schemas, types shared by API and web
packages/db      database interface, migration runner, job queue, reminder scan
db/migrations    numbered SQL migrations
docs/            status, test log, API list, decisions, demo script
```

Useful starting points:

- `packages/shared/src/roles.ts`: the single list of roles and what each may do
- `apps/api/src/routes.ts`: where routes are registered
- `apps/api/src/ai/`: Claude provider, prompts, context building, budget guard
- `apps/api/src/testing/harness.ts`: builds the real app for tests, with real signed tokens
- `apps/web/src/auth.tsx`: sign-in and `apiFetch`

`CLAUDE.md` at the top of the repo has more detail. If you use Claude Code, it reads that file automatically.

## 6. How to add a feature

1. **Branch:** `git checkout main && git pull && git checkout -b your-feature-name`.
2. **New permission?** Add the capability in `packages/shared/src/roles.ts`, a label in `apps/web/src/pages/Home.tsx` (`CAPABILITY_LABELS`) and a row in `docs/API.md`.
3. **New table?** Add a new migration file (see rule 5) and a test.
4. **New route:** register it through `PolicyRouter`. Validate params and body with zod **before** any side effect. `rbac.test.ts` calls every route as every role with an empty body and bad IDs, and expects no crashes and no leaks.
5. **Business event?** Record it with `recordAudit`, passing the transaction handle so it is saved with the change.
6. **Tests:** cover the happy path, the permission refusals, and other restaurants not seeing the data (`addUser(role)`, `addRestaurant()` in the harness).
7. **Before you push**, all must pass:

   ```bash
   npm run build
   npm run typecheck
   npm run lint
   npm test
   npm run check:bundle
   ```

8. **Push your branch and open a pull request.** Blake reviews and merges. Never push to `main` directly.
9. Update `docs/STATUS.md`, and `docs/API.md` for new routes.

After changing `packages/shared` or `packages/db`, rebuild them (`npm run build -w @the-pocket/shared` or `-w @the-pocket/db`). The apps use their built copies, so a stale build shows up as "missing export" errors.

Run one test file from inside its package:

```bash
cd apps/api && npx vitest run src/content.test.ts -t "self-approval"
```

## 7. Windows notes

- More than 2 test workers, or packages tested in parallel, can crash PGlite with exit code `0xC0000409`. The settings already limit this. If it still happens, run the tests again before assuming a bug.
- Shell one-liners can mangle text that contains `$`, backticks or backslashes. Edit such files in your editor.

## 8. Private files that are not on GitHub

Some files stay only on Blake's laptop and in the app's database, because they contain the client's interview and business details:

- `.env.local` (keys and passwords)
- `docs/research/` (Carmel and Monterey context, the marketing playbook, public web research)
- `docs/strategy/CLIENT_FACTS_FROM_TEAM_ANALYSES.md`

If you need them for your work, ask Blake. Don't commit client details to the repo.

## 9. Who decides what

- **Blake:** project lead. Reviews and merges pull requests, approves spending and anything touching keys, live servers or the client's data.
- **Management (Mike, Elliot):** approve brand rules, facts and strategy inside the app.
- **Marketing team:** owns the strategy documents in `docs/strategy/`.

When you are unsure whether a change is allowed, ask before you build it.

## Phase 3 practice and integration handoff

- The existing launcher uses a loopback-only PostgreSQL cluster, applies pending migrations, and uses cached API builds. Keep local practice data by reusing the checkout and its ignored preview directory. [Practice preview](STUDIO_PREVIEW.md)
- Confirm migration numbering with the team before integration. Phase 3 added 015 after the feature branch's migrations 012–014. The restaurant insert trigger and backfill run under the app database owner. Use a production-like staging role and test invitation, restaurant initialization, album archive, revocation through each media endpoint, and backup and restore in M6.
- Personal preferences remain account scoped. Disabling personalization excludes saved preferences from prompts and clearing deletes the active record. Conversations, reviews and feedback have their own storage and existing retention behavior. Define deletion, audit retention, photo retention, and access after staff departure before live rollout.
- Test provider timeouts, interrupted clients and concurrent spend. The UI can cancel waiting for a reply. The server may still finish, charge usage, and save it in history. The current estimated monthly guard does not reserve spend across concurrent requests. Failed requests may have unknown provider costs. Review distributed rate limiting, Pacific-time reporting boundaries, bounded lists, image size limits and queue/retry behavior before deployment.
- For M5, reuse the approval, content-version and audit data model for counts, revisions, rejections and turnaround. Confirm analytics ownership and the manual KPI schema before adding storage or endpoints. Use verified outcomes only and carry their provenance and missing-value status into any future Advisor context.

### Phase 4C.1 read-only Instagram integration

Migration 022 and the authenticated Instagram API separate credentials and snapshots from manual feed layouts and the original practice connector. The mock launcher runs the same state, callback, credentials and sync services with a fictional provider. Production enablement, access tier, deletion handling, and eligible media use are covered in the [Instagram setup guide](INSTAGRAM_SETUP.md).

## Phase 3.5 integration checkpoint

- Coordinate migrations 016–018 against team branches before eventual integration. The working feature branch remains separate from M5 measurement and M6 hardening. New document and feed query paths are owner- and tenant-scoped. RLS and privilege-revocation checks cover the migration set.
- Document extraction supports UTF-8 plain text and CSV line excerpts. No archives, document macros, formulas or embedded links execute. Build bounded sandboxed parsers for PDF, OOXML and OCR, and a safe retention job for inactive conversation records.
- Phase 3.5 introduced the initial bounded Meta reader and fictional connector. [Phase 4C.1 setup and verification](INSTAGRAM_SETUP.md)
- Evaluation reserves a persistent call slot even if the upstream request fails. The application's estimated monthly USD threshold is advisory because in-flight or failed requests can still be billed. Set an approved provider-side project/workspace limit if offered and keep a small call cap. Check credentials, provider mode, documented output caps, and timeouts before a live run.
- M5 remains responsible for approval counts, turnaround, revisions, rejections, manual KPIs, approved reference and activity exports, and distinguishing unknown from zero. M6 includes end-to-end browser verification, retention, secure external connections, deployment, backup and restore, user guides and operational handoff.

## Phase 4A document processing

`pdfjs-dist` (Apache-2.0) extracts selectable text with PDF page provenance and loads fonts and character maps from the local package. `yauzl` (MIT) opens and limits Office ZIP containers. `fast-xml-parser` (MIT) reads selected Office parts, and `csv-parse` (MIT) handles quoted and multiline CSV. `@types/yauzl` provides development-time types. Install the updated lockfile with `npm ci`.

Parsing accepts up to 5 MiB per file and three per message. A process permits two concurrent extraction workers with a 12-second timeout and bounded JS heaps. Office containers are limited to 240 entries, 16 MiB of declared expansion and 4 MiB per member. The extractor indexes up to 40 PDF pages, eight worksheets, 300 rows and 40 columns per worksheet or CSV, 500 blocks, and 50,000 text characters. It ignores external resources, embedded code, macros and spreadsheet calculation. Archive/XML limits are not an OS sandbox. Production hardening should review process isolation, memory for native dependencies, and retention at scale.

PDF reading order follows the text layer and can differ from visual reading order in tables or multi-column documents. An entirely unreadable PDF produces an OCR/text-export message. Mixed PDFs identify unreadable pages. Office extraction reads body content and common styles rather than reproducing exact layout. XLSX blank cells and zero are distinct, formula caches may be stale, and date conversion is limited to recognized formatting. Screenshots or scanned tables inside otherwise supported files need a separate, bounded OCR pipeline.

Upload solely material approved for use with the configured provider. The live document path rejects obvious email addresses and common US phone/identity number formats. That check cannot identify all sensitive material. The app retains consent requirements, revalidates ownership and sends capped excerpts as unverified user data. Deleting an extract does not erase information already present in conversation messages or provider-side history. See [API details](API.md).

A local Poppler and Tesseract experiment recovered a line from a fictional scanned PDF with a one-page, 1,200-pixel render and separate 10-second timeouts for rasterization and OCR. Those OS binaries and models are outside the application's pinned dependencies. Shipping OCR requires packaging them for supported hosts and isolating native rasterization and OCR behind page, pixel, memory and time budgets. In this release, image-only PDFs receive the local OCR or text-export instructions.


### Brand Studio onboarding for management

- **Identity and positioning.** Confirm the restaurant identity, distinctive dining experience, hospitality standards and language staff can use. Save stable wording as short Brand Rules and confirmed facts as Facts.
- **Voice and audience.** Use Strategy to describe the local and returning guest audience, visitors and first-time diners, private events and referrals. Include channel-specific examples and the wording to avoid in email, social, web, Google Business Profile and print.
- **Menu, wine and events.** Review information about seasonal changes, wine service, dining experiences, private-event spaces and referral arrangements. Record the source, owner and review or expiry date wherever details can change. Identify anything staff should confirm before quoting.
- **Photography.** Approve the relevant authenticity, framing and color guidance. Manage visual presets and permissions through Visual Standards. Make external image use a separate exact-version consent decision.
- **Approval.** Use a management interview or enter proposals in Brand Studio. Review each exact version before approving it. Retire stale guidance and keep transient offerings out of the stable brand core. Record the reason when rejecting or retiring rules.

### Strategy context and M5 measurement boundary

`strategyActivity()` supplies two bounded first-party activity samples. A publication record is evidence that a publication was logged. An approved calendar item is planned work. Neither reveals what happened to reservations, referrals, inquiries, or revenue. `verifiedBusinessMeasurements` is explicitly null until verified measurements are available.

M5 can supply a separately authorized, versioned measurements input here. Each measurement should identify the tenant, metric definition, source, reporting window, collection date, unit, channel and available audience segment, and evidence owner. Include coverage and limitations and represent missing values as null. Report workflow activity and business outcomes as separate categories. Link identifiers only when access and provenance are validated. Comparison and attribution require explicit methods and evidence. Avoid duplicates with existing publication, approval, revision and AI usage records.

### Phase 4E operational definitions

- Content created counts distinct items by original creation date. Revisions count versions above one by version creation date. Submitted items are distinct items, while requests count every submission and resubmission. Approval, rejection and changes-requested counts each deduplicate items within that event type. An item can appear in more than one category in a window.
- Decisions count distinct requests with valid timestamps. Average decision time is elapsed hours from submission to decision divided by the number of valid decisions. A missing denominator yields an unavailable value. Pending is reconstructed from requests and their events through the end of the selected Pacific day.
- Archived items remain in dated historical totals. Production excludes explicit demonstration items and legacy DEMO titles. The dedicated practice tenant is fictional. Publication distribution uses the exact version in each formal post record, including its recorded channel and audience. Informal Feed Planner markers stay outside these totals.
- Select a small business KPI set before rollout. A first-time or repeat reservation is counted according to the chosen aggregate source's existing segmentation. Record the exact source coverage and period. Independently supplied totals, segments, targets and actuals can overlap. Keep them separate and avoid summing partial sources. Staff time is in hours and expenditures and revenue are in USD.
- Corrections append a revision and temporarily remove the old value from verified context. The prior value and its decision remain visible to eligible reviewers in history. Corrected or unauthorized values invalidate linked historical Advisor context conservatively.
- Application AI cost estimates use a Pacific calendar month. Existing estimates are tagged as legacy without rewriting their amounts. The known Opus model uses the dated published rate schedule, and unrecognized models or absent usage are explicitly unknown. Mock activity is separate and estimated at zero.
- Each live request acquires a persistent tenant-serialized reservation before dispatch. The ordinary live allowance is **$1.64** per request, based on 200,000 input tokens at the configured cache-write rate and 32,000 output tokens at the configured output rate. The isolated Claude adapter prices bounded UTF-8 text, document and schema input, image allowances and framing headroom at the cache-write rate. It reserves for the same output cap sent to Claude and pins each evaluation request to the priced model without server-side fallback. SDK retries are disabled. The isolated evaluation call count is claimed in the same transaction. Known usage settles to the calculated estimate. Evaluation holds with unknown usage remain reserved across Pacific month boundaries. Browser cancellation does not cancel provider billing.
- Migration 035 records the input and output bounds on new request-specific holds and a sanitized explanation when usage cannot be settled. Future provider error events link to their reservation. Earlier amounts and usage records are retained. A legacy reservation with a missing finish time may reflect interruption before settlement. A recorded finish time with unknown cost means no priceable usage was saved. Use logs and provider records to verify any specific cause and cost.
- Provider fallback pricing, token overhead and incomplete usage reporting leave residual uncertainty. Compare estimates with invoices and configure a separate provider-side spend cap where available before authorized live use.

### Phase 4F.1 release preparation

Use the [requirements traceability](REQUIREMENTS_TRACEABILITY.md), [client initialization and account guide](CLEAN_CLIENT_INITIALIZATION.md), [preview guide](STUDIO_PREVIEW.md), and [evaluation plan](AI_EVALUATION.md). Combined photo and document requests store ordered photo dependencies in migration 030. Existing conservative conversation-level replay protection still applies across document, knowledge, image, creative, feed and performance dependencies. Migration 031 checks current approver authority at publication insert. Provider message prose is untrusted Markdown rendered with react-markdown and remark-gfm. Raw HTML, image embedding and unsafe URL protocols are disabled.

## Phase 4F.3 planning

Migration 032 introduces server-only planning entries, preferences and email receipts. Migration 033 carries forward the same-origin notification link restriction for planning deep links. Calendar requests use bounded, Pacific-local date ranges. Today issues an independent one-day request and refreshes while the screen is open. Use revision checks and existing audit logging for planning mutations. Keep deleted rows hidden and audit history intact. Review scheduling data retention with management during M6.

The worker creates durable, idempotent email jobs for due candidates, then rechecks access, assignment, category and email preferences and a confirmed Auth address before sending. It retries with the same provider key and records a receipt on provider acceptance. Jobs and receipts do not contain email bodies or recipient addresses. Email is capped at 20 provider confirmations per account and restaurant over a rolling 24 hours. Windows for late delivery are 24 hours for email and 48 hours for planning in-app. For a planning notification, all-day reminders resolve to 9 a.m. Pacific and all-day events start at midnight. Fall DST ambiguity resolves to the later instant. A recurring reminder landing in the spring gap alerts at 3 a.m. for that occurrence.

## Creative Studio enhancements

The baseline requirements and reused workflows are recorded in the [Creative Studio audit](CREATIVE_STUDIO_AUDIT.md).

- Visual Studio runs canvas processing in a per-editor worker. It decodes a bounded interactive image once and serializes render jobs. Superseded previews are discarded, and navigation disposes the worker, image resources and prepared URLs. Newly prepared exports fit within 4,096 pixels on the long edge. Unsupported browsers use a 640-pixel preview and a 1,280-pixel export fallback. Preview cancellation prevents a save from beginning. Once the upload starts, use the original upload identifier for an explicit retry.
- The editor opens the stored derivative and offers explicit replay on its immediate source. Legacy recipes retain their original grade and centered geometry. Version 2 adds tone and color controls, guarded local processing, deterministic grain, positioning, a custom ratio and bounded straightening. Small previews and full-resolution files can differ through resampling and encoding. Grain is deterministic at the same raster dimensions. Tone controls can improve appearance within the captured range.
- Photo intake uses a rear-camera preference and a separate multi-file device picker. Files stage before upload and retain previews on a canceled retake. The library normalizes still photos and removes metadata. Direct content attachment re-encodes before obtaining the existing private upload link. HEIC/HEIF receives JPEG guidance. Camera availability and permission behavior come from the platform’s chooser.
- Calendar derives recurring all-day dates from Pacific civil-day inputs and independently refreshes Today. Migration 036 adds optional occasion IDs to the restaurant record, with audited management updates. Occasion selection pre-populates Advisor for an explicit Send. Calendar occasions are planning references.
- Photo reviews use the existing model service, budget and conversation history. A consented comparison sends a normalized JPEG preview of at most 1.44 megapixels, optionally alongside its authorized source. The event records the source ID and checksum, the recipe supplied by the editor and the hash of the JPEG delivered to the provider. Preview bytes stay out of the library. A separately saved derivative records its own version and checksum in that thread. Live relative edit results include a field list and the API merges those fields into the current recipe.
- Visual Standards keeps its existing approval, version and revocation rules. Broad prompts rank approved reference images using overlapping category and title terms before rationale and recency. Feed Planner reviews the ordered visible layout and identifies subject and story gaps. Suggested changes are limited to planned positions. Staff explicitly apply changes and continue through the existing publishing and approval workflow.

## Premium studio refinement

- Color roles and font faces live in `apps/web/src/index.css`. The Latin WOFF2 files are self-hosted with their SIL Open Font License notices. Existing logo, manifest, icons and bowl animation are independent of the new appearance.
- P.I.P.A. onboarding is a lazy-loaded authenticated overlay. Steps use stable `data-tour` targets and existing capability names. `pocket.pipa.onboarding.v1.<restaurant>.<user>` stores progress on the current browser. There is no cross-device sync or schema change. First-time users may reveal, start or skip the introduction. Settings offers Replay and, after an exit or refresh, Resume. The final dialog submits changed values through the existing scoped preference forms on Finish. Skip writes no preferences. A section that failed to save remains editable and eligible for an explicit retry.
- Visual Studio uses a shared crop calculation for the overlay and renderer. Crop changes stay in a local draft until Apply. Adjustment and filter work reuses the bounded photo worker. Thumbnail targets are 108 CSS pixels wide with device-pixel-ratio sampling capped at 288. A library collapse retains filters and album state. Saved-version handoffs are unavailable while adjustments are staged or unsaved. The existing post photo flow receives the exact saved asset as a preselection and still requires the employee to attach it explicitly.
- Creative review continues through the existing `/api/visual/review` route and stored evidence. Rendered review prepares the JPEG before showing the original mixing bowl for the actual provider request. Invalid output or refusal saves no review result. When a response includes verified usage, the reservation settles with that usage even if the body is unusable. Correlate the sanitized API reason with the existing request and reservation logs during live acceptance. [Evaluation](AI_EVALUATION.md)

## P.I.P.A. identity and conversational interface

- `apps/web/src/onboarding/pipa-orb/PipaGlass.tsx` renders the approved transparent orb artwork in Welcome and Advisor. `orb.css` coordinates the independent wisps, inner light, breathing and handoff. `PipaAura.tsx` renders the existing small guided-tour marker and the personalization orb. System reduced motion selects the static artwork and immediate handoff. The shared visibility observer pauses offscreen and hidden-tab playback.
- `scripts/pipa/prepare-orb.py` documents how the approved source PNG was prepared. The production app serves only the generated WebP files. Keep them and the animation unchanged unless the owner authorizes a change or a confirmed defect needs correction. In an isolated mock preview, run `node scripts/pipa/orb.browser.mjs` with Playwright available and `PIPA_PREVIEW_URL` set to that preview.
- Advisor reuses the submission context and adds a bounded transcript plus a bottom composer sized with the visual viewport. The olive contextual panel overlays the conversation. Existing sources, attachments, recovery and modes stay in the same service. Suggestions rank locally using rough draft topics, role, public calendar occasions and enabled preferences. Private history content and live providers are outside suggestion generation.
- The library and intake use native dialogs with existing photo components. Filter state remains mounted when the dialog closes. Opening a different photo or replacing the current recipe prompts before discarding unsaved adjustments. Adding photos preserves a dirty editor selection.
- Migration 037 adds a tenant and user scoped acknowledgement for privately staged documents and a compound index for paged history. Use Settings or optional onboarding personalization to change it. Photo consent and exact-version controls use their existing paths. [API](API.md)

The retired character and layered-bust experiments are recoverable at local tags `archive/pipa-character-e94295f` and `archive/pipa-layered-5a6d789`. Their complete bundles are preserved in the integration workspace’s `.pipa-orb/archive/` directory. Keep historical experiments outside the active build.

## Release and handoff gates

1. Obtain separate authorization before real-provider evaluation. Use the existing isolated evaluation workspace, retain its usage and reservation history, and retest Advisor and Studio photo review and relative editing first. Reconcile provider usage and any unsettled reservations with verified evidence. [Evaluation plan](AI_EVALUATION.md)
2. Confirm client-owned accounts, approved host and region, staffing, retention, and cost limits. Provision separate staging and client services with private media, HTTPS, asymmetric Auth keys, restricted secrets and the worker. Verify invitation and recovery, signed media access, authorization, exact-version approval, and optional email only if approved. [Deployment notes](DEPLOYMENT.md) · [Client initialization](CLEAN_CLIENT_INITIALIZATION.md)
3. Rehearse migrations, rollback and a database-plus-media restore in staging. Check safe logging, operational monitoring, provider limits and role removal. Complete Safari and physical iPhone and Android checks for Welcome, keyboard, camera and installation, and review large-photo memory on employee devices. Obtain release and client sign-off before cutover.
4. Hand off account and billing ownership, incident and backup responsibilities, and administrator and employee training. Initialize the authorized client workspace with approved material and review access. [Administrator guide](ADMINISTRATOR_GUIDE.md) · [Employee guide](EMPLOYEE_GUIDE.md)

## Acceptance remediation handoff

Use the compact photographic transport schemas in `apps/api/src/media/photo-output.ts` for provider-facing review and edits. The complete recipe is validated after conversion. Feed Planner remains the positive control. Provider logs join sanitized request and reservation IDs and report request bounds. Use the authorized read-only AI usage endpoint to inspect held reservations, then reconcile only with verified evidence. Apply migrations 038 and 039 in order in the authorized staging release rehearsal. Keep the feature freeze active and run the next live suite only under separate authorization. [Remediation and live retest plan](ACCEPTANCE_REMEDIATION.md)
