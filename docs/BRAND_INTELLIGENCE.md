# Brand Intelligence

The December 2 consultation addendum is prepared as a separate private proposal manifest. The release plan includes the confirmed terminology and the permission workflow for all 46 held reference catalog entries. [V1 knowledge onboarding](V1_RELEASE.md#private-organizational-onboarding)

The December 2 candidate adds a compact library, guided setup and in-conversation proposals. Use the existing-checkout commands if you have already imported the original package. [Remediation and updated Mac instructions](BRAND_REMEDIATION.md)

The revised November 30 package is the working source for this rollout. The private handoff contains a curated JSON manifest, Advisor prompts, and a separate reviewer rubric. Keep it outside the repository. Earlier research and client-facing drafts remain historical evidence. Use the existing Brand Studio approval process for anything the assistant should treat as organizational knowledge.

## What goes where

| Revised source | Implementation |
| --- | --- |
| Master Brand Knowledge Base and revision notes | Small fact and scope proposals. The latest owner corrections take precedence over the historical private-room closure, mixed restaurant and Inn scope, and geography assumptions. Individual dishes, prices and specials remain changeable. |
| Public Source Supplement | Dated contact, hours, history and source links. The conflicting award year, exact opening date, current wine stock and unverified operating details are withheld or listed for confirmation. |
| Identity and Creative Direction Bible, Creative Exclusions and Brand Guardrails | Proposed voice, editorial direction and exclusions. Style and palette references guide creative work after review. The application branding and navigation layout are preserved. |
| Visual Brand Lookbook V2 | Proposed photography direction. Intentional flash, grain, motion, monochrome and suitable poses can serve a story. Legibility, authenticity, privacy and permission still govern the use of the image. |
| Marketing and Content Playbook, Audience and Campaign Intelligence | Proposed content, channel, audience, private-event and measurement guidance. Visit history and residence are separate. Referrals remain relationship-based unless a specific arrangement is confirmed. |
| Governance and AI Instruction Manual, proposed system additions, Content Evaluation and Quality Standards | Provisional editorial and review guidance. The existing provider, consent, approval, source and spending controls remain in place. The prompt adds general rules for audience inference and explicitly shared working proposals. |
| Photography Library, asset manifest and 46 source photos | The import proposes an internal reference catalog with archive identifiers and file fingerprints. All 46 entries are on rights and consent hold. The binaries stay in authorized private custody. |
| Forty evaluation cases | Separate model inputs and reviewer expectations. The fixtures are synthetic. The formatter never calls a provider. |
| Ask Mike worksheet | A private management meeting aid. Retain the original separately. The worksheet and historical private research do not enter the import. |

Source dates, document fingerprints and an import key record where each proposal came from. Owner-confirmed corrections, dated public evidence, previously authorized guidance if documented, team proposals and unanswered questions remain distinguishable. The package does not establish new management approvals. Source-note prefixes describe evidence origin rather than approval status. The manifest suggests short review dates for volatile public hours, contact information and staffing. Review those dates with management.

## Working in Brand Studio

- Search within a knowledge category by title, text or source. Administrators can propose revised wording, approve the exact version, replace it, or retire the item. Open **Version history** to see the decisions and prior wording. Approval of a revision supersedes the previous version. Retired, expired and superseded guidance are excluded from new retrieval.
- Choose **Start marketing setup** in Brand Studio. The optional guide presents one topic at a time. Resume unfinished answers in the same browser. Submitted answers are ordinary strategy proposals that administrators can revise from any device. Personal preferences still control how one employee receives responses.
- In Advisor, use **Propose a restaurant update** to review and save wording in place. Pipa can also offer a draft based on a reported change. Explicitly share the wording you choose. The rest of the conversation remains private.
- In a pending brand rule or strategy, open **Explore with P.I.P.A.**, save the excerpt, and attach the text file in Advisor. Review the attachment consent and click **Send** explicitly when authorized. Advisor treats the excerpt as working evidence. Regular retrieval still uses only current approved records.
- **Brand interview records** are available at the bottom of Brand Studio to roles with interview access. Existing records, permissions, routes and knowledge dependencies are retained.

## Storage and repeatable import

Use the existing private Supabase Postgres schema in hosted operation. Knowledge items, immutable versions, indexed sections, approval decisions and source provenance persist there across accounts, devices and application releases. Import markers live in the existing append-only audit stream. The same schema runs on disposable PostgreSQL with local media during verification. Eligible restaurant images continue to use the application’s established private photo storage and Visual Standards workflow. Raw research is archived privately, separately from the curated records.

The importer validates a curated manifest, requires an explicitly selected workspace and active administrator, and previews changes by default. Every write creates a proposal through the existing service. Reusing a package ID and record key makes unchanged rows a no-op. A changed registered record or a title collision is flagged for manual review. Make the intended change through Brand Studio so it has its own version and approval. Retirement also survives a rerun. Do not assign new keys just to force a replacement. The data-directory check distinguishes the practice cluster from evaluation when they use the same local port.

For a future authorized hosted import, use the same private manifest against the approved Supabase Postgres database with a verified TLS connection. Verify the workspace UUID, active administrator and migration ledger. Back up Postgres and applicable private storage, rehearse on an isolated restore, and keep original documents in authorized private storage. With an authorized server-side `DATABASE_URL` set securely, run the local command below without the local-directory argument and with `--authorized-hosted`. The URL must use `sslmode=verify-full`. Dry-run first and compare the keys with the classifications in the private manifest. Then repeat with `--apply`. Review and approve individual versions in Brand Studio.

For a photo, confirm provenance, channel rights, permitted use and individual permissions before making it available in the workspace. Document dated verbal permission and its scope in the authorized private source record. Honor individual opt-outs even if the photographer cleared the photo. A reference that is cleared only for internal inspiration stays out of the publication workflow. Use the established private photo and Visual Standards workflows for eligible references. External AI transmission still requires separate opt-in for the exact eligible version. Public availability grants neither permission.

## Mac practice setup for December 2

Press **Control-C** in any preview. If Node 24 or PostgreSQL 17 is missing, install it with `brew install node@24 postgresql@17`. Extract the private handoff and put `brand-package-revised-2026-11-30.json` in `~/Downloads` outside both checkouts. Start in the original repository and create a separate worktree for practice.

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant" &&
  git fetch origin refs/heads/feat/brand-intelligence:refs/remotes/origin/feat/brand-intelligence &&
  git worktree add --track -b feat/brand-intelligence ../Capstone-AI-Marketing-Assistant-Brand origin/feat/brand-intelligence &&
  cd ../Capstone-AI-Marketing-Assistant-Brand

export PATH="$(brew --prefix node@24)/bin:$PATH"
git log -1 --oneline
POCKET_PREVIEW_LIVE_EVALUATION=false \
  POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
```

Leave the launcher running. In a **second Terminal**, select the same checkout and run the dry run against its practice cluster.

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant-Brand"
export PATH="$(brew --prefix node@24)/bin:$PATH"
export DATABASE_URL='postgresql://pocket_preview@127.0.0.1:55437/postgres'
npm run import-brand-package -w @the-pocket/api -- \
  --manifest "$HOME/Downloads/brand-package-revised-2026-11-30.json" \
  --workspace 00000000-0000-0000-0000-00000000d3a0 \
  --as-email mock-admin@example.invalid \
  --expect-data-directory "$(pwd -P)/.tmp/preview/postgres"
```

Review the preview, then repeat it with `--apply`. A third run should show the same keys as already imported. Open the printed URL, typically `http://127.0.0.1:5173`, and choose Administrator. Use `git pull --ff-only` for later updates in this practice worktree. The original evaluation checkout, uploads and financial ledger stay where they are.

### Demonstration sequence

1. In mock practice, walk through the existing welcome, then open Brand Studio. Inspect the restaurant-scope, event and source proposals. Review a short record and explicitly approve it **in this local practice workspace**. Check Advisor's consulted sources before and after approval. Mock answers show evidence delivery but do not assess model quality.
2. Open an audience campaign proposal using **Explore with P.I.P.A.**. Attach its excerpt as working evidence. Check consent and the explicitly provisional wording. Verify that it never appears in ordinary answers as approved strategy.
3. Start marketing setup, answer one topic, and save and finish later. Resume and submit the proposal, then find it in Brand Studio. Propose and approve a revision, inspect history, then retire the item. Check that approved retrieval stops. Verify a Viewer cannot use the management actions.
4. Open Visual Studio and Feed Planner. Use separate fictional or already cleared restaurant photos. Explain why the inspiration archive is held. Keep the December 2 decisions in Brand Studio proposals.

For a separately authorized later live evaluation, use the existing evaluation launch workflow and only eligible inputs. Check the actual remaining ledger before each dispatch. The recorded 74 of 100 is historical. [Isolated evaluation launcher](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

To regenerate the evaluator files from the private archive, run `node scripts/acceptance/prepare-brand-cases.mjs prompts <path-to-cases.jsonl>` and use `rubric` in a separate run. Send only the prompt text in an authorized evaluation. Keep the rubric for scoring after the reply. Attachments named in a synthetic scenario need separately authorized fictional fixtures.
