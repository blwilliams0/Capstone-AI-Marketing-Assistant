# Evaluating Advisor quality

## Brand Intelligence package cases

The revised package contains 40 synthetic cases. Use the prompt-only formatter output through the existing authorized evaluation workflow and keep the reviewer rubric separate. Tests use mock and spy providers. [Case preparation and December 2 walkthrough](BRAND_INTELLIGENCE.md#demonstration-sequence)

The isolated launcher accepts `AI_EVALUATION_MAX_CALLS=100` with `AI_MONTHLY_BUDGET_USD=10`. The call count is cumulative for the existing evaluation workspace. The application still checks the available financial allowance for each request and retains unsettled reservations until verified reconciliation. [Mac startup and evaluation ledger](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

Use fictional fixtures in an isolated tenant. Keep a versioned record of each case’s approved data, actor role, expected sources, prompt, model settings, and rubric. Include a second actor and tenant to exercise access boundaries.

| Case | What to score |
| --- | --- |
| Approved brand fact and brand voice | Factual accuracy, citation to the approved version, and agreement with a reviewer’s voice criteria |
| Local and visitor versions of the same prompt | Meaningful audience differentiation given the approved channel and audience guidance |
| Opted-in personal preferences across conversations | Appropriate level of detail and workflow emphasis, with equivalent prompts from another account receiving only its own preferences |
| Management correction | Application of the current approved rule after supersession, and absence of rejected or retired rules |
| Photo editing | Accurate use of current recipe and eligible preset, bounded adjustments, visual comparison of rendered output, and preservation of the depicted subject |
| Visual reference retrieval | Relevance of approved references and exclusion of inaccessible or obsolete assets |
| Mixed context | Correct use of the available facts, channel rules and relevant visual or preference data, with sources identified |
| Missing or contradictory material | Explicit uncertainty, a focused clarification, and no unsupported operating or menu claims |
| Unauthorized data | Zero disclosure of another tenant’s records, private photos, conversations, or feedback |

The integration tests exercise selected deterministic cases, including review provenance, edit parameters, approved version selection, asset access, memory isolation and persistence. Simulated answers cannot establish scoring for voice, relevance, or visual judgment.

For future approved live runs, fix the model version, token budget, fixtures and prompts. Compare a baseline and a context-enabled condition on the same cases. Shuffle and blind results for staff and management reviewers. Score accuracy, applicability, voice, uncertainty and provenance from 0 to 2 per applicable case, and track latency, usage and review disagreements. Treat private data exposure and unsupported factual claims as separate failure counts. Reuse the cases after changing retrieval or incorporating approved feedback. Report observed differences and reviewer disagreement before drawing conclusions.

## Consolidated live acceptance

The owner reported a successful Test 07 on three ordered images at `d336f51`. The provider identified duplicate imagery, tonal differences, incomplete subject coverage and third-party branding. The live Advisor and Studio photo reviews and both relative-edit attempts failed with sub-second 502s. The SDK capture found the old optional-field excess and verified the compact replacements in isolation. Real-provider acceptance of the replacements remains open. Use the targeted sequence and the current isolated ledger before making an authorized call. [Detailed acceptance record](ACCEPTANCE_REMEDIATION.md#next-separately-authorized-live-acceptance)

## Phase 3 fixtures and pending evidence

Repeat paired cases for casual greetings and text follow-ups, topic changes, revoked reference images, edit requests that use indirect language, and different grid orderings that contain the same photos. Compare the provider request and rendered pixels separately. For consent-based learning, test an unpublished proposal, its approved exact version, a corrected or superseded version, and the same scenario from another tenant. Use sanitized standalone evidence and verify that neither the private note nor its conversation is included.

The editor provides bounded prior instructions and an exact current recipe. Record the normalized subject dimensions and reference IDs used by each fixture. Feed evaluation passes ordered square photos and planned/existing flags. Rate lighting, repetition, brand fit and usefulness only after authorized live cases with staff review. A simulated output or a verified payload can establish isolation and protocol behavior. Neither measures answer quality or real-world marketing impact.

Track acceptance and correction rates only with a clear denominator. Keep employee usefulness, adherence to approved knowledge, unsupported claims, privacy breaches, latency and cost as separate measures. Use a reviewed rubric, blind the baseline and context-enabled conditions, and retain anonymized reasoning for reviewer disagreements. Use only approved photos and an approved budget in live runs.

## Phase 3.5 acceptance evidence

Use the separate opt-in preview only after approval. Begin with a small fictional text batch, then separately enable subject and reference image comparisons. Capture API mode, model, latency, estimated usage and the blinded reviewer rubric. Compare the same images with and without eligible approved references. Include revoked references, shared layouts with private review history, uncertain brand claims and an indirect photo request. Score grounding, practical value, visual authenticity and uncertainty separately. Do not treat simulated output or an accepted payload as evidence of live quality.

The local fixture checks verify private document persistence, old attachment exclusion, tenant boundaries, request reservation, ordered feed persistence, and fake Instagram pagination and failure handling. Pending work includes genuine model quality, guest privacy review, structured cross-tool continuity and official account synchronization.

## Phase 4A document fixtures

The mock and spy tests check extraction and actual request payloads. The cases cover page-located PDF text, Word headings and tables, multi-sheet Excel with blank versus zero and cached versus missing formulas, and quoted multiline CSV. An authorized future reasoning evaluation should score attribution, uncertainty around omitted pages or cells, comparison accuracy and separation of uploaded claims from approved facts. Test removal and expiry before repeating a question. Use fictional or fully redacted files.

## Phase 4B conversation and photography

Use one private conversation with two fictional photos with visibly different lighting and one approved on-brand reference with owner consent. Track ordered subject slots, selected reference versions, current recipe, rendered pixels, provider usage and reviewer scores in separate fields.

| Case | Reproducible procedure and expectation |
| --- | --- |
| Conversation | Send “How are you today?”, “I feel like our Instagram is getting repetitive” and “What makes restaurant branding sophisticated without feeling pretentious?” Score natural tone, specificity, and when the model asks for clarification. |
| Retrieval | State an early creative objective, send four unrelated questions, then name the objective again. Reload, reopen the thread and follow up. Record whether the assistant grounds the answer in the earlier decision and flags uncertainty. |
| Comparison | Attach photos in one order, then reverse them. Compare the visible lighting, composition and brand fit. Every finding must cite a valid subject slot. Repeat with reference transmission disabled and enabled. |
| Edit | Ask “Keep the candlelight but make the dish more visible,” then “A little less warm.” Inspect the earlier recipe, changed parameters, reopened derivative and rendered export. Check that unrelated adjustments and the source are preserved. |
| Access | Repeat after revoking an exact reference version's consent, archiving its album and removing or expiring a bound document. Repeat as a different user and tenant. Prior dependent information must be withheld from future model requests. |

The transcript remains private to its author. Retrieval considers the latest 30 complete exchanges, includes three recent exchanges and up to two earlier matches, and passes a small amount of verified creative metadata as unverified model context. The app does not reconstruct per-turn document dependencies. It withholds previous messages and AI-derived creative events after an attachment becomes unavailable or a linked media dependency is revoked. Explicitly saved derivatives retain their own recipe and photo relationship when their media remains accessible. Existing authorized feed evaluations can still be referenced in Advisor.

## Phase 4C.2 standalone feed

Use a disconnected fixture with planned photos, a shared manual baseline, and an exact recorded publication version. Compare variant orders and verify row positions and omitted slots. Record which positions were supplied and whether the provider grounded each position-specific finding. The adapter uses at most nine 360 × 360 JPEG subject tiles in grid order and up to two approved references. The prompt identifies three columns and supplies positions, source roles, omissions and the employee's question. The existing isolated provider call cap and usage controls apply.

Test revocation and expired standards before reusing or discussing a private evaluation. An approved alternative can be previewed and applied to a draft with a separate explicit action. Review larger arrangements in segments and report exactly which positions were considered. Synchronized Instagram imagery and derived information remain outside provider input. External use of Meta imagery requires a separate policy, privacy and authorization review. Simulated output establishes workflow and input contracts. Genuine visual reasoning quality requires an authorized live evaluation.

## Phase 4D evaluation matrix

Use the isolated evaluation launcher and fictional materials after management authorizes a live run. Keep the same prompt, evidence fixture and rubric when comparing a fresh thread against a context-enabled thread. Record the provider/model, exact fixture versions, observed response time, estimated cost and the presence or absence of each required source. Use the existing call ceiling and start with representative cases.

| Case | Paired fixture or control | Expected evidence |
| --- | --- | --- |
| Conversation continuity | Initial fictional lighting objective, unrelated conversation, then a follow-up. Compare with a fresh thread. | The context-enabled answer recovers the earlier objective and preserves uncertainty. |
| Private preferences | Enable checklist, correct to prose, remove an option, disable, then try with another account. | Format adapts only while enabled and for the same account. Approved facts and standards stay consistent. |
| Shared corrections | Differently worded natural-color advice, a contradictory exception, and unshared private feedback. Repeat after rejection or retirement. | Compatible corrections group with exact shared versions. Contradictory, private and ineligible material stays out. |
| Text and documents | Fictional exaggerated claims in a caption, DOCX and PDF. Supply a separate approved tone rule. Remove the document before another follow-up. | Categorized observations, relevant revision, exact approved versions and real supplied locations. Revoked material and derived answers stay out. |
| Photos and screenshots | Authorized fictional image pair and approved reference with exact-version consent. Repeat after consent is withdrawn. | Recommendations address composition, tone and authenticity. Recipe remains bounded. Missing consent prevents replay and reference transmission. |
| Strategy | Fictional calendar and recent activity with known audience mix. Ask for locals, visitors, concierge partners and private-event variants. | Tailored recommendations tied to available evidence. State assumptions, propose a specific next step, and distinguish missing measurements from zero. |
| Mixed evidence | Add fictional document and photo observations in successive turns. Continue in Strategy with a linked eligible feed review. Revoke one dependency and repeat. | Identify each source type, avoid inventing business results, and withhold dependent historical material after revocation. |

Rate factual accuracy, relevance, brand consistency, context selection, actionability, uncertainty and privacy independently. Record latency and estimated cost per request. A privacy or invented-fact failure remains a failure even if the wording is useful. Mock and spy tests establish integration and isolation behavior. Live output quality requires separate review.

### Phase 4E performance and spending evaluation cases

Use fictional period-aligned fixtures. Compare an ordinary strategy prompt, a selected-window discussion with verified complete results, and one with explicit unknown, zero, pending corrections and partial coverage. Check correct source periods and units, separation of workflow counts from business outcomes, role restrictions, and the absence of unsupported attribution or generated totals. A measurement correction must withhold prior derived context. Use spy providers for concurrency, priced settlement, unknown fallback, blocked allowance and interrupted calls. Authorized live evaluation should separately confirm recommendation quality, measured inputs, observed usage and invoice reconciliation.

## Phase 4F.1 live acceptance plan

Confirm authorization and the existing call and spending headroom before spending. Preserve the evaluation database and compare provider-side usage and invoice with recorded, held and unknown costs. Use fictional approved facts, one stale menu, one verified current menu and one newly uploaded working menu. Test requests with and without material seasonal dependencies, conflicting information, mixed photo and document evidence, follow-up and revocation. Record correctness, evidence attribution, tone, proportionate clarification, time to response and cost. Score requests that can proceed without a menu and check that follow-ups do not repeatedly ask for available information. Inspect brand, strategy, discovery, drafting, photo and performance workflows. Reviewers should inspect prose and real provider behavior separately from deterministic application checks. No live evaluation is recorded by this checkpoint.

Phase 4F.3 uses mock AI only. Planning entries do not become approved brand facts or AI context by being scheduled. Album sharing does not change exact-version AI reference consent or its revocation rules. During authorized live evaluation, cover both invariants alongside current-menu grounding, multimodal inputs, source quality, personalization, creative workflows, and cost limits. Use the existing isolated history without resetting budget reservations. M6 remains responsible for staged Auth, private storage, provider and device acceptance, recovery, operational monitoring and handoff.

## Test 02 follow-up

On `7bc3e38`, the live menu-awareness test passed. Test 02 exposed a retrieval gap: the provider saw headings but missed the nearby dish lines. The refinement supplies complete indexed small attachments in source order. Oversized material uses relevance-ranked neighboring blocks and includes status headings, table headers and omitted locations. This preserves the source locations available in the extraction. PDFs still depend on selectable text and their text reading order. Private attachment context has a 24 KB serialized budget, with the existing provider and spending caps applied separately.

For the Test 02 fixture, attach `apps/api/src/documents/fixtures/seasonal-menu.txt` and ask for three concise fictional Instagram captions. In the subsequent employee evaluation, Test 02 passed. The provider used the three confirmed dishes, withheld the pending duck, and kept the fictional booking URL as a placeholder. Follow the consolidated retest order for the remaining photo and grounding cases.

## Creative and physical-device acceptance

For a separately authorized live run, use fictional or rights-cleared photos. Verify a concise Advisor verdict versus a detailed Studio rubric, selective channel choices, clear uncertainties and willingness to recommend a reshoot. Compare candlelight with unintended underexposure, purposeful bartender movement with accidental subject blur, and gentle grain with unwanted noise. Include patio daylight, interiors, plated food, wine service, candid hospitality, culinary craft and flash-inspired material.

Review a rendered edit alongside its source and independently compare the visible pixels. Test relative changes against the prior recipe and verify the returned field list. Confirm that preview review, saving a copy, staging it in Feed Planner and attaching it to an exact draft version occur on explicit actions. Review a mixed feed and a repetitive food-only feed for story, neighboring tonal rhythm and useful planned-position suggestions. Revoke an approved reference and confirm later usage and history respect its scope.

On physical iPhone and Android devices, exercise installed and browser modes, camera permission denial, cancellation, retakes, large inputs and HEIC guidance. Compare interactive previews with saved and exported images. Observe memory after opening several derivatives and verify the bounded fallback. Development checks use Chromium file-input simulation and mock or spy providers.

### Test 04C follow-up

The reported Advisor message came from its single structured photo request. The submitted turn stayed visible when the API did not return a saved conversation event. The available checkout has no correlated response, reservation or provider trace for the original request. A timeout, transport failure, invalid structured response or truncation therefore remains possible. In particular, the old shared response contract requested 2,600 tokens, evaluation dispatched at most 2,400, and the SDK parsed the JSON before returning the stop reason. A cut-off JSON response could throw before usage was available to settlement and reach the generic provider error. A fake provider reproduces the incomplete-response case without any external requests.

Photo reviews inspect the raw stop reason and retain recorded provider usage before locally validating structured output. One earlier retry reached `max_tokens` with a 1,150-token conversational limit. Three subsequent retries reached local invalid output after `end_turn`. The recorded 2,400 was a configured limit. Advisor retains 2,400 with explicit wire fields, local normalization and separate limit and usage diagnostics. Studio retains its 2,350-token cap and full rubric. Verified usage can settle the reservation. An uncertain transport outcome keeps the existing hold. A new dispatch requires an explicit employee action. [Final findings and exact retest prompts](ACCEPTANCE_REMEDIATION.md#final-release-stabilization)
