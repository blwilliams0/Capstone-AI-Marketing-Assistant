# Pocket Marketing Studio release candidate

Integration branch `integration/pocket-release-candidate` starts at `c653f22b403bdbbdf719592ddc74083f91a3d364`. GitHub had seven existing PRs at inventory time. PRs #1–6 were already merged into the baseline. PR #7 was the open Studio draft. The initial working tree was clean and the requested integration branch name was available.

## Repository inventory and decisions

| Branch | Original tip | Ownership and disposition |
| --- | --- | --- |
| `main` | `c653f22b403bdbbdf719592ddc74083f91a3d364` | Team baseline. Includes the earlier approvals, private photos, calendar, in-app reminders, interviews and transcripts. |
| `feat/marketing-studio` | `63b030e1e124fe4aafd0fd0d4127733feb462ca9` | Jaynie London. 88 commits beyond the baseline. Integrated first, including the approved P.I.P.A. identity, Advisor, Visual Studio, Feed Planner, planning, performance, onboarding, content and administrative controls. |
| `ask-bold-text` | `967418e32251a7cb7e65176f0f595caaf10de2ae` | Blake Williams. One commit beyond the baseline. Integrated second. Studio already formats answers. The merge extends its existing safe Markdown renderer to bold and headings in approved-source quotations. Quotations retain provenance and display link text without active links. |
| `deploy-render` | `95d4f3a7c8ace21d63c20e012b5da54964a41db4` | Blake Williams. One commit beyond the baseline and retained as a hosting proposal. Its blueprint points at `main`, assumes a free sleeping API without a worker, and sets a one-hop proxy trust option and a proposed budget. Review the worker, proxy topology, budget, and staging ownership together before selecting a hosting plan. |
| `interview-transcripts` | `2e9b3caf7fa9dfa709fd94d193dbc736a55925fa` | Blake Williams. Already merged through PRs #4–6. The baseline includes fictional transcripts, consent, verified-quote proposals, and private photo storage. |
| `m4-interviews-calendar-photos` | `f31b06d9db8a779a37bd07223f87384aec1e6742` | Blake Williams. Already merged through PR #3, including calendar, photo guide, reminders, and approval-linked photos. |
| `stage1-remediation` | `8e49190daefd03713d43d5ee9bb7bce1ea94114a` | Blake Williams. Already merged through PR #1. PR #2's approval work is also an ancestor of the baseline. |
| `review/pipa-orb` | `dcb5d333cb645d0ef93441c288a6baa68cdcad25` | Approved candidate. Studio already contains this exact commit. Historical portrait experiments remain recoverable from the existing archive tags. |

Studio and both unmerged Blake branches share the exact current main commit as their merge base. The integration used two traceable merges, Studio in `6cf9079` and Blake's typography branch in `a0c0c70`. The only conflict was in Advisor imports and the conversation render block. The resolution retains Studio's conversation, composer, animation, and sources UI, and reuses its renderer for quotes. Blake's original renderer remains in his branch history.

The local `work` branch also pointed at main, and the approved orb review was in another worktree. Local recovery refs are under `refs/checkpoints/pocket-release-20261130/`. The pre-integration Git bundle was verified with all eight tip refs and archive tags `archive/pipa-character-e94295f` and `archive/pipa-layered-5a6d789`. The original branches and pull requests remain available for review.

## Conflict-resolution register

| File or functionality | Original behavior on each branch | Retained implementation | Other contribution accommodated | Employee-visible effect | Verification | Decision requiring approval |
| --- | --- | --- | --- | --- | --- | --- |
| `Assistant.tsx` conversation and answer rendering | Studio has formatted answers, history, live state, attachment staging, consent and progressive reveal. Blake's branch adds light formatting to the baseline question-and-answer page. | Studio's page and answer renderer. | The shared aim of formatted answers is already met by Studio. The merge adapts the separate quote feature inside the current source disclosure. | Conversation and answer behavior carry forward. | Inspected both conflict blocks and the resolved diff. Desktop and mobile smoke confirm sending, saved-render behavior and private chat access. | Release acceptance. |
| `ResponseMarkdown.tsx` and approved-source quotation | Studio displays source excerpts as plain text beside exact source IDs. Blake renders heading markers and bold in those excerpts. | Studio source selection, quote strings, source IDs and typography. | Reuse Studio's safe renderer with a quote-specific mode and the existing compact citation styling. Links stay as display text. | Approved-source excerpts show bold and headings. Body responses, source attribution and storage carry forward. | Desktop and mobile Chromium checked heading and strong markup, preserved link text, absence of active links or images, and viewport fit. | Release acceptance of the scoped enhancement. |
| Prompts, SDK schemas, provider settings, spending, role capabilities, and workflows | Studio contains the approved implementation. The non-Studio candidates forked before those additions. | Authoritative Studio checkpoint `63b030e`. | The integration incorporates the older team baseline through main's existing history. The formatting merge only touches two web source files. | Established intelligence, design and workflows carry forward. | Compared the whole candidate against `63b030e`. Runtime API sources, shared schemas, DB, worker, migrations, static artwork and PWA match. Reviewed the two runtime file diffs for semantic effects and exercised the SDK, permission and browser paths. | Release acceptance. |
| Render blueprint and proxy setting | Studio's hosting notes call for an API and worker with separate environments. Blake's proposal points at `main`, omits the worker, sets a one-hop trust option and proposes a budget. | Studio runtime and existing safeguards. | The proposal remains on `deploy-render` and in the recovery bundle for a later hosting review. | The candidate runs with the same preview configuration and standalone worker. | Reviewed all three proposal files, compared the candidate's worker and configuration, and tested worker delivery in isolated practice. | Approve the hosting architecture and budget separately before adopting the proposal. |
| Database and shared configuration | Studio includes migrations 001–040. The other branches use the already-merged 001–010 baseline. | Existing migration files, schema contracts, privileges and lockfile. | Earlier team history and original data are exercised by the 010-to-040 upgrade. | Existing data and approval relationships carry forward. | Fresh and both upgrade paths used PostgreSQL 17. RLS, browser-role grants, ledger records and idempotence were checked. | Confirm actual migration history in later hosted setup. |
| Sign-in, invitation and administrator access | The team baseline uses Supabase identities and restaurant memberships. Studio adds simulated local roles, explicit evaluation limits and account-scoped production onboarding. | Both auth modes and their existing boundaries within Studio. | The original invitation and verified token flow stay in the hosted application. Local launchers keep their dedicated role picker and database. | Local access and individual hosted access carry forward. | Reviewed both paths and tested an individual administrator invitation and membership activation with a signed test token. Checked mock-auth rejection and the production bundle. | Authorize real staging invitations and the official client roster separately. |

## Schema, environment and provider contracts

The release candidate uses the exact Studio migration files 001–040. Main and all other inspected team tips have 001–010 and no competing sequence. Repository history documents 001–010 as applied to the earlier shared development project. The integration checked migration files and disposable upgrades. Establish the actual hosted migration history during the later staging work.

Fresh PostgreSQL 17 applied all 40 files. A baseline beginning at 010 applied 011–040 and preserved 15 populated tables, including users, memberships, knowledge, content, approvals, media fingerprints, publication records, chats, usage, notifications and audit. A baseline beginning at Studio 040 applied zero and preserved 20 populated tables, including a private derivative, onboarding, a $10 budget, 50 evaluation calls and an unsettled reservation. Each second run applied zero. RLS and direct table, function and sequence grants were checked for the two Supabase browser roles.

The Studio lockfile, API contracts, auth and capabilities, worker jobs, isolated launcher, PWA, assets and hosted configuration are carried forward. The release changes no dependency or migration relative to Studio. The Render blueprint stays on its own branch.

The isolated evaluation ceiling is 100 cumulative calls with a maximum $10 application allowance. Each request reserves its actual bounded input and output allowance. Current limits are 2,400 for Advisor structured photos, 1,800 for ordinary isolated conversation, 2,400 for mixed attachment and Strategy turns, 2,350 for Studio photo review, 2,000 for relative editing and 1,800 for Feed Planner. Photo review effort is low. Ordinary answers use medium effort, and Strategy with a selected performance window uses low effort. Prior spending, holds and explicit retry behavior carry forward.

## Mac acceptance setup

Stop an existing preview with **Control-C** before opening a second preview. Both launchers use the same loopback ports. Use the separate checkout below for mock practice so its fixture data stays separate from the original checkout. The one-time commands start in the existing Mac repository.

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
git fetch origin refs/heads/integration/pocket-release-candidate:refs/remotes/origin/integration/pocket-release-candidate
git worktree add --track -b integration/pocket-release-candidate ../Capstone-AI-Marketing-Assistant-RC origin/integration/pocket-release-candidate
cd ../Capstone-AI-Marketing-Assistant-RC
export PATH="$(brew --prefix node@24)/bin:$PATH"
npm ci
git branch --show-current
git log -1 --oneline
POCKET_PREVIEW_LIVE_EVALUATION=false \
  POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
```

Open the printed loopback URL, normally `http://127.0.0.1:5173`. Choose a practice role. The release worktree creates its own `.tmp/preview` with mock AI and email. For later updates in that worktree, use `git pull --ff-only origin integration/pocket-release-candidate`. Run `npm ci` again if the lockfile changes. For prerequisites on a new Mac, install Homebrew's `node@24` and `postgresql@17`. [Studio preview setup](STUDIO_PREVIEW.md)

### Authorized live evaluation with the existing ledger

Use the original checkout, where the existing database and private media already reside under `.tmp/live-evaluation`. The release has the same migration history as Studio, so this checkout can reuse that database. A separate checkout starts with its own empty data directory. Keep the live ledger in its original location to carry forward the budget, call counter and held reservations.

With the practice launcher stopped, confirm `git status --short` is empty in the original checkout. Keep any local edits intact before switching. The release branch is already in use by the separate practice worktree, so use a detached checkout of the verified remote commit in the original checkout.

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
git fetch origin refs/heads/integration/pocket-release-candidate:refs/remotes/origin/integration/pocket-release-candidate
git switch --detach origin/integration/pocket-release-candidate
git log -1 --oneline
git diff --exit-code 63b030e HEAD -- db/migrations
test -s .tmp/live-evaluation/postgres/PG_VERSION && echo "Existing evaluation database found"
```

Continue when the migration diff is empty and the message confirms the database exists. If it is absent, stop and find the original checkout that contains the ledger. After a previous stale 50-call build, force the limited backend rebuild once and verify the compiled setting.

```bash
export PATH="$(brew --prefix node@24)/bin:$PATH"
npm run build -- --filter=@the-pocket/api --filter=@the-pocket/worker --concurrency=2 --force
grep -n 'AI_EVALUATION_MAX_CALLS:.*max(100)' apps/api/dist/config.js
```

Once that prints `max(100)`, start a temporary Bash shell for the authorized key.

```bash
bash
read -r -s -p "Authorized Anthropic key: " ANTHROPIC_API_KEY
printf '\n'
export ANTHROPIC_API_KEY
export POCKET_PREVIEW_LIVE_EVALUATION=true AI_EVALUATION_MAX_CALLS=100 AI_MONTHLY_BUDGET_USD=10
export AI_LIVE_PHOTO_ADVICE=true AI_LIVE_FEED_REVIEW=false AI_LIVE_REFERENCE_IMAGES=false
POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
```

Under the practice Administrator role, open **Performance Insights → AI operating costs**. Confirm the current recorded calls, 100-call maximum, $10 configured ceiling, any lower stored budget, settled estimates, held reservations and remaining allowance. Advisor displays its live evaluation status. The resulting live call can consume allowance only after explicit Send.

When finished, press **Control-C**, then run `unset ANTHROPIC_API_KEY` and `exit` to leave the temporary Bash shell. In the original checkout, `git switch feat/marketing-studio` returns to Studio. For another practice run, move back to `../Capstone-AI-Marketing-Assistant-RC`. [Evaluation ledger and reconciliation](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

## Individual administrator access

The local role picker offers **Administrator**, **Approver**, **Contributor** and **Viewer**. Use it in both launcher modes. Local practice and isolated evaluation use the simulated role and their own loopback database without a Supabase account. The Anthropic credential in the authorized evaluation block is only for the AI provider. Deliberate practice sign-in offers the welcome and guided tour again. The API denies mock auth in staging and production. The production web bundle contains the individual sign-in path.

### Hosted staging invitation and sign-in

1. Once staging is authorized and configured, have its authorized application administrator open the staging URL and sign into their own account. They open **Staff Management → Invite someone**, enter your name and individual email, choose **Admin**, and click **Send invitation**. If staging has no application administrator yet, its authorized operator first seeds a staging-owner application account using the documented bootstrap flow.
2. Open the invitation sent to your email and check it opens the approved staging URL. Under **Choose your password**, enter and confirm a password of at least 12 characters. Select **Save password**. Sign in with your email and your new password if prompted. To verify independent sign-in, sign out and sign in again from the staging sign-in screen.
3. In **Staff Management → People with access**, check your own row for **Admin** and **Active**, then verify the **Invite someone** form appears. Confirm access to **Brand Studio** and **Performance Insights**. The server gets your capabilities from your verified restaurant membership.
4. For an expired invitation, use the staging sign-in screen's **Forgot your password, or your invitation link stopped working?** then **Email me a sign-in link** with the same email. A staging operator can verify invite delivery and allowed redirects if the link still fails. Keep individual credentials private.

The staging operator will use `NODE_ENV=production` and `AUTH_MODE=supabase`, and set Supabase Auth's Site URL and permitted redirect to the approved staging web origin, the same origin the server uses for invitations. The web build uses the staging project's public Auth configuration. The server credential for invitations stays server-side. Platform dashboard access and application membership are separate. Delivery and redirects need staging verification with real individual accounts after authorization. [Client initialization and recovery](CLEAN_CLIENT_INITIALIZATION.md#individual-administrator-invitation)

### Official workspace and handoff

The Pocket management designates and controls the initial owner administrator and approves the administrator roster. Once the official workspace is authorized and initialized, its administrator invites Deagan at his individual approved email with **Admin** for training and internal support. The same process applies to other individually approved administrators, including any authorized support accounts. Invite employees as Approver, Contributor or Viewer according to their duties. Each person sets their own password. Management verifies individual sign-ins, reviews support access, and retains an active management-controlled administrator. Staging and client workspace access are granted separately.

## Acceptance order for the December 2 presentation

| Priority | Walkthrough | Accept when |
| --- | --- | --- |
| 1 | Practice sign-in, P.I.P.A. welcome and tour, At a Glance, Advisor, Calendar, Settings and sign-out | Navigation is role-appropriate, refresh keeps progress, deliberate practice sign-in offers the welcome, and saved views reopen. Check desktop and phone-width layouts. |
| 2 | Cross-role content lifecycle with a fictional photo and approved source | Contributor makes the first version with a private photo. Approver requests changes. Contributor saves a new version and resubmits. Approver reviews the new fingerprint and sees Ready to Post. A second draft can be withdrawn and archived without deleting its history. Keep publication records fictional. |
| 3 | Advisor reliability and live completion | In ordinary Conversation repeat 04C, then run 08 with the same fictional menu and photo. Confirm consent, approved-source formatting, status provenance, completed output and one ledger entry per explicit dispatch. If output truncates, stop to record the outcome before choosing whether to retry. |
| 4 | Visual Studio and Feed Planner | In 05 inspect all 12 dimensions and open the review in the editor. In 06 compare exact recipe fields, crop and unrelated adjustments. Verify derivative lineage, saved feed order and exclusions. Repeat live 07 only with authorization and remaining allowance. |
| 5 | Knowledge, interview, reminder and measurement workflows | Validate quote formatting and approved provenance, upload a fictional interview transcript with consent, and route resulting guidance through approval. Verify an assigned reminder under its recipient, a calendar date in Pacific time, and measured zero versus unknown in Performance. Verify Administrator and Viewer differences. |
| 6 | Failure and persistence | Navigate or reload with a draft, stage and retry a fictional attachment, switch away during a pending response, reopen an edited photo, and test reduced motion. Verify a failed upload never submits the composer and the same staged attachment can be recovered. |
| 7 | Hosted and physical-device acceptance | Use a separately authorized staging tenant and real Supabase Auth. Check invitations, recovery links and device sessions. Test Safari, native camera and PWA installation on devices, and verify worker delivery, safe proxy policy, and the backup/restore plan. |

The client presentation can use mock mode for the full workflow. For live demonstrations, use fictional material and inspect the actual allowance first. [Detailed live acceptance cases](ACCEPTANCE_REMEDIATION.md#next-authorized-retest)

## Later handoff

Keep client onboarding and training separate from integration acceptance. Review the Render proposal with Blake after choosing a hosted staging owner and architecture, including worker scheduling and reminder delivery on a sleeping host. Validate trusted proxy topology, real auth redirects, private media, restore and rollback. Agree on production capacity and the client's operating budget separately from the isolated evaluation. Record Deagan's Administrator and trainer role, individual authorized support accounts, billing ownership, and client initialization. Interviews simplification, authoring improvements, cross-user synchronization and physical-device acceptance remain later tasks. [Deployment checklist](DEPLOYMENT.md) · [Client initialization](CLEAN_CLIENT_INITIALIZATION.md)
