# Pocket Marketing Studio release candidate

PR #8 carries the integrated application accepted at `eabaf6c5951842064d132db256b1671c880c00f9`. The final changes to the candidate record acceptance and launch procedures in documentation. The merge commit shown on PR #8 and the annotated `integration-baseline-2026-11-30` tag identify the resulting source baseline after post-merge verification. Original Studio PR #7 needs no separate merge because its head is already in the integration history. [PR #8](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/pull/8) · [Final owner acceptance](ACCEPTANCE_REMEDIATION.md#final-owner-acceptance) · [Mac update and recovery](STUDIO_PREVIEW.md#update-an-existing-mac-checkout)

Integration branch `integration/pocket-release-candidate` contains the original main baseline `c653f22b403bdbbdf719592ddc74083f91a3d364` and uses Studio `63b030e` as its authoritative application baseline. Studio was 88 commits ahead of the original main and zero behind on the verified remote. PRs #1–6 were already merged into that baseline. PR #7 was the open Studio draft. The initial working tree was clean and the requested integration branch name was available. PR #8 starts with integration checkpoint `c272329` and carries subsequent targeted stabilization. [Findings and manual retests](ACCEPTANCE_REMEDIATION.md#final-release-stabilization)

## Repository inventory and decisions

| Branch | Original tip | Ownership and disposition |
| --- | --- | --- |
| `main` | `c653f22b403bdbbdf719592ddc74083f91a3d364` | Team baseline. Includes the earlier approvals, private photos, calendar, in-app reminders, interviews and transcripts. |
| `feat/marketing-studio` | `63b030e1e124fe4aafd0fd0d4127733feb462ca9` | Jaynie London. 88 commits beyond the baseline. Integrated first, including the approved P.I.P.A. identity, Advisor, Visual Studio, Feed Planner, planning, performance, onboarding, content and administrative controls. |
| `ask-bold-text` | `967418e32251a7cb7e65176f0f595caaf10de2ae` | Blake Williams. Superseded by Studio's safe Markdown. Blake confirmed that the older implementation can be skipped. An earlier provisional merge was reverted, and the original branch remains available. |
| `deploy-render` | `95d4f3a7c8ace21d63c20e012b5da54964a41db4` | Blake Williams. The proposal is adapted into a three-service staging template, explicit proxy addresses and deployment guidance. It retains Studio's API startup and the existing worker. |
| `interview-transcripts` | `2e9b3caf7fa9dfa709fd94d193dbc736a55925fa` | Blake Williams. Already merged through PRs #4–6. The baseline includes fictional transcripts, consent, verified-quote proposals, and private photo storage. |
| `m4-interviews-calendar-photos` | `f31b06d9db8a779a37bd07223f87384aec1e6742` | Blake Williams. Already merged through PR #3, including calendar, photo guide, reminders, and approval-linked photos. |
| `stage1-remediation` | `8e49190daefd03713d43d5ee9bb7bce1ea94114a` | Blake Williams. Already merged through PR #1. PR #2's approval work is also an ancestor of the baseline. |
| `review/pipa-orb` | `dcb5d333cb645d0ef93441c288a6baa68cdcad25` | Approved candidate. Studio already contains this exact commit. Historical portrait experiments remain recoverable from the existing archive tags. |

Studio and Blake's two branches share the exact current main commit as their merge base. The initial candidate recorded Studio in merge `6cf9079`. A provisional merge `a0c0c70` encountered conflicts in Advisor imports and conversation rendering. When Blake confirmed the branch was superseded, `fbad260` removed its app changes with a forward commit. At integration checkpoint `c272329`, the full web source matched Studio `63b030e`. Stabilization subsequently corrects Advisor navigation and photo and grounding behavior. The Render adaptation cites the original checkpoint and carries it into the current API and worker architecture.

The local `work` branch also pointed at main, and the approved orb review was in another worktree. Local recovery refs are under `refs/checkpoints/pocket-release-20261130/`. The pre-integration Git bundle was verified with all eight tip refs and archive tags `archive/pipa-character-e94295f` and `archive/pipa-layered-5a6d789`. The original branches and pull requests remain available for review.

## Main merge checks

GitHub reported the original main as unprotected, with no repository rulesets. The accepted candidate had no pending check runs or status contexts, and the repository supports merge commits. The final acceptance diff from `eabaf6c` is documentation only. The source trees have no GitHub Actions or deployment scripts that run on a push to main. GitHub Pages was disabled. All three proposed Render services reference the integration branch with automatic deployment disabled. External hosting dashboards and private hooks were outside this repository check, and the project records hosting as a future, separately authorized task. [Verification log](TEST_LOG.md#november-30-2026-final-integration-gate) · [Deployment proposal](DEPLOYMENT.md)

## Conflict-resolution register

| File or functionality | Original behavior on each branch | Retained implementation | Other contribution accommodated | Employee-visible effect | Verification | Decision requiring approval |
| --- | --- | --- | --- | --- | --- | --- |
| Advisor and Markdown | Studio formats answers and retains plain source quotes, conversation history, attachments, consent and progressive reveal. Blake's earlier page adds light bold and heading formatting. | Exact Studio Advisor, source presentation and Markdown renderer. | The intended answer formatting is already present. The historical provisional merge was reverted after Blake confirmed the branch was superseded. | Studio behavior carries forward. | Web tree comparison and a real renderer check of bold, headings, filtered link targets and images. Chromium also checked source quotes, conversation continuity and private chat access. | Release acceptance. |
| Prompts, SDK schemas, provider settings, spending, role capabilities, and workflows | Studio contains the approved implementation. The non-Studio candidates forked before those additions. | Authoritative Studio checkpoint `63b030e`. | Main's feature history was already included. Hosted startup gains only explicit proxy policy. | Established intelligence, design and workflows carry forward. | Verified matching web, artwork, shared, DB, worker and migration trees. Inspected the API startup, validation and IP-limiter changes. Re-ran SDK, permission and browser checks. | Release acceptance. |
| Render blueprint and proxy setting | Studio preserves its API and worker with separate environments. Blake's proposal targets `main`, omits the worker, trusts one hop and proposes a budget. | Current Studio entry point and safeguards. | Adapted the blueprint into an allowlisted staging web/API plus paid worker. The API accepts explicit verified IPs or CIDRs. | Preview keeps proxy trust disabled. Hosted trust is disabled until an operator verifies the ingress. | Compared official Render topology and plan documentation, validated the template against Render's published schema, tested IP handling and verified worker delivery. | Approve hosting and cost, validate the actual Render environment and ingress before enabling trust or deploying. |
| Database and shared configuration | Studio includes migrations 001–040. The other branches use the already-merged 001–010 baseline. | Existing migration files, schema contracts, privileges and lockfile. | The 010-to-040 upgrade tested preserved proposal status, source records and other existing data. | Existing data and approval relationships carry forward. | Fresh and both upgrade paths used PostgreSQL 17. RLS, browser-role grants, ledger records and idempotence were checked. | Verify the actual shared ledger and tested backups before separately authorizing an upgrade. |
| Sign-in, invitation and administrator access | The team baseline uses Supabase identities and restaurant memberships. Studio adds simulated local roles, explicit evaluation limits and account-scoped production onboarding. | Both auth modes and their existing boundaries within Studio. | The original invitation and verified token flow stay in the hosted application. Local launchers keep their dedicated role picker and database. | Local access and individual hosted access carry forward. | Reviewed both paths and tested an individual administrator invitation and membership activation with a signed test token. Checked mock-auth rejection and the production bundle. | Authorize real staging invitations and the official client roster separately. |
| Windows PostgreSQL startup | The Unix launcher sends `-k ''`. Blake reports that native Windows `pg_ctl` cannot use it. | Same ports, existing data paths, Unix option, and cleanup. | Native Windows Bash uses `-c unix_socket_directories=` and recognizes PostgreSQL `.exe` binaries. Linux and WSL use the Unix option. | The native Windows launch command no longer needs to forward a separately quoted empty argument. | Shell contract tests for Darwin, Linux and simulated Git Bash, plus a PostgreSQL 17.11 check of the Windows-style option on Linux. | Blake's Windows execution remains acceptance. |

## Schema, environment and provider contracts

The release candidate uses the exact Studio migration files 001–040. Main and the other team tips have 001–010 and no competing sequence. Blake reports that the shared development project is at 010. Actual shared migration state, backups, and client research were outside this verification.

Fresh PostgreSQL 17 applied all 40 files. A baseline beginning at 010 applied 011–040 and preserved 16 populated tables, including users, memberships, pending knowledge proposals and source records, content, approvals, media fingerprints, publication records, chats, usage, notifications and audit. A baseline beginning at Studio 040 applied zero and preserved 21 populated tables, including a private derivative, onboarding, a $10 budget, 50 evaluation calls and an unsettled reservation. Each second run applied zero. RLS and direct table, function and sequence grants were checked for the two Supabase browser roles.

The Studio lockfile, provider and API contracts, auth capabilities, worker jobs, PWA and assets carry forward. Configuration changes are the protected Render proposal, verified-proxy option, and platform-specific local launcher handling. [Deployment proposal and ingress procedure](DEPLOYMENT.md) · [Verification results](TEST_LOG.md#november-30-2026-controlled-release-candidate)

Before a future shared upgrade, verify its actual ledger, take a supported database backup and associated private storage backup, test restoration, rehearse 011–040 on the isolated restore and obtain authorization for the actual upgrade. Blake reports the intentionally untracked private interview and three executive summaries were loaded as development proposals. Retain their status and provenance. For later production initialization, have management review which material is approved to transfer, record the source and verification dates, and import only authorized material into the clean client workspace through the normal versioned knowledge workflow. Keep the private raw files and any export in approved storage.

The isolated evaluation ceiling is 100 cumulative calls with a maximum $10 application allowance. Each request reserves its actual bounded input and output allowance. Current limits are 2,400 for Advisor structured photos, 1,800 for ordinary isolated conversation, 2,400 for ordinary Strategy, and 3,600 for mixed photo/document evidence, Strategy with a selected performance window and numbered multi-part requests. Studio photo review retains 2,350, relative editing 2,000 and Feed Planner 1,800. Photo review effort is low. Ordinary answers use medium effort, and Strategy with a selected performance window uses low effort. Prior spending, holds and explicit retry behavior carry forward.

## Historical candidate acceptance setup

Use the [merged main instructions](STUDIO_PREVIEW.md#update-an-existing-mac-checkout) after PR #8 merges. The commands below preserve the distinct candidate checkout used during acceptance.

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

1. Blake reports that Jaynie's existing invitation is still active. Once staging is authorized, ask its operator to verify the invitation is still valid, belongs to the intended Supabase project and redirects to the approved staging URL. Use that invitation first if it matches. An invitation from a different Supabase project cannot sign into staging. When a replacement or a separate staging invitation is needed, an authorized administrator uses **Staff Management → Invite someone**, enters the individual email and name, chooses **Admin**, and clicks **Send invitation**. If staging has no application administrator yet, its authorized operator uses the documented bootstrap flow for an initial staging-owner account.
2. Open the invitation sent to your email and check it opens the approved staging URL. Under **Choose your password**, enter and confirm a password of at least 12 characters. Select **Save password**. Sign in with your email and your new password if prompted. To verify independent sign-in, sign out and sign in again from the staging sign-in screen.
3. In **Staff Management → People with access**, check your own row for **Admin** and **Active**, then verify the **Invite someone** form appears. Confirm access to **Brand Studio** and **Performance Insights**. The server gets your capabilities from your verified restaurant membership.
4. For an expired invitation, use the staging sign-in screen's **Forgot your password, or your invitation link stopped working?** then **Email me a sign-in link** with the same email. A staging operator can verify invite delivery and allowed redirects if the link still fails. Keep individual credentials private.

The staging operator will use `NODE_ENV=production` and `AUTH_MODE=supabase`, and set Supabase Auth's Site URL and permitted redirect to the approved staging web origin, the same origin the server uses for invitations. The web build uses the staging project's public Auth configuration. The server credential for invitations stays server-side. Platform dashboard access and application membership are separate. Delivery and redirects need staging verification with real individual accounts after authorization. [Client initialization and recovery](CLEAN_CLIENT_INITIALIZATION.md#individual-administrator-invitation)

### Official workspace and handoff

The Pocket management designates and controls the initial owner administrator and approves the administrator roster. Once the official workspace is authorized and initialized, its administrator invites Deagan at his individual approved email with **Admin** for training and internal support. The same process applies to other individually approved administrators, including any authorized support accounts. Invite employees as Approver, Contributor or Viewer according to their duties. Each person sets their own password. Management verifies individual sign-ins, reviews support access, and retains an active management-controlled administrator. Staging and client workspace access are granted separately.

## Windows retest for Blake

Use **Git Bash** with Windows Node 24 and PostgreSQL 17. Check that `uname -s` starts with `MINGW`, `MSYS` or `CYGWIN`. For WSL, use Linux Node and PostgreSQL within WSL instead. The WSL launcher follows the Linux path.

From the existing Windows checkout, stop a running preview with **Control-C**. The following commands create a separate practice worktree for the release.

```bash
git fetch origin refs/heads/integration/pocket-release-candidate:refs/remotes/origin/integration/pocket-release-candidate
git worktree add --track -b integration/pocket-release-candidate ../Capstone-AI-Marketing-Assistant-RC origin/integration/pocket-release-candidate
cd ../Capstone-AI-Marketing-Assistant-RC
git log -1 --oneline
node --version
export POCKET_PREVIEW_PG_BIN='/c/Program Files/PostgreSQL/17/bin'
"$POCKET_PREVIEW_PG_BIN/pg_ctl.exe" --version
npm ci
POCKET_PREVIEW_LIVE_EVALUATION=false bash scripts/preview.sh
```

Use the actual PostgreSQL installation path if it differs. Open `http://127.0.0.1:5173`, select **Administrator**, sign out and select a different practice role. With the app running, a second Git Bash window can query the dedicated cluster:

```bash
'/c/Program Files/PostgreSQL/17/bin/psql.exe' -XAt postgresql://pocket_preview@127.0.0.1:55437/postgres -c "SELECT current_setting('listen_addresses'), length(current_setting('unix_socket_directories'));"
```

Expect `127.0.0.1|0`. Save a fictional draft, stop with **Control-C**, then confirm the preview processes stop. Relaunch to verify the draft persists. The launcher keeps the same ports and database and media paths. Native Windows uses a single `-c unix_socket_directories=` assignment. Unix and WSL retain `-k ''`. Local shell tests verified the selected arguments and shutdown logic, and Linux PostgreSQL verified the Windows-style assignment. Actual Windows execution remains pending. [PostgreSQL socket and listener settings](https://www.postgresql.org/docs/17/runtime-config-connection.html)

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

Keep client onboarding and training separate from integration acceptance. Review the protected staging proposal and approved costs with Blake. The worker remains continuous. Verify actual Render ingress, real auth redirects, private media, restore and rollback. Agree on production capacity and the client's operating budget separately from the isolated evaluation. Record Deagan's Administrator and trainer role, individual authorized support accounts, billing ownership, and client initialization. Interviews simplification, authoring improvements, cross-user synchronization and physical-device acceptance remain later tasks. [Deployment checklist](DEPLOYMENT.md) · [Client initialization](CLEAN_CLIENT_INITIALIZATION.md)
