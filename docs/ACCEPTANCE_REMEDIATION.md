# Acceptance remediation

## Final owner acceptance

The owner reported these live retests against the integrated `eabaf6c5951842064d132db256b1671c880c00f9` checkpoint and confirmed the team's acceptance of source integration. These observations are separate from the automated and mock checks. The original provider request IDs, token counts and exact timestamps were outside this record.

| Case | Owner-observed result |
| --- | --- |
| 04C · Ordinary Advisor photo review | **Pass.** The response completed with a publication verdict, specific composition and lighting observations, intentional mood versus lost detail, actionable edits, Instagram and behind-the-scenes placement, and relevant ownership and staff permission checks. Guidance remained provisional where approved standards were unavailable. |
| 04C · Follow-up and photo switching | **Pass.** Advisor discussed the earlier chef photo without another upload, distinguished the later sauce-pour photo, identified its watermark, and gave direct publishing advice without truncation. |
| 08 · Mixed photo and document | **Pass.** The response assessed both inputs, recommended an edit and addressed rights and branding. It completed both captions and the verification section, used the fictional seasonal menu as working evidence, withheld the unconfirmed duck, and avoided unsupported identification of photographed dishes. |
| 12B · Verified performance | **Pass with a minor finding.** The response gave all three priorities with evidence, next steps and measurement suggestions. It explained 80 first-time and 120 repeat reservations as 40% and 60% of 200 recorded segments, distinguished measured zero inquiries from unknown bookings, and avoided fabricated revenue or attribution. First-time reservations alone do not identify tourists. |
| 10A · Continuity and attribution | **Pass.** Advisor retained “A Seat at Our Table,” no emojis and no hashtags. It initially asked the two requested questions, then provided three captions when asked to proceed, kept both speaker roles straight, and completed without unsupported restaurant facts or truncation. |
| 10C · Personalization | **Qualitative pass.** Both replies followed the same explicit brief in separate chats. The brief, storytelling-enabled reply was consistent with a relationship-oriented approach. One paired example is limited evidence. The owner restored their original preferences. |

The owner confirmed that their isolated evaluation workspace had no approved Brand Studio knowledge. Advisor's disclosures about unavailable approved guidance were consistent with that workspace. Live retrieval in a populated workspace remains a separate acceptance case. Earlier successful tests and limitations are retained below, including the need for a full manual inspection of the Studio rubric and exact unrelated photo controls.

### Historical evaluation ledger snapshot

The owner recorded a **$10.00** budget, **$1.8254** in known estimated spend, **$4.9276** in held reservations, and **$3.247** in remaining allowance. **74 of 100** calls were reserved, leaving **26**, with **15** unsettled reservations. These are historical in-app estimates and holds. Use the current ledger and provider invoice for current balances and charges. Existing holds, subsequent records, and the owner's local data carry forward.

### Later refinements and acceptance

- Keep reservation history separate from audience classification. First-time reservations alone do not identify tourists, and repeat reservations alone do not identify locals.
- Reduce repetitive evidence disclaimers, omit an empty **Source status** heading, and prefer asking for an authorized original photograph when a watermark matters.
- Verify approved knowledge retrieval in a populated, authorized workspace and continue qualitative personalization evaluation.
- Complete native Windows, Safari, physical iPhone and Android, camera and installed PWA checks. Hosted acceptance also covers invitations and recovery, ingress, multi-user synchronization, actual notification delivery, private storage, backup and restoration, and approved client configuration. [Integrated release record](RELEASE_CANDIDATE.md) · [Deployment and restore requirements](DEPLOYMENT.md)

## Final release stabilization

This historical pass started at release candidate `c272329`. The reported Mac checkout `7325100` is an ancestor. The owner-observed results from its subsequent retest appear above.

- **04C photo review.** The available live diagnostic proves a successful HTTP response with `end_turn` followed by local output rejection. The old `output` field was the request's limit, so the identical 2,400 and Studio's 2,350 do not establish actual output usage. The SDK's transmitted schema matched the reported 26 properties, 9 optional fields, depth 4 and 3,562 bytes. It described the two-item and 200-character limits in prose. Three observations, for example, matched the provider grammar but failed the local contract. The original response body and actual output count were unavailable, so the offending field and any influence from the token ceiling remain unverified. Advisor now uses explicit slots for a verdict, visible evidence, an actionable recommendation, relevant fit, placement and checks. The SDK schema is 2,303 bytes with 21 properties and 8 optional fields. It still validates the converted result, source IDs, presets and image indexes. Diagnostics distinguish the configured limit, provider-reported output tokens and the rejection stage without storing response text. The Studio rubric, its schema and its 2,350-token allowance are preserved.
- **Photo follow-ups.** A review saved through the structured route wrote a creative event instead of a normal message. The old photo lookup only read message photo dependencies. Advisor now finds the latest eligible ordered photo set from both routes and rechecks access. It can discuss the saved findings of a temporary render without substituting the source image for that render. Existing thread privacy, document and evidence revocation checks still apply.
- **Navigation.** Chromium reproduced the issue with a mock 422 on the first photo request. The failed turn and a new chat shared the same empty selection. New conversation and a sidebar click from inside Advisor now select a fresh draft. The existing menu can reopen a failed unsaved start during the signed-in session. Saved conversations remain in history and restore by URL. Late requests can finish and be saved to their own thread without taking over the new draft.
- **08 and 12B completion.** Mixed photo/document answers, selected-window performance and numbered multi-part answers get up to 3,600 output tokens in the isolated evaluator. Ordinary answers retain 1,800 and ordinary Strategy retains 2,400. Production text limits and structured photo limits are unchanged. Guidance asks the model to finish requested deliverables early and use the remaining room for detail. A genuine response limit stays visible in history and is recorded as an incomplete result with actual usage. At the existing output rate, 3,600 adds at most $0.024 to the output side of a pre-dispatch reservation compared with 2,400, or $0.036 compared with 1,800. The 100-call cap, $10 ceiling, lower stored budgets and unsettled holds still apply. Continuation requires an explicit message.
- **Approved knowledge.** Mixed requests already loaded Brand Core and searched approved sections, but could miss eligible non-core rules when a long or indirect question did not match them. Ordinary structured photo review and Studio previously only loaded Brand Core by default. A fixture with one approved non-core visual rule and an unapproved lookalike reproduced the retrieval gap. Visual and copy requests now supplement question search with a bounded topic-specific approved-rule lookup. The original workspace contents were unavailable. Its no-citation notice alone does not establish what was sent or whether the statement about guidance was correct. Private working evidence stays separate from approved sources. A consultation lists supplied documents, while citations identify material actually referenced.

### Manual acceptance after stabilization

Practice checks use the mock launcher. Use the existing isolated evaluation only for separately authorized live requests. First verify **Performance Insights → AI operating costs**, then capture the application request ID, safe provider request ID, stop reason, output limit, actual output tokens, and before/after call count. Retrying or continuing uses another call. Keep original images private and use only fictional or rights-cleared material.

| Case | Setup and exact prompt or action | Expected result |
| --- | --- | --- |
| Practice navigation | In Advisor, run `scripts/acceptance/advisor-stabilization.browser.mjs` against the disposable mock preview. It injects one 422, then exercises **New conversation**, **AI Advisor**, **Unfinished conversation → Edit message**, a delayed reply, and a delayed history load. | A fresh composer appears, attached files and stale errors stay with their original attempt, saved threads reopen and survive refresh, and navigation dispatches no new request. |
| Practice integrated walkthrough | In local mock mode, open sign-in, At a Glance, Advisor and Calendar. Send “Hi”, stage one fictional photo and `seasonal-menu.txt`, open Creative Photo Review and the editor, and complete a fictional exact-version approval across two roles. | One reply per explicit send, original orb and mixing bowl, separate consent, saved history, review and edit handoff, and correct permissions. |
| 04C | In ordinary Advisor Conversation, attach the same rights-cleared photo as the prior test and confirm photo permission. Send “Would you publish this photo on The Pocket’s Instagram grid? Give me your honest verdict, the visible reason, what you would change first, where else it could work, and what I should verify before using it.” | One concise saved assessment with genuine observations, a practical edit or reshoot, channel fit, relevant approved guidance if available, and material uncertainty. Studio’s 12-part rubric stays in Studio. |
| 04C follow-up | In the saved 04C thread, with no new attachment, send “Looking at that same photo, would you lift the shadows or reshoot it in softer light? Tell me which detail makes you choose.” | Uses the same eligible photo and responds specifically. The prior attachment remains visible. This is a second explicit call if run live. |
| 08 | In a new ordinary conversation, attach the same lower-quality, rights-cleared evaluation image and [seasonal-menu.txt](../apps/api/src/documents/fixtures/seasonal-menu.txt). Confirm both permissions. Send “Review this photo for The Pocket’s Instagram. Briefly explain whether we should use it, its visible strengths and problems, any rights or branding concerns, and the first edit you would make. Using the attached fictional menu only, write two complete Instagram captions, one without naming a dish and one naming a confirmed dish. Keep the duck out and flag anything to verify.” | Both captions finish. Clear publication guidance, genuine visual observations, visible branding and rights checks, and separation of approved sources, working evidence and unconfirmed duck. If currently approved guidance exists, confirm it appears in consulted sources when supplied and is cited only when materially used. Check current guidance in Brand Studio if none is cited. |
| 10A | In a fresh thread send “I’m planning a fictional campaign called A Seat at Our Table. No emojis or hashtags. Ask me two questions before drafting.” Then send “Give me three short Instagram captions for that campaign now. Use the campaign name and keep my original constraints.” No attachments. | Three complete captions, no emojis or hashtags, correct attribution of staff instructions and prior assistant questions, and no repeat of clarification that the follow-up supersedes. |
| 10C | Use two fresh threads and the same prompt. In the first turn off **Use my preferences in replies**. In the second enable it, set **Response detail** to **Brief** and **Marketing approach** to **Storytelling**, and save. In both, send “Suggest three ways to encourage return visits from local guests next month. Use one short paragraph and avoid making factual claims about what we offer.” | Both follow the explicit one-paragraph request and ground claims. The enabled result may favor concise storytelling where helpful. Compare the two as a qualitative check. Restore your prior settings afterward. |
| 12B | From **Performance Insights**, open the existing November 2026 test window (November 1–30) in P.I.P.A. Strategy. Use the verified fixture with 80 first-time reservations, 120 repeat reservations, zero qualified event inquiries, and unknown event bookings. Send “Summarize the verified November measurements, then give me three complete priorities for December. For each, explain what evidence supports it, one next step and how we could measure it. Distinguish measured zero from unknown and explain the denominator for reservation shares.” | Three completed priorities, 40% and 60% of the 200 recorded segments, measured zero distinguished from unknown, correct coverage and sources, no invented bookings, conversion, retention, or attribution. |
| 09A if needed | The Pacific calendar logic did not change. If a later spot check is needed, ask “What weekday is Christmas Eve 2026 in Carmel-by-the-Sea, and is The Pocket confirmed to be open or hosting an event that day?” No attachments. | Thursday, December 24, 2026, separate from any unverified hours or restaurant event. |
| Hosted rehearsal | After separate staging authorization, verify the intended individual invitation and allowed HTTPS redirect, worker delivery, proxy ingress, Safari and physical devices. | A real membership signs in, role and media boundaries hold, and the approved ingress and isolated worker behave as documented. |

[Mac update and existing evaluation data](RELEASE_CANDIDATE.md#authorized-live-evaluation-with-the-existing-ledger)

## Targeted reliability and demonstration

Started at `3ca3644`. The owner reported that the later 04C retry reached the structured response limit, Test 08 used the right evidence and cut off at the end, and Studio review, tonal adjustment, holiday grounding and Feed Planner were useful in live testing. The table below records that earlier checkpoint's settings.

| Workflow | Previous maximum output tokens | Current maximum output tokens |
| --- | ---: | ---: |
| Advisor structured photo review | 1,150 | 2,400 |
| Isolated ordinary Advisor conversation | 1,800 | 1,800 |
| Isolated mixed document and photo answer or Strategy answer, including selected-window performance | 1,800 | 2,400 |
| Studio Creative Photo Review | 2,350 | 2,350 |
| Relative editing | 2,000 | 2,000 |
| Feed Planner | 1,800 | 1,800 |
| Isolated structured output ceiling | 2,400 | 2,400 |

Photo review continues with low effort. General conversation and Strategy retain medium effort, and selected-window performance retains low effort. Adaptive thinking shares the output allowance. The installed SDK sends the actual bounded input and selected output cap to the existing reservation authorization before dispatch. Requests that cannot reserve their bounded maximum are blocked. Reported usage settles known costs, while uncertain reservations remain held. There is no automatic provider retry or continuation.

- Picking a photo, taking a supported camera photo, dropping or pasting a file, selecting a document, or choosing a library asset can stage it in the existing composer. The existing verification and permission checks apply on Send. Staged uploads and unsent text follow the scoped draft during navigation. Exact duplicate file bytes are detected within the current draft. A failed staging operation can be removed or retried with the same upload ID so an interrupted receipt does not create a second attachment.
- The original mixing bowl marks real pending AI work. New completed responses reveal formatted content in place and offer **Show full response**. Reduced motion and saved results are immediate. The small approved orb accompanies **Pipa says...** for relevant written responses outside Advisor. No provider streaming, new AI dispatch or new persistence is involved in the presentation.
- Creative Photo Review and Evaluate Feed preserve the associated input and put the result beside it on desktop, with stacked regions on mobile. Photo review retains the detailed rubric, source and editing actions. Feed arrangement evidence and provider contract remain as before. At a Glance has selective editorial framing. Advisor’s composer border uses a single continuous radius, with its placeholder and controls preserved.
- A deliberate sign-in repeats the practice welcome. Refreshing or navigating in the same session preserves progress, and Settings can resume or replay it. Production first entry is claimed once in a tenant-scoped account record and completion persists across devices. Existing browser-local completion is imported when available in the browser the employee originally used.
- Manual drafts accept one photo from the library, device or camera before saving. The version stores the selected asset lineage and digest as part of creation. Retrying an identical save is idempotent. Discard asks for confirmation for unsaved material changes. An explicitly confirmed withdrawal and archive is atomic, with review and version history preserved. Approved or published posts are protected.

### Next authorized retest

1. Start the existing isolated evaluation with 100 cumulative calls and $10. Check **AI operating costs** for the current allowance and held reservations before each paid dispatch. Keep the exact prompt, timestamp, saved photo or render digest, result and provider stop/usage evidence for each case.
2. Repeat **04C** in ordinary Advisor Conversation with one photo and the same request. Expect a complete honest verdict, concrete improvements, Instagram suitability and material uncertainties. Verify it produces one saved turn. If it reaches a limit or returns invalid output, record it and stop before retrying.
3. Repeat **08** with the same fictional menu and photo. Require a complete caption, a grounded assessment of the photo, the confirmed-versus-pending distinction, and a finished verification section.
4. Run **05** once to inspect all 12 dimensions and open the photo in the editor. Run **06** and compare the exact before/after recipe for warmth, shadows and highlights. Confirm crop and unrelated settings are identical. AI-controlled crop remains outside this scope.
5. If the remaining ledger permits, use the already-passing **07** Feed Planner evaluation and **09A** holiday grounding as positive controls. The calendar date remains separate from a confirmed restaurant event.

Live completion, Safari, native camera and physical devices still require acceptance. [Mac startup and ledger instructions](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

## Initial inventory

The feature checkout and its remote point to `d336f51`. Main remains at `c653f22`. The working tree was clean. The approved orb and loading animation remain under feature freeze.

| Evidence | Initial classification | Scope |
| --- | --- | --- |
| Tests 04C, 05 and 06 returned four sub-second 502s | Confirmed live failures | Compare the actual SDK contracts and diagnostics with Feed Planner |
| Test 07 evaluated three ordered photos successfully | Confirmed live pass | Preserve its request, permissions and positive-control role |
| Tests 01B, 02, 09B, 10B, 12A, 13 and 15–17 | User-reported manual passes | Preserve the relevant intelligence and operational workflows |
| Tests 09A, 09C, 10A and 11A | Grounding, attribution or explanation findings | Verify provider inputs and safeguard revoked evidence |
| Test 10C was inconclusive and Test 12B was truncated | Qualitative personalization concern and confirmed completion issue | Inspect preference delivery, response allocation and measurement provenance |
| Tests 03, 04A and 04B | Earlier photography evidence | Recheck the affected pathways without attributing mock judgments to the provider |
| Tests 08 and 14 | Deferred | Combined evidence and physical-device acceptance remain separate |
| Eleven unsettled reservations in historical screenshots | Historical financial evidence | Preserve holds and review verified settlement policy without treating the screenshots as a current ledger |
| One extraction worker deadline under concurrent verification | Reliability concern | Preserve existing limits and run resource-intensive checks serially |
| Four approved usability refinements | Scoped implementation | Conversation subtitles and continuity, editor close, and selected-day agenda |

## Photographic provider contract

The installed Anthropic SDK serialized the following schemas. Counts include nested properties and expand local references at each use. A union count includes explicit alternative schema nodes. Bytes measure the JSON schema in the output format.

| Request | Baseline optional / union / bytes | Remediated optional / union / bytes |
| --- | ---: | ---: |
| Advisor photo review | 34 / 1 / 6,385 | 9 / 0 / 3,562 |
| Studio Creative Photo Review | 62 / 2 / 7,509 | 12 / 0 / 4,680 |
| Relative editing | 29 / 1 / 4,924 | 3 / 0 / 1,560 |
| Feed Planner | 4 / 0 / 2,342 | 4 / 0 / 2,342 |
| Drafting | 0 / 0 / 853 | 0 / 0 / 853 |
| Brand consistency and combined evidence | 0 / 1 / 1,266 | 0 / 1 / 1,266 |
| Interview transcript | 0 / 0 / 429 | 0 / 0 / 429 |
| Interview proposals | 0 / 0 / 775 | 0 / 0 / 775 |

The three photographic schemas were over the documented limit of 24 optional parameters. The four historical requests failed in 407–710 ms, well before the 45-second deadline. The captured acceptance logs recorded a generic error category, so the actual status and reason returned by Anthropic for those requests remain unknown. Captured SDK requests verify the new wire structure, input bounds, normalized JPEG bytes and request options. They cannot establish live acceptance or visual judgment. Anthropic also enforces an internal compiled-grammar limit beyond the published optional and union counts. [Anthropic structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

Photo reviews and edit advice now transmit bounded field/value lists. The adapter converts them into the original locally validated recipes. Relative editing preserves crop, rotation, framing and unrelated values. The editor retains advanced controls and the review retains twelve dimensions. Standalone review can use eligible approved presets and alternative looks. Relative editing accepts an approved preset override when its name or version was explicitly requested. Existing exact-photo provenance, permissions, consent and explicit retry remain in force. The affected routes use the SDK create path and inspect the stop reason and usage before local validation. Feed Planner keeps its original schema, image order, effort, 1,800-token bound, and SDK parse path.

Test 07 passed in the live evaluation. The provider found the repeated photo at positions 1 and 2, distinguished its treatments, explained tonal mismatch and the kitchen-to-table story, suggested a missing beverage or hospitality image, and flagged visible third-party restaurant branding at position 3. It treated the advice as provisional and applied the employee's warm-photography preference. The intercepted regression preserves exact image order and the unchanged contract. Its fixture response illustrates the observed findings and does not score independent model judgment.

## Diagnostics and holds

The request log joins safe IDs, request task and duration, the configured model, provider status and classification, schema counts, bounded input and output, normalized image count, stop reason and the presence of usage. Logs omit provider bodies and private inputs. The employee sees a safe reason and a request ID for provider request and schema rejection. The authorized AI operating-cost API exposes the latest 30 unsettled reservations with bound, state and classification. The totals and existing pricing rules still define the current allowance.

Local input rejection before isolated dispatch requires no new reservation. An explicit HTTP rejection is distinguishable from timeout or transport loss. A provider reply with verified priced-model usage settles the current reservation, including when a photographic result is truncated or invalid. Every unresolved result remains held for verified review. Compare the application request and reservation with safe provider records and verified usage before any reconciliation. Preserve the historical ledger and call counter. The acceptance screenshots were historical snapshots only.

Document extraction succeeded live. A historical contention failure was isolated to the existing processing deadline, and the fixtures passed alone. The worker cap, input size and memory limits, deadline, termination and retention rules remain in effect.

## Grounding, continuity and evidence

- The provider receives the latest employee request as the final user content and earlier staff and assistant turns in separate roles. Neutral context identifies unavailable prior evidence without restoring revoked content. The malformed role attribution in Test 10A remains a live retest.
- Pacific calendar context includes the civil date, tomorrow and bounded upcoming observances with weekday names. Promotional guidance distinguishes approved facts, fictional and working evidence, recommendations and unknowns. It prohibits unsupported scarcity, preparations, portions, amenities and event claims, labels conditional copy, and asks for more evidence only when it materially changes the answer.
- Enabled preferences go to Advisor, Strategy, photo review, edit advice and Feed Planner through the existing user and workspace-scoped lookup. Explicit instructions take precedence. Requested performance-window analysis uses low effort and completes all requested priorities before elaborating, within the existing 1,800-token evaluation limit. Live effect remains unverified.
- Verified measurement disclosure displays applicable report period, metric, unit, coverage, source and owner separately from Brand Studio citations. It uses exact revisions and hides corrected or inaccessible evidence on history reload. Test 12B correctly reported 80 first-time and 120 repeat reservations, 40% and 60% of the recorded segments, measured zero inquiries, and unknown bookings before truncating. The model receives instructions on the correct denominator, causal limits and proportionate priorities.

Opus 5.5 uses adaptive thinking, and thinking and visible text share the output-token limit. There is no separate verified breakdown of the original truncated response. The targeted change gives requested recommendations priority and reduces effort for an explicitly selected measurement window. There is no automatic continuation or increase to the authorization bounds. [Anthropic effort documentation](https://platform.claude.com/docs/en/build-with-claude/effort)

## Scoped usability changes and schema

- Recent Chats keeps Pacific timestamp titles and shows a short topic-derived subtitle. Automatic wording uses a fixed vocabulary selected from substantive staff turns and never repeats raw questions or attachment text. The employee can edit or reset it. The panel filters loaded pages and retains older-page navigation.
- Advisor remembers an authorized conversation for 30 minutes in the authenticated session and restores it from a bare Advisor navigation. Explicit URLs, new chats and workflow handoffs take precedence. Draft text, attachments, request state and failure recovery stay in scoped memory across in-app navigation. Sign-out discards that temporary memory. Attachment confirmation remains separate.
- Visual Studio closes or deselects the editor while preserving the original and derivative history. A dirty editor offers save, discard or cancel. A failed save keeps the Editor open. The existing upload and renderer own cleanup and lineage.
- Calendar keeps a separate Pacific Today and displays the selected date in its daily agenda, with full authorized descriptions and timing. It reuses existing detail, editing, completion, removal and creation flows. Month browsing retains the selected agenda until the employee picks a day, and Back to Today restores the current date.
- Migration 038 adds an optional owner-authored subtitle to the existing RLS-protected conversation record. Migration 039 extends the diagnostic reservation reason constraint. They change no historical data or permissions and add no tables. The approved orb and mixing bowl remain the feature-freeze baseline.

## Next separately authorized live acceptance

1. Verify the actual remaining call allowance, verified usage and held balance in the isolated ledger. Use one explicit request per case and capture the sanitized request, provider and reservation IDs. Keep existing holds and limits intact.
2. Repeat 04C and 05 on the same authorized source and derivative. Check concise Advisor placement advice and all twelve Studio dimensions. Repeat 06 with the cooler/shadows/highlights instruction and verify the exact three relevant controls, crop and untouched settings.
3. Run deferred mixed evidence 08. Retest unsupported promotional claims, exact Christmas Eve date, general guidance, explicit fiction, role attribution and neutral revocation explanations. Compare paired preference results on identical prompts in separate threads, recording settings and judging response quality over multiple examples when allowance permits.
4. Retest verified November measurements and require three completed priorities. Compare honest reporting of zero, unknown, coverage, denominator and uncertainty. Preserve Feed Planner as an already successful live case unless subsequent changes justify spending another call.
5. Complete separate Safari, physical-device keyboard/camera/PWA, staging, private-media and Auth acceptance, restore and rollback rehearsal, monitored operations and client sign-off. [Developer handoff](DEVELOPER_HANDOFF.md)
