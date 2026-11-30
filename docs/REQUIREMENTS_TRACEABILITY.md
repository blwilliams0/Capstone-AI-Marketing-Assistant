# Release candidate requirements traceability

Baseline 51003ae on the Marketing Studio feature branch. Compare the v0.4 PRD, architecture addendum and Studio acceptance logs to the paths below. Historical acceptance reports describe their own builds. Release verification belongs in TEST_LOG.md.

| Milestone | Implementation and evidence | Outstanding acceptance |
| --- | --- | --- |
| M0 and FR-01 | Server membership RBAC, individual sign-in, recovery and Staff Management. See auth.test.ts, members.test.ts and rbac.test.ts. | Real invitation delivery, expired links and independent administrator sessions require staging. |
| M1 and FR-02–03 | Approved, exact-version knowledge, expiry and Brand Studio. See knowledge.test.ts and interview.test.ts. | Real restaurant facts and brand standards require management approval. |
| M2 and FR-04–06, FR-11 | Approved-source Advisor, strategy, drafting and Photo Guide. See ai.test.ts, ai-history.test.ts, documents and media tests. Advisor can review supplied discovery materials. | Sustained live intelligence, wording and latency await authorized evaluation. |
| M3 and FR-07–08 | Exact-version approval and assisted manual publication. See content.test.ts and migration 005. The baseline lacked an explicit current-approver check in eligibility and recording. | Checkpoint D addresses current authority. External publishing is intentionally manual. |
| M4 and FR-09 | Interviews, documents, calendar, expiry and reminders. See interview, calendar, document and worker tests. | Real management interviews and source verification are external. |
| Expanded Studio | Media Library, scoped albums, Visual Studio, Feed Planner, review provenance, personal preferences and approved shared learning. See media and inbox history tests. | Production external account setup is external. Legacy replay remains conservative when complete dependency proof is unavailable. |
| M5 and FR-10, FR-12 | Pacific reporting, approved measurement revisions, downloads and spend controls. Verified in the Phase 4E report. | CSV import and direct reservation-platform adapters are intentionally deferred. Actual measurements and provider invoice reconciliation are external. |
| M6 | Runtime separation, migrations, local acceptance and onboarding procedures are in this checkpoint’s scope. | Production hosting, policy approval, staging Auth and storage, recovery exercises on real infrastructure, client onboarding and handoff require authorization. |

Baseline gaps prioritized for implementation include contextual freshness instructions, combined attachments, readable safe response rendering, actionable provider errors, current approver authority, and an isolated clean-install path.

## Phase 4F.1 disposition

- **A · Verified audit.** Baseline findings are tied to implementation and test paths above.
- **B · Implemented, partially verified.** Freshness prompts receive source approval and expiry dates and staged-document upload dates when available. Combined requests use ordered normalized images with separate consent. Tests covered the request contract, cross-user denial, follow-up and document removal. Real clarification quality, ambiguous image attribution and conflicting-source reasoning await authorized evaluation. Mixed brand reviews validate structured locations. General prose can still contain model-authored attachment references. Complete selective transitive history remains deferred in favor of existing conservative controls.
- **C · Implemented, partially verified.** Safe Markdown, compact source details, provider error categories, and route splitting were implemented. Browser smoke checks covered restored formatting, active safe links, inactive raw HTML and unsafe links, an Advisor reply and navigation. Mobile-width, keyboard and reduced-motion acceptance remain open. The mixing bowl artwork and animation were preserved.
- **D · Locally verified, staging outstanding.** API and database gates check current approval authority. Role changes and restoration are authorized and audited. Real invitation recovery and credential setup still require staging. Private extract lifecycle continues to enforce bounded processing and owner removal. Broader retention and deletion remain policy-gated.
- **E · Locally verified, external setup outstanding.** An isolated clean schema started with no sample or prior client data. Initialization was idempotent and rejected a practice tenant. Management-owned material and actual client accounts require selective authorized onboarding.
- **F · Mixed verification.** See the current automated and browser record in TEST_LOG.md. An exhaustive browser walkthrough and comprehensive live AI evaluation remain separate acceptance work.

## Phase 4F.3

| Brief | Implementation and acceptance |
|---|---|
| A. Private-first photos | Bounded multi-selection, role-scoped owned albums, photo visibility/filtering and revocation. Existing exact-version AI consent remains separate. |
| B. Calendar | Pacific calendar and independent Today, custom and all-day/multi-day events, date-based creation, existing content/fact paths and automatic reminders. |
| C. Reminders | Standalone and linked reminders, active assignments, optimistic edits, completion, snooze, cancellation, deletion and bounded recurrence. |
| D. Notifications | Reusable provider, background jobs, employee preferences, verified address and membership checks, safe email and receipts. Real provider and SMS remain deferred. |
| E. Branding and installation | Management-supplied PNG, separate serif P icons, standalone manifest, network-only service worker, help instructions. Native device acceptance remains open. |
| F. Integration | Check build, types, lint, tests, bundle and migration permissions. Confirm local workflows and M6 decisions in the test log and deployment guide. |
