# Brand Intelligence remediation

## Owner-observed acceptance

All seven mock Brand Intelligence scenarios passed functionally. The 19-record dry run and isolated practice import succeeded. Proposals, provenance, and approval controls appeared correctly. Approved records were retrieved and multiple records appeared in the consulted list. Revisions preserved version history. The earlier topic picker worked but was confusing. Advisor created a proposal, and pending guidance passed into Advisor as working evidence. Retiring a fictional event excluded it from approved retrieval.

| Live case | Owner-observed result |
| --- | --- |
| BI-08A | Restaurant and audience grounding passed. The response cut off before the private-event section. |
| BI-08B | Four distinct captions passed. The supporting section cut off and copied output contained empty source fragments. Town names were overused and the bio link was assumed. |
| BI-08C | Grounding passed. The response used its output on framing and ended before the four-week deliverable. |
| BI-08D | Passed brand-specific photo review, visible-evidence judgment, practical adjustments and the Visual Studio handoff. |
| BI-08E | Date and uncertainty handling passed. A long verification list preceded a draft that cut off mid-word. |

## Written completion and spending

The earlier increase relied on numbered prompts, mixed evidence or a selected performance window. Natural multi-part written requests often received only 1,800 isolated output tokens. Prompts also allowed background and verification to consume that allowance before the requested work. Advisor now allocates locally from the question and task context. It asks for the complete requested work immediately after any essential qualification and places explanations and checks afterward. There is one submitted model call. A provider `max_tokens` or `model_context_window_exceeded` stop remains visibly incomplete and is logged as an error with the provider-reported usage.

| Written request | Isolated before → after | Production before → after |
| --- | ---: | ---: |
| Ordinary conversation | 1,800 → 1,800 | 4,000 → 4,000 |
| Ordinary Strategy | 2,400 → 2,400 | 4,000 → 4,000 |
| Recognized numbered requests, mixed photo/document evidence, or selected-window performance | 3,600 → 3,600 | 4,000 → 4,000 |
| Naturally phrased complex written work that missed the earlier tier | Usually 1,800 or 2,400 → 5,200 | 4,000 → 6,500 |
| Structured conversational photo review | 2,400 → 2,400 | Existing route-specific limit unchanged |

The installed Anthropic SDK is 1.8.0. The Opus request still relies on the model's default thinking behavior. Complex written work remains at medium effort. Greetings and short acknowledgments now use low effort, and selected-window performance stays low. Isolated complex written requests get a 90-second SDK deadline. Other isolated requests keep 45 seconds and the ordinary production deadline remains 120 seconds. Existing provider fallback behavior stays in place for production. The application issues no automatic continuation or retry.

The 5,200-token allocation is passed to the actual SDK request and its isolated reservation. At the existing estimated $20 per million output tokens this allows up to $0.104 for output, compared with $0.036 at 1,800 and $0.048 at 2,400, before input. Only reported, priced usage settles the reservation. Production already reserves against the existing 32,000-token output ceiling and the conservative input and fallback allowance. The 6,500-token request remains within that coverage. The $10 and 100 cumulative call ceilings, existing ledger and uncertain holds carry forward. The historic 74-call snapshot was taken before Brand Intelligence evaluation. Read the live local ledger for present values.

## Sources and employee workflows

The written reveal animates existing DOM blocks. It does not progressively construct the underlying answer. The reproducible copy defect was in citation sanitization. Removing `[D#]` markers could leave quoted empties, bullets or a bare Sources heading in saved Markdown. Advisor now removes those artifacts before saving, shows named cited records separately from consulted records, and copies from the complete answer plus cited evidence even during reveal. Duplicate excerpts and repeated sections of the same approved version are grouped. Consulted history uses the stored version dependencies subject to current access and retirement checks.

- Brand Studio opens in **All knowledge** with real counts. Search across titles, wording and sources, select a category or status, and open an individual record for its full text, review, evidence, expiry and history. Visual Standards uses the existing versioned workflow in a dedicated collection. Editing in Visual Studio still consumes the same approved standards. Held images remain private.
- Advisor can offer an editable proposal in the conversation. Staff decide whether to create a record or revise an existing one. The server checks the selected approved version, verifies the actor's membership, and requires confirmation of the material shared. A retry with the same submission ID returns the same version. Only management can approve. The Advisor menu also opens a proposal without leaving the current conversation.
- For a document update, attach a supported file with consent, then ask which specific additions or corrections it supports. Advisor can offer up to three individual suggestions from that reply. The server checks the exact owned attachment, location and quote again on Save. A saved version records the source note and an audit fingerprint of the extract. Drafts produced with private attachment context are available with the current reply and are excluded from durable chat draft storage so ordinary attachment removal and expiry can apply. Review and save them before leaving or submitting another turn. An explicitly shared and saved version follows Brand Studio's normal retention and approval. There is no bulk import from an Advisor attachment.
- New admins see an optional offer after completing the existing tour and personalization. In Brand Studio, **Start marketing setup** or **Resume marketing setup** opens one question at a time. Deterministic suggestions and editable answers cost no AI credits. Unfinished answers are kept in the current browser for that account and workspace. Completing the review saves pending proposals to the existing knowledge store. Existing answers remain available for revision.

## Coverage and public source

Compared the revised source documents, proposed instruction file, visual material and 40-case evaluation pack with the repository's 19-topic mapping. The earlier private generated manifest was stored in a separate workspace, so this assignment did not independently diff every prior record body. The coverage comparison and additive supplement keep any intervening management edits intact.

| Coverage | Placement |
| --- | --- |
| Positioning, editorial voice, exclusions and audience dimensions | Editable identity, fact and strategy records. Foundational response guidance separates geography, visit history and occasion and discourages mechanical town lists. |
| Color and type specifications | A separate, private, proposed reference includes the document's exact creative palette and prototype type. It has no effect on the approved application UI and stays outside Brand Core. |
| Intentional techniques and photo provenance | Visual guidance covers purposeful grain, flash, movement, monochrome and posing. Existing photo review, editing and Feed Planner contracts are preserved. Use an authorized original when a watermark matters. The 46 held originals remain outside the app. |
| Content pillars, channels, cadence, audience campaigns and originality | Editable playbook and strategy topics. Existing recent-content suppression and human review remain the place to check repeated hooks, angles and visuals. |
| Editorial scoring and approval controls | The exact capstone rubric belongs in the private human review pack. Keep expected outcomes separate from the 40 model inputs. Readiness scoring never grants approval. |
| Restaurant facts and verifiability | Time-sensitive facts stay eligible only within their approved review dates. The dated public-source addendum covers the official private-event inquiry route. It makes no commitment about a date, rate, capacity or booking. |

The official public-source supplement listed the private-events page as W11. The page was checked on December 1 Pacific and still links to its Special Event Inquiry form. The optional private addendum creates a pending record with provenance and a suggested review date. It leaves existing approved facts and proposals intact. [The Pocket's private-events page](https://www.thepocketcarmel.com/private-events)

## Dependency review

The scan of the committed lockfile returned zero production advisories with `npm audit --omit=dev`. The full graph returned eight critical entries and two moderate entries. The critical cluster traces to the same Windows batch-file advisory in `cross-spawn` under ESLint. The moderate cluster traces to the development-only `minimatch` resolved by TypeScript ESLint. This warrants resolving and retesting the tooling graph before relying on Windows lint or allowing untrusted inputs in developer automation. The report has no compatible automatic fix within the existing selected dependency ranges. Linux installation reproduced the deprecated ESLint warning and both esbuild install-script warnings. The macOS-only optional `fsevents` warning was owner-reported. These are install or support warnings separate from the advisories. No dependencies, scripts approval configuration or lockfiles changed. [Windows tooling advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) · [Minimatch advisories](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [Minimatch escaping advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4)

## Update both existing Mac checkouts

Stop any running preview with **Control-C**. Both launchers use the same loopback ports, so run them one at a time. If the tracked-file check reports changes, keep those changes and resolve them before switching. The commands use the existing directories and do not touch ignored `.tmp` data or `.env.local`. Migration 041 adds a nullable column for private, unsubmitted conversational proposal drafts. It preserves earlier messages, approvals and the ledger.

### Brand practice checkout

In Terminal, run:

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant-Brand" &&
  test -s .tmp/preview/postgres/PG_VERSION &&
  test -z "$(git status --porcelain --untracked-files=no)" &&
  git fetch origin feat/brand-intelligence &&
  git merge --ff-only FETCH_HEAD &&
  git log -1 --oneline
```

After the update succeeds, start the same mock practice database.

```bash
export PATH="$(brew --prefix node@24)/bin:$PATH"
POCKET_PREVIEW_LIVE_EVALUATION=false \
  POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
```

Open the printed URL and select Administrator. Your previous knowledge imports, revisions and approvals stay in this workspace. If you want the **new** two-record supplement, unzip the private handoff into `~/Downloads`. Use the original practice import command in a second Terminal, substituting `brand-intelligence-supplement-2026-12-01.json` for the previous manifest. Review the two dry-run keys, then rerun with `--apply`. No reimport of the 19-record manifest is required. [Exact practice importer command](BRAND_INTELLIGENCE.md#mac-practice-setup-for-december-2)

### Original checkout and isolated live evaluation

After stopping practice, switch the original checkout to the same candidate without changing its local branch pointer. This also works if the feature branch is already checked out in your linked Brand worktree.

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant" &&
  test -s .tmp/live-evaluation/postgres/PG_VERSION &&
  test -z "$(git status --porcelain --untracked-files=no)" &&
  git fetch origin feat/brand-intelligence &&
  git switch --detach FETCH_HEAD &&
  git log -1 --oneline
```

After the update succeeds, use the existing authorization prompt. It reads the key without echoing it and opens the existing evaluation directory.

```bash
export PATH="$(brew --prefix node@24)/bin:$PATH"
test -s .tmp/live-evaluation/postgres/PG_VERSION && bash -c '
  read -r -s -p "Authorized Anthropic key: " ANTHROPIC_API_KEY
  printf "\n"
  test -n "$ANTHROPIC_API_KEY" || exit 1
  export ANTHROPIC_API_KEY
  export POCKET_PREVIEW_LIVE_EVALUATION=true AI_EVALUATION_MAX_CALLS=100 AI_MONTHLY_BUDGET_USD=10
  export AI_LIVE_PHOTO_ADVICE=false AI_LIVE_FEED_REVIEW=false AI_LIVE_REFERENCE_IMAGES=false
  POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
'
```

Verify **Live Claude evaluation is active** and inspect the current allowance and holds in **Performance Insights → AI operating costs** before sending. The launchers reuse installed dependencies when available. If you return to an earlier source checkpoint after applying migration 041, first check compatibility and keep the migrated database intact. [Local evaluation and holds](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

## Focused manual acceptance for December 2

In practice, open Brand Studio on desktop and phone. Filter a record, open it, inspect exact version and source, and propose a revision. Try one setup answer, save for later, resume, then save the proposal. In Advisor, share a fictional change, edit it, choose an existing record, and confirm Save. Attach a fictional current-hours file and ask for individual changes with exact source locations. Confirm that unshared or unapproved material does not enter ordinary retrieval.

After the owner confirms remaining evaluation allowance, retest only BI-08A, BI-08B, BI-08C and BI-08E as four separate explicit text submissions. Use the original prompts and permitted fixture inputs. Record provider stop reason and actual output-token usage, then check that private events appears in A, all captions and usable CTAs appear in B, all four actionable weeks appear in C, and the conditional warning precedes the complete holiday draft in E. Open sources, copy one reply and refresh its conversation. Recheck that cited and consulted records are distinct. BI-08D stays accepted unless a photo-specific regression appears.

Only the owner can approve merging after targeted acceptance. Hosted staging, cross-user notification and synchronization, client access and training remain separate work for the December 8 target, with December 10 as the latest target.
