# API Reference

Base URL in development: `http://localhost:3000`. All routes under `/api` require `Authorization: Bearer <token>` (a Supabase access token). Every route also declares a required permission; a caller without it gets `403`.

## Routes

| Method and path | Who may call it | Purpose |
|---|---|---|
| `GET /health` | Anyone (no sign-in) | Liveness check. Reveals nothing about configuration. |
| `GET /api/me` | Any member | Your name, role and permissions, as read from the database. |
| `POST /api/onboarding` | Any member | Send `{ action: "enter", previous? }` to claim first entry or read saved progress. Send `{ action: "save", progress }` to store `{ state: "paused", step }` or `{ state: "done" }`. Progress belongs to the authenticated restaurant membership. Replay preserves completion. |
| `GET /api/admin/members` | `users.manage` (admin) | List staff and their status. |
| `POST /api/admin/invitations` | `users.invite` (admin) | Invite a person. Body: `{ email, name, role }`. Returns `201`. |
| `POST /api/admin/members/:id/revoke` | `users.manage` (admin) | Remove someone's access. Body: `{ reason }`. Takes effect on their next request. The last active administrator cannot be removed (`409`). |
| `GET /api/audit-events?limit=50` | `audit.view` (admin) | Recent activity history (limit 1 to 200). |
| `GET /api/knowledge` | `knowledge.view` | The library. People who can propose also see pending proposals and retired items; viewers see only approved, current items. |
| `GET /api/knowledge/brand-core` | `knowledge.view` | What the assistant always receives: approved, current, unexpired brand rules and facts marked for the core, with word count and limit. |
| `GET /api/knowledge/search?q=...&limit=8` | `knowledge.view` | Full-text search over sections of approved, current content only. |
| `GET /api/knowledge/:itemId` | `knowledge.view` | Version history. Viewers see approved and superseded versions and receive 404 for proposal-only items. |
| `POST /api/knowledge` | `knowledge.propose` | New item `{ kind, title, body, sourceNote?, expiresAt? }`. Always saved as a proposal. |
| `POST /api/knowledge/:itemId/versions` | `knowledge.propose` | Propose a change `{ body, sourceNote?, expiresAt? }`. The approved version stays in use until the change is approved. |
| `POST /api/knowledge/versions/:versionId/approve` | `brand.approve` (admin) | Approve exactly that version `{ note?, confirmSelfApproval? }`. Supersedes the previous approved version. Your own proposal needs `confirmSelfApproval: true` (409 otherwise) and is audited as self-approved. 409 if expired or the brand core would exceed its limit. |
| `POST /api/knowledge/versions/:versionId/reject` | `brand.approve` (admin) | Reject `{ note }` (reason required). |
| `POST /api/knowledge/:itemId/retire` | `brand.approve` (admin) | Stop using an item `{ reason }`. Cannot be undone. |
| `POST /api/knowledge/:itemId/brand-core` | `brand.approve` (admin) | `{ inBrandCore }`. Only brand rules and facts. |

Brand package imports are performed with the authorized operator CLI. There is no public import endpoint. [Private import and repeat-run procedure](BRAND_INTELLIGENCE.md#storage-and-repeatable-import)

| `GET /api/assistant/status` | any member | `{ available, provider }`: `anthropic`, `mock` (practice mode, development only) or `disabled`. |
| `POST /api/assistant/ask` | `assistant.use` | `{ question, conversationId?, dismissedProposalIds? }` returns the answer, cited evidence, consulted approved versions optional private knowledge drafts, and optional owner-only `personalReferences` conversation IDs. Dismissal IDs apply only to drafts in the owned conversation. It writes no Brand Studio record. |
| `POST /api/assistant/knowledge-proposals` | `knowledge.propose` | Confirm sharing with `confirmShare: true`, a unique `submissionId`, `kind`, `title`, `body`, optional `sourceNote` and `expiresAt`. An optional `conversationId` must belong to the requester, and any named evidence must belong to that conversation. Optional `target` pins `itemId` and the current `approvedVersionId` (null for a pending-only item). Optional `evidence` contains an owned `documentId`, exact location and excerpt. The route returns the pending item and version, requires no AI call, and repeats safely by submission ID. |
| `GET /api/assistant/conversations` | `assistant.use` | Your own recent conversations with deleted conversations omitted. |
| `POST /api/assistant/conversations/:conversationId/delete` | `assistant.use` | Marks the caller’s conversation deleted, removes it from history and future recall, and audits the change. Saved organizational proposals retain their own workflow and version history. Missing or other-owned chats return 404. |
| `GET /api/assistant/conversation-recall` | `assistant.use` | Returns `{ enabled }` for the current account and workspace. Defaults to false. |
| `POST /api/assistant/conversation-recall` | `assistant.use` | Sets `{ enabled: boolean }` for the signed-in account only and audits preference changes. Disabling leaves active conversation context and authorized saved proposals available. |
| `GET /api/assistant/conversations/:conversationId` | `assistant.use` | Your own conversation and eligible consulted sources. Persisted private conversational drafts are included only for the authorized owner. Suggestions lifted from document excerpts require the original reply and are not persisted in the draft column. Other owners receive 404. |
| `POST /api/drafts/generate` | `content.draft` | `{ audience: locals|tourists|both, channel, goal, topic }` → 2–3 options with the sources each relies on, what to confirm, risks, timing, measures, photo tips, warnings. Nothing is saved or posted. |
| `GET /api/ai/usage` | `analytics.view_sensitive` (admin) | Estimated AI spend this month, budget, request count and readiness for writing, photos, feed and external reference transmission. |

**Posts, approval and assisted posting (M3).** A post has immutable versions; the database computes each version's canonical snapshot and SHA-256 fingerprint. An approval covers exactly one version. Saving an edit creates a new version and the database supersedes any waiting or approved request.

| Method and path | Who may call it | Purpose |
|---|---|---|
| `GET /api/posts?archived=true` | `content.view` | All posts with status (`draft`, `in_review`, `changes_requested`, `rejected`, `approved`, `posted`, `archived`) and blockers. Archived hidden unless asked. |
| `GET /api/posts/:itemId` | `content.view` | Versions (with sources and whether each is still current), approval requests, post record, history. |
| `POST /api/posts` | `content.draft` | `{ channel, audience, caption, title?, angle?, photoPlan?, scheduledFor?, sourceVersionIds[], origin: human|ai_draft, photoAssetId?, creationId? }`. Sources must be approved, current knowledge (400 `invalid_sources`). An eligible private library asset is pinned to the first version. A matching creation ID retry returns the original version. |
| `POST /api/posts/:itemId/versions` | `content.draft` | Save an edit `{ caption, angle?, photoPlan?, channel?, audience?, scheduledFor? }`. Outdated sources are replaced by the current approved version of the same rule or fact. 409 once posted or archived. |
| `POST /api/posts/:itemId/submit` | `approval.request` | Submit the latest version `{ note? }`. 409 `already_open` if waiting or approved. |
| `POST /api/posts/:itemId/archive` | `content.draft` | Archive an eligible draft and keep its history. A pending request requires the authenticated requester or administrator and explicit `{ withdrawPending: true }` in the same transaction. Approved and posted versions block archival. |
| `POST /api/approvals/:approvalId/approve` | `post.approve` | `{ note?, confirmSelfApproval? }`. If you submitted or wrote the version: 403 `self_not_allowed` unless you are an administrator; administrators need `confirmSelfApproval: true` (409 otherwise) and it is recorded as self-approval. 409 `stale_sources` if a cited rule or fact changed. |
| `POST /api/approvals/:approvalId/request-changes` · `/reject` | `post.approve` | `{ note }` (required). |
| `POST /api/approvals/:approvalId/withdraw` | `approval.request` | The submitter or an administrator. |
| `GET /api/posts/ready` | `post.record` | Approved posts not yet posted: exact text, fingerprint, blockers. |
| `POST /api/approvals/:approvalId/posted` | `post.record` | `{ digest, postUrl?, note? }` after posting by hand. `digest` must equal the approved fingerprint (409 `digest_mismatch`); 409 `stale_sources`, `not_approved`, `already_posted`. Posted posts are locked. |
| `GET /api/activity?limit=100` | `content.view` | Append-only approval and posting history. |

Drafting (`POST /api/drafts/generate`) now also sends a one-line summary of each post approved or posted in the last 6 months and of ideas drafted in the last 30 days (angle and opening line only; at most 80 + 40 lines), and returns `repeatNote` per option. Records are kept; the window only limits what the AI receives. Document keys (D1…) are removed from any text shown to staff.

AI routes return **503** when no AI is configured (`reason: disabled`) or this month's budget is reached (`reason: budget`), and **502** if the AI service fails. They have an extra limit of 30 requests per 10 minutes per person.

All `/api` routes are rate limited (300 requests per 5 minutes per IP and per signed-in user; 429 with `Retry-After`).

The old `/api/qwen/*` and `/api/social/*` routes from the first draft were removed. Publishing will never be a public HTTP endpoint; it will only happen in the worker after an approval is re-checked (Stage 4).


**Photos (M4c).** Private bucket `post-media`. The browser never gets general storage access.

| Method and path | Who may call it | Purpose |
|---|---|---|
| `POST /api/posts/:itemId/media/upload-link` | `content.draft` | `{ contentType: image/jpeg, image/png or image/webp }` → one-time upload link for a fresh, server-chosen path. |
| `POST /api/posts/:itemId/media` | `content.draft` | `{ path }` after uploading. The server downloads it, checks the real type and size (10 MB), fingerprints it (SHA-256) and saves a **new version**, so an approved post needs approval again. |
| `POST /api/posts/:itemId/media/remove` | `content.draft` | New version without a photo. |
| `GET /api/posts/:itemId/media?versionId=` | `content.view` | Short-lived link for Supabase photos. Pinned library assets and local practice photos return authorized version bytes with `Cache-Control: private, no-store`. |
| `POST /api/posts/:itemId/media/practice` | `content.draft` | Development practice workspace only. Raw JPEG, PNG or WebP, up to 10 MB and 16 megapixels. The server decodes, normalizes and fingerprints the attachment and creates a post version. |

**Brand interviews (M4a)**, all `interview.conduct` except saving a suggestion (`knowledge.propose`):
- `GET` and `POST /api/interviews`, `GET /api/interviews/:sessionId`
- `POST /api/interviews/:sessionId/` + `answers`, `follow-up`, `extract`, `proposals`, `complete` or `withdraw-ai-consent`

**Calendar and reminders (M4b):**
- `GET /api/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` (`content.view`, at most 92 days)
- `GET /api/notifications`, `POST /api/notifications/:notificationId/read`, `POST /api/notifications/read-all` (any member, own reminders only)

## Roles and permissions

| Permission | Admin | Approver | Contributor | Viewer |
|---|:-:|:-:|:-:|:-:|
| `knowledge.view`, `analytics.view`, `content.view` | yes | yes | yes | yes |
| `knowledge.propose`, `assistant.use` | yes | yes | yes | no |
| `content.draft`, `approval.request`, `post.record` | yes | yes | yes | no |
| `data.import` | yes | no | yes | no |
| `post.approve` (never your own, except administrators with confirmation) | yes | yes | no | no |
| `brand.approve`, `channel.connect`, `users.invite`, `users.manage`, `data.export`, `analytics.view_sensitive`, `audit.view` | yes | no | no | no |

The matrix is defined once in `packages/shared/src/roles.ts` and tested in `roles.test.ts`. Roles always come from the database membership, never from token contents.

## Errors

| Status | Meaning |
|---|---|
| 400 | Invalid input. Body includes `problems: [{ field, message }]`. |
| 401 | Missing, expired or invalid token. |
| 403 | Signed in but not allowed (wrong role, no membership, or access removed). |
| 404 | Not found (also returned for another restaurant's data). |
| 409 | Conflict (already a member; already removed; last administrator; already decided; approval no longer applies; fingerprint mismatch; outdated sources). Body includes `reason`. |
| 502 | The invitation email could not be sent. |
| 503 | Invitations not configured (`SUPABASE_SECRET_KEY` missing). |
| 500 | Unexpected error. Includes a `requestId` for support; no internal details. |

Every response carries an `X-Request-Id` header that matches the server log line.

## Adding a route

Routes are added only through `PolicyRouter` in `apps/api/src/policy.ts`, which requires a permission argument. `rbac.test.ts` automatically tests every registered route against every role.

### Private Visual Studio

| Method and path | Capability | Behavior |
| --- | --- | --- |
| `GET /api/visual/assets` | `content.draft` | Lists the caller's studio assets inside the active restaurant. |
| `POST /api/visual/assets` | `content.draft` | JPEG, PNG or WebP bytes with `X-Photo-Id` UUID and URL-encoded `X-Photo-Label`. Optional paired `X-Photo-Parent` UUID and `X-Photo-Edits` JSON preserve immutable derivative lineage. An identical retry returns the existing asset. |
| `GET /api/visual/assets/:id/image` | `content.draft` | Returns private full image bytes or `?size=thumb` WebP for the owner. |
| `POST /api/visual/review` | `assistant.use` and `content.draft` | Accepts one to three owned IDs and explicit privacy confirmation. Records usage and returns a simulated structured result in practice mode. Live providers are disabled here. |

## Phase 2 creative workspace

| Endpoint | Behavior |
| --- | --- |
| `GET /api/visual/collections?kind=album\|feed` | Lists tenant collections visible to the caller. Feed items are filtered by the caller’s independent media access. |
| `POST /api/visual/collections[?id=UUID]` | Creates or replaces an owned collection. Send the current revision for updates. A stale revision returns 409. Sharing an album can grant access to its owner’s photos. Sharing a feed grants access only to the layout. |
| `GET /api/visual/standards` | Lists eligible approved references and presets, with proposal management data where authorized. |
| `POST /api/visual/standards` | Proposes or revises a versioned visual reference or preset. Approval uses the existing exact-version knowledge decision endpoint. |
| `POST /api/visual/edit-advice` | Produces a bounded simulated recipe from a selected accessible asset, the current recipe, and instructions. Requires image-use confirmation and mock mode. |
| `POST /api/visual/review` and `GET /api/visual/reviews?assetId=UUID` | Runs a simulated review and stores its exact asset IDs and structured result. History is scoped to the person who ran the review. |
| `GET /api/assistant/preferences` and `POST /api/assistant/preferences` | Reads or sets the current account’s opt-in working preferences for detail, workflow, communication style, photography, format and marketing approach. Disable to stop using saved preferences, or clear to delete the stored record. |
| `POST /api/assistant/feedback` | Records private feedback against an owned conversation or photo review. It has no effect on approvals or future context. |

Migrations 012–014 add tenant-scoped collections and memberships, versioned visual metadata, and private review, preference, and feedback records. A saved derivative retains its recipe and immediate source. Visual context includes bounded approved metadata. References also require current image access.

## Phase 3 creative and learning routes

| Route | Authorization and behavior |
| --- | --- |
| `POST /api/visual/collections/:id/archive` | Management only. Requires the current album revision. Archiving hides the album and ends grants from it while preserving the photo files and memberships. Returns 409 for a stale revision. |
| `POST /api/visual/feed-review` | Requires Advisor and photo access. Practice only. Accepts two to nine distinct ordered photo IDs, existing-feed flags, and explicit photo privacy confirmation. Sends normalized grid crops to the configured mock and returns a validated simulated evaluation. No feed layout is modified. |
| `POST /api/assistant/feedback/:id/propose` | Requires knowledge proposal permission and ownership of the source feedback. Explicit confirmation shares a newly written title, guidance and optional evidence. A retry of the same source returns the original proposal. The conversation and private feedback text stay private. The resulting brand rule is subject to existing knowledge version review. |
| `GET /api/assistant/learnings` | Management only. Supplies the most recent 100 learning proposal item IDs for the Brand Studio management filter. Content and version decisions use the existing knowledge API. |

Collection responses include `restaurantDefault`. Default albums are restaurant-owned and editable by management. They can include photos independently shared to their audience, and do not grant additional image access. Team access is checked again for approved reference images.

Edit advice accepts up to three optional prior editing instructions, each at most 600 characters. It sends the subject image, current recipe, current and prior instructions, bounded approved knowledge and visual preset metadata to the configured provider. The mock path can also receive up to two eligible on-brand reference images. A separate live subject-photo API setting, `AI_LIVE_PHOTO_ADVICE`, defaults to false and requires real auth and a configured Claude provider. Live reference image transmission requires a separate authorization mechanism and is disabled. Practice auth always selects mock AI.

## Phase 3.5 practice integration

| Route | Behavior |
| --- | --- |
| `POST /api/assistant/ask` | Optionally accepts up to three small UTF-8 TXT/CSV extracts and a privacy confirmation. Files are scoped to the owned conversation. Optional brand-review and strategy modes use the same provider and approved context. Strategy may use recent posted and upcoming approved activity. An owned and currently accessible `feedEvaluationId` can be associated durably with the conversation. |
| `POST /api/visual/edit-advice` | Optionally accepts an owned conversation ID and uses up to four short recent messages. Requests still require subject access and photo privacy confirmation. |
| `POST /api/visual/standards/:id/image-permission` | Allows the image owner to record or revoke permission for an exact reference version. Live inclusion also requires an active approved on-brand version, team sharing and enabled subject and reference settings. |
| `GET /api/visual/feed-reviews` | Lists the caller's recent evaluations, restricted to snapshots whose photos the caller can still access. |
| `POST /api/visual/feed-review` | Persists exact ordered library asset IDs, optional saved layout revision, approved visual versions, provider and validated output. The server verifies the claimed layout revision and order. Simulated only. |
| `POST /api/assistant/learning-patterns` | Management only. With , analyzes up to 16 eligible explicitly shared proposals from the last 90 days. Returns suggested groupings and supporting version IDs without changing knowledge. |
| `GET /api/instagram/practice` | Reads the tenant's fictional account status and latest successful published-media metadata. Available with practice auth. |
| `POST /api/instagram/practice` | Requires connection management permission. Connects, refreshes, simulates errors or disconnects the fictional account. Failed syncs preserve the last successful batch. |

Migrations 016–018 add private document and evaluation storage, reference transmission authorization and evaluation request reservations, and the fictional account snapshot. Advisor uses selected excerpts as unverified data. At most 12 documents are retained on a conversation after a subsequent attachment write. Excerpts older than 30 days are excluded from retrieval. Expired rows in inactive threads still require a retention job.

## Phase 4A document attachments

All document operations require `assistant.use` and use the existing `advisor_documents` table. Migration 019 adds ownership, staging, structured excerpts, retention and lifecycle metadata. It backfills existing conversation documents.

| Endpoint | Behavior |
| --- | --- |
| `POST /api/assistant/documents` | Send an uncompressed `application/octet-stream` body up to 5 MiB and a percent-encoded `X-Document-Name` header. An optional `X-Document-Id` UUID lets the same owner recover a matching active staged document after an interrupted upload. Files are validated and parsed in a bounded worker. Returns metadata and the ID without extracted text. |
| `POST /api/assistant/ask` | Accepts up to three `documentIds` with `documentPrivacyConfirmed: true`. Staged IDs must belong to the current user and restaurant. The successful turn associates them with its conversation. Existing inline TXT/CSV callers remain supported. |
| `GET /api/assistant/conversations/:conversationId` | Adds up to 50 attachment metadata records with lifecycle state. The endpoint remains owner-only. |
| `GET /api/assistant/documents/:id` | Returns a short no-cache preview of an eligible attachment in an owned conversation. |
| `POST /api/assistant/documents/:id/manage` | Accepts `remove` to stop context retrieval or `delete` to scrub the stored name and extract. Records the action in the audit log. |

Raw uploads are used for extraction in memory and discarded. Staged extracts expire after 24 hours. Conversation extracts expire after 30 days. Cleanup runs in capped batches on authenticated uploads and every 15 minutes while the API is running. A conversation retains its messages and unavailable-attachment metadata. To prevent indirect reuse after removal, deletion or expiry, prior turns from that thread are omitted from subsequent Advisor and linked photo-advice model requests.

## Instagram connection

| Method and path under `/api` | Capability | Result |
| --- | --- | --- |
| GET `/instagram/connection` | `content.draft` | Current connection and recent eligible published metadata |
| POST `/instagram/authorize` | `channel.connect` | Starts authorization using a browser verifier and returns the authorization URL |
| POST `/instagram/callback` | `channel.connect` | Consumes the matching state and completes the server-side exchange |
| POST `/instagram/sync` | `channel.connect` | Attempts a leased refresh and returns the resulting connection state |
| GET `/instagram/previews/:id` | `content.draft` | Private, short-retention JPEG for a current eligible media ID |
| POST `/instagram/disconnect` | `channel.connect` | Withdraws local credentials, state, and previews |

Use JSON bodies. Authorization start takes `browser` as a 64-character random hex value. Completion takes `browser`, `state`, the exact configured `callback` and either `code` or `denied: true`. Refresh accepts an empty object. The isolated practice connector also accepts a named `scenario`. The connection view returns mode, state, username, attempt and success timestamps, an enumerated error, and authorized media metadata with `hasPreview`. Server secrets, provider responses, and CDN URLs stay on the server. [Setup and retention details](INSTAGRAM_SETUP.md)

## Standalone Feed Planner

- `GET /visual/feed-baseline` requires `content.draft`. It returns a tenant revision and ordered existing-feed slots. An unavailable slot is null.
- `POST /visual/feed-baseline` requires `brand.approve`. Send `{ action: "save", revision, items }` to replace the manual baseline or `{ action: "publish", revision, item }` to report a manual publication. Entries use a library asset ID and optional ISO date and Instagram post URL. Photos require active owner sharing through a team album. A revision conflict returns 409. A matching formal publication URL also returns 409. This route writes a planner audit event and uses separate storage from formal approvals and publication records.
- Feed collection responses can include `baselineRevision` and `feedSlots`. Null slots preserve order without revealing inaccessible asset IDs. Feed layout writes can record the current `baselineRevision`.
- `GET /visual/feed-review-status` reports whether the configured evaluation pathway is available. `POST /visual/feed-review` supports optional instructions, ordered library positions, exact formal publication version references, a baseline revision, and explicit excluded positions. The budget is nine subject photos and up to two approved reference photos. Formal media bytes must match the recorded version hash. The input schema accepts library and formal publication sources only.
- `GET /visual/feed-reviews` revalidates access and returns owner-only results including provider mode, reviewed sources and exclusions. Changed baseline or saved layout revisions mark results outdated. Advisor can associate one authorized evaluation with a conversation and reopen the named layout. The optional story assessment includes subject coverage and recommendations limited to the reviewed planned positions.

### Phase 4D brand review

`POST /api/assistant/ask` with `mode: 'brand_consistency'` returns the standard answer envelope. The assistant saves the validated assessment, categorized findings, exact approved knowledge versions, validated attachment locations, and suggested wording in private conversation history. An owned conversation's detail response includes `brandReview` on eligible assistant messages. Existing document uploads, consent and expiry rules apply.

`POST /api/visual/review` accepts optional `mode: 'brand_consistency'`. The existing image route validates ownership and live flags, checks exact-version reference consent and sends permitted image bytes. Advisor presents observations, potential concerns, verification and recommendations with the existing recipe preview. Approved text standards are resolved to version IDs by the server.

This route also accepts `detail: 'studio'` for detailed creative assessment. Optional `renderedPreview` supplies one source asset ID in `ids`, plus `{ jpeg, recipe, compareSource }`. The JPEG is bounded, decoded and normalized server-side. The review records the source version, provider-render digest and supplied recipe in its owned conversation. Separately saving an edited copy uses the existing asset upload. Edit advice can carry `changedFields` for a server-merged relative recipe. Recipes without `version` retain legacy semantics.

The default conversational review uses a concise structured provider contract (1,150 output tokens), while `detail: 'studio'` retains the complete rubric (2,350 output tokens). A received refusal, truncated response, or invalid result returns HTTP 422 with `reason` set to `provider_refused`, `provider_truncated`, or `provider_invalid_review`. These responses record verified usage when available. No review or creative history event is saved for rejected output. Transport and budget failures retain their existing distinctions and reservation rules. The client requires an explicit action and renewed applicable consent before resubmission.

The scripted onboarding sends no AI request. Choosing finish in its optional personalization submits changes to `POST /api/notification-preferences` and `POST /api/assistant/preferences` through the existing authorization rules. Tour progress stays in the authenticated account’s current browser.

`GET /api/assistant/conversations?before=UUID` pages owned conversations at 50 per page. The first page omits the cursor. A page with more records returns `next`, an owned conversation ID for the next `before` query. Ordering uses the creation timestamp and ID to distinguish ties. Conversation detail includes the original `conversation.created_at`. New Advisor conversations store server receipt time before provider execution. The visible title is derived on the client and history is preserved.

`GET /api/assistant/responsible-use` reads the current employee’s preference. `POST` accepts `{ enabled, policyVersion: 'advisor-private-documents-v1' }` and records actual opt-in or revocation in the existing audit log. Both routes require `assistant.use`. Ordinary `POST /api/assistant/ask` can include `routineDocumentPolicy` instead of `documentPrivacyConfirmed` for newly staged private documents. The server rechecks the current policy and account and applies existing ownership, expiry and restricted-content checks. The shortcut does not cover raw document payloads, linked feed evaluations, Strategy, Brand Review or photo consent. Revoked consent returns 409 before provider dispatch. For documents already attached to a chat, employees can remove them from future context using Conversation documents. Migration 037 adds the server-only consent table and paged-history index.

The owner’s `GET /api/visual/reviews?assetId=UUID` history includes accessible conversation-linked reviews and omits findings when their recorded approvals, reference consent or other conversation dependencies become unavailable.

Migration 025 records all consulted approved knowledge versions for new Advisor turns and linked visual reviews and edit recommendations. Conversation-level checks suppress replay when those versions or other required inputs become unavailable. When a thread contains saved text brand findings, those findings and potentially derived assistant replies are also withheld from history after revocation. Existing turns without dependency metadata retain the earlier conservative attachment and creative-event safeguards.

### Phase 4D strategy and saved feed reviews

`POST /api/assistant/ask` with `mode: 'strategy'` uses the standard response envelope. With content access, the provider receives at most 12 logged publications from the preceding 60 days and 12 upcoming approved, unposted items from the next 30 days. Channel and audience counts describe those samples only. No business-outcome metrics are supplied. Migration 026 records new Feed Planner evaluations' approved text knowledge dependencies and excludes evaluations from history and Advisor when a recorded dependency loses approval, expires or is retired.

## Performance Insights (M5)

Reporting windows use inclusive ISO dates with Pacific midnight boundaries. General reporting requires `analytics.view`. All routes below use the restaurant from the session.

| Method and path | Capability | Contract |
| --- | --- | --- |
| GET `/api/performance?from=&through=` | `analytics.view` | Complete activity totals and formal publication distribution. Returns the latest 500 eligible overlapping measurement identities and signals truncation. |
| POST `/api/performance/measurements` | `data.import` | Submit one aggregate actual or target. Use `value: null` for unavailable and a numeric zero for a measured zero. Shared schema fixes metric, unit, segment, date, source, ownership and coverage values. An exact duplicate returns 409. |
| GET `/api/performance/measurements/:id` | `data.import` | Management or the original submitter can read up to 100 latest immutable revisions and their decisions. |
| POST `/api/performance/measurements/:id/correct` | `data.import` | Management or the original submitter can add a revision with the current revision number and replacement evidence. A stale revision returns 409. Reverification is required before the new revision enters verified reports or Advisor. |
| POST `/api/performance/measurements/:id/decision` | `analytics.view_sensitive` | Submit `{ revision, decision: "verified" or "rejected" }` once against the latest revision. |
| GET `/api/performance/export/brand` | `data.export` | Download current approved text and eligible preset recipes with source, version and export date. Reference images and their asset identifiers are excluded. |
| GET `/api/performance/export/report?from=&through=` | `data.export` | Download a plain-text report with definitions, formal activity, verified general measurements and missing-data disclosures. |
| GET `/api/performance/export/csv?from=&through=` | `data.export` | Download formula-escaped verified general records with separate value and status columns. |
| GET `/api/ai/usage` | `analytics.view_sensitive` | Returns current Pacific-month allowance, known estimates, held reservations, eligible usage grouped by feature/provider/model/outcome, token/cache totals, pricing provenance, historical estimates and unknown-cost counts. |
| POST `/api/ai/budget` | `analytics.view_sensitive` | Set `{ budgetUsd }` to a decimal amount up to the configured server ceiling. Zero pauses AI execution. Writes an audit event. |

Financial and staff-time measures require `analytics.view_sensitive` and are excluded from general-purpose downloads. Contributors can view their own pending submissions and eligible verified measurements. Viewers receive eligible verified general measures only. Notes are restricted to the original submitter and management and are always excluded from provider context.

Strategy can accept `performanceWindow: { from, through }` in `POST /api/assistant/ask`. It receives bounded current verified aggregate evidence and full-window workflow counts. Stale or unauthorized measurement dependencies suppress historical replay. The default reporting window is the latest 30 Pacific dates. The application does not interpolate incomplete coverage or calculate attribution.

## Phase 4F.1 API changes

- `POST /api/assistant/ask` accepts up to three distinct `photoIds` with `photoPrivacyConfirmed: true` alongside the existing document fields and consent. Photo input also requires the content capability and the environment photo gate. The server rechecks access, normalizes image bytes and persists ordered photo dependencies. Conversation replay remains conservative if any dependency becomes unavailable.
- AI routes distinguish credentials, permissions, identifiable payment errors, provider rates, timeouts, connectivity, model availability, application budget and isolated call exhaustion. Response bodies omit upstream payloads. Unsupported upstream error shapes receive a generic safe error.
- `GET /api/ai/usage` includes an evaluation call counter only when an isolated evaluation limit is configured. `requestSpecificReservations` identifies the isolated Claude adapter’s per-request estimates. `liveReservationUsd` remains the fixed allowance for providers using the legacy calculation.
- `POST /api/admin/members/:id/access` accepts a valid `role` and optional `reinstate` boolean. It checks the actor and target in the same tenant, preserves the last active administrator, and audits role changes and reinstatements. Membership restoration reuses the original identity.
- Ready to Post excludes approvals from actors without current authority. Recording rechecks authority under a membership lock and migration 031 independently enforces it at insert. A fresh version and reapproval are required when the original approver is no longer authorized.

## Phase 4F.3 planning and notifications

| Endpoint | Authorization and behavior |
|---|---|
| `GET /api/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` | `content.view`. Inclusive Pacific dates up to 92 days apart. Returns scheduled posts, fact expirations, the caller’s automatic notices, visible open planning entries, undated posts, recurring occasions and the tenant’s enabled hospitality IDs. Query the single Pacific day independently for Today. |
| `POST /api/calendar` | `brand.approve`. Replaces the tenant’s enabled optional hospitality occasions using `{ hospitalityOccasions: [...] }`. IDs are validated and the change is audited. |
| `GET /api/planning?kind=event\|reminder`, `GET /api/planning/:id` | Active member. Owner, eligible assignee, team or authorized manager as applicable. Inaccessible or canceled event links and archived content links are omitted. |
| `POST /api/planning`, `POST /api/planning?id=UUID&revision=N` | Active member for personal reminders. `content.draft` for events. Admin for team/individual assignment. JSON fields follow `planningInput`. Local date and 24-hour time use Pacific. A stale revision returns 409. |
| `POST /api/planning/:id/action` | Active member with ownership, assigned reminder action rights, or authority over shared entries. Send `action` and `revision`. Completion advances recurrence transactionally. Cancellation and deletion retire the open occurrence. |
| `GET /api/planning/people` | `users.manage`. Returns only active staff names and IDs for assignments. |
| `GET/POST /api/notification-preferences` | Active member, self only. Boolean fields `inApp`, `email`, `events`, `reminders`, `automatic`. GET also reports the caller’s most recent provider confirmation if present. |

The visual collection list reports whether the caller owns an album. The visual asset list reports its currently applicable sharing scope. Uploads still use individual bounded requests. Sharing still uses the revision-guarded collection API. The API sends private, no-store cache directives.

Advisor's `POST /api/assistant/ask` accepts questions up to 20,000 characters, subject to the existing request and provider context limits. A blank or omitted question is accepted with at least one eligible, consented attachment and returns a brief clarification without invoking the provider. The stored turn and attachment associations support the user's next message.

The successful ask envelope includes the saved user `messageId`. Conversation details include the user turn's newly submitted `documentIds` and metadata for its currently visible explicit `photos`, in the submitted order. The owner-only conversation endpoint returns document lifecycle metadata separately. Attachments carried forward as provider context are excluded from these turn associations. Structured photo reviews continue to use their saved `eventId`.

## Acceptance remediation additions

- `GET /api/assistant/conversations` keeps the owned cursor and timestamp and returns `description` and nullable `customDescription`. The automatic subtitle is derived on read from safe topic labels. `POST /api/assistant/conversations/:conversationId/description` accepts `{ description: string | null }`. Only the conversation owner can set a trimmed subtitle of up to 80 characters or reset it with null. Peer and cross-workspace lookups are unavailable.
- Advisor and saved transcript messages may include a separate `performanceEvidence` collection containing authorized verified measurement provenance. Corrected or inaccessible revisions are withheld. Existing Brand Studio citations retain their own shape.
- Provider requests may return `provider_schema`, `provider_invalid_request`, or `provider_unavailable` with a safe application request ID. Existing application budget, evaluation limits and provider credit errors remain distinct.
- `GET /api/ai/usage` includes the latest 30 unsettled reservations in `unsettled`. Each item gives its safe ID, task, held estimate, token bounds, completion time and safe failure reason. This is read-only and scoped to the existing sensitive analytics capability. A held estimate does not confirm a provider charge.

### V1 capability availability

GET /api/assistant/status retains its provider and availability fields and adds writingState and photoAdviceState. GET /api/visual/feed-review-status retains available and adds state. States are available, simulated, disabled, unavailable and paused. The admin-only AI usage response includes readiness for writing, photos, feed and externalReferences. Status checks do not dispatch requests. Actual use still checks capability, privacy consent and allowance. Hosted configuration fails at startup above a $100 monthly ceiling.
