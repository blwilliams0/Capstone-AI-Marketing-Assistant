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
