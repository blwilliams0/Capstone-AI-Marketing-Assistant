# Acceptance remediation

## Targeted reliability and demonstration

Started at `3ca3644`. The owner reported that the later 04C retry reached the structured response limit, Test 08 used the right evidence and cut off at the end, and Studio review, tonal adjustment, holiday grounding and Feed Planner were useful in live testing. Those observations came from the previous branch state.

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
