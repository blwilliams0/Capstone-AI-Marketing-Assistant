# Preview The Pocket Marketing Studio

Use the Capstone rehearsal guide for the current candidate’s exact Mac commands, preflight, restart and fallback. [Capstone rehearsal](DEMO_SCRIPT.md)

## In Codex Cloud

Open **New tab (+) → Desktop** in the right panel if your Codex client offers it. Inside the Cloud desktop, switch to Chrome and open `http://127.0.0.1:5173`. If the Studio tab is already open, use it directly. Select **Take over** if that control appears. The address refers to the Cloud computer. The launcher must be running in that same environment.

The preview is a private practice workspace. It uses a dedicated local PostgreSQL cluster, four practice roles, local photo files and simulated AI replies.

## On a Mac

1. Install [Homebrew](https://brew.sh/) if needed. Follow its terminal instructions for adding Homebrew to your PATH.
2. Open Terminal and install the prerequisites.

   ```bash
   brew install node@24 postgresql@17
   export PATH="$(brew --prefix node@24)/bin:$PATH"
   node --version
   ```

3. For a first-time installation, clone the team repository after [PR #8](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/pull/8) merges. Use your normal GitHub access. For an existing clone use the [update procedure](#update-an-existing-mac-checkout), especially when it contains the live evaluation data.

   ```bash
   git clone https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant.git
   cd Capstone-AI-Marketing-Assistant
   git switch main
   npm ci
   ```

4. Start the preview. There is no need to run `brew services start` or enter any Supabase or Claude credentials.

   ```bash
   POCKET_PREVIEW_LIVE_EVALUATION=false \
     POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
   ```

5. In Safari or Chrome open **http://127.0.0.1:5173**. Leave Terminal open while testing. Press **Control-C** there to stop the web server, API and dedicated PostgreSQL cluster. Practice data persists in the ignored `.tmp/preview` directory. Repeat step 4 whenever you want to preview. If a port is busy, stop your other development server first.

## Try a complete practice flow

- Choose **contributor** to create content. Open **Overview → Create content** for mock drafting, or use **Content → Write one yourself** for a manual draft. Use fictional details.
- Choose a JPEG, PNG or WebP from Media Library or your device while writing a manual post. Save the draft with the photo, then submit it for review.
- Sign out and choose **approver**. Open **Approvals**, review and approve the draft, then open **Ready to Post**. Keep the exercise inside the preview.
- Switch back to contributor and replace the photo. The draft requires a new approval, and old versions retain their original photo.
- In **AI Advisor**, send a question, open it from recent history, and try **Draft content from this question**. Responses are explicitly simulated.
- Choose **viewer** to see the restricted navigation. On a narrow screen open **Menu** and press Escape to close it.

Invitations and real provider responses require their respective real services. Use the practice roles and fictional or authorized assets for preview exercises.

## Update an existing Mac checkout

After PR #8 merges, stop the running preview with **Control-C**. Use the original repository that contains your evaluation data even if it is currently detached at `eabaf6c`. Run these commands in Terminal:

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant" &&
  git status --short &&
  test -z "$(git status --porcelain --untracked-files=no)" &&
  test -s .tmp/live-evaluation/postgres/PG_VERSION &&
  git fetch origin refs/heads/main:refs/remotes/origin/main &&
  git merge-base --is-ancestor eabaf6c origin/main &&
  git diff --exit-code eabaf6c origin/main -- db/migrations &&
  git switch main &&
  git merge --ff-only origin/main &&
  git branch --show-current &&
  git log -1 --oneline
```

Check that the branch is `main` and compare the printed commit to PR #8's merge commit. Untracked `.DS_Store` metadata can stay in place. If the tracked-edit, database or migration check stops the update, keep the existing checkout and its data intact. The lockfile is unchanged from `eabaf6c`. Reuse a current Node 24 dependency install.

### Launch practice on main

```bash
export PATH="$(brew --prefix node@24)/bin:$PATH"
POCKET_PREVIEW_LIVE_EVALUATION=false \
  POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
```

Wait for the printed preview URL. Practice uses `.tmp/preview` and mock services. Use **Control-C** before starting a different preview on the same ports.

Each deliberate practice sign-in offers the welcome again. Navigation and refresh preserve the current visit. Settings offers Replay or Resume. The demo uses the ordinary mock launcher above. The separate authorized evaluation below reopens the same local evaluation data after an update.

To supply the authorized logo, add a transparent-background PNG at `apps/web/public/brand/the-pocket-logo.png`. Visual Studio supports private uploads, edits, and local draft attachment. To download an edited photo, choose **Prepare PNG**, then **Download PNG**. Feed Planner orders draft visuals in this browser. It displays recorded posts separately and never modifies publication dates.

Phase 3's first launch applies migration 015. It keeps existing media and collections, and adds ten empty default albums per restaurant. Browse them from **At a Glance → Browse albums**. Open **Attach a photo** in the composer to select an authorized image or upload a private one. Confirm photo privacy before asking for a practice edit.

## Authorized live Claude evaluation

Ordinary preview still strips the Claude key and uses the existing practice data. Live evaluation requires explicit spending and credential authorization. Use fictional materials only. It uses a separate loopback-only database and media directory under `.tmp/live-evaluation`. It does not use shared Supabase or the ordinary preview's media.

1. Obtain an authorized Anthropic API credential assigned to the evaluation. Keep it in your password manager, and use an approved provider-side spending limit if available.
2. Stop the ordinary preview with **Control-C**. In the original repository confirm `test -s .tmp/live-evaluation/postgres/PG_VERSION` succeeds before starting the existing evaluation. Run the following block from Bash or Zsh. A temporary Bash process reads the credential at a hidden prompt.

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

3. Use the printed loopback address, choose a role and open **AI Advisor**. Check that it says **Live Claude evaluation is active** before submitting fictional text. The launcher reopens the existing `.tmp/live-evaluation` database and media. The commands above select the permitted maxima for this evaluation. Lower values remain configurable through the same variables. The ceiling is cumulative. If 50 calls are already recorded, the counter continues at 50 of 100 and new dispatches still require sufficient unreserved budget. If an Administrator previously saved a lower monthly limit in **Performance Insights → AI operating costs**, that value still applies until an Administrator saves a new one.

   Before submitting, sign in as the mock Administrator and inspect **Performance Insights → AI operating costs**. Compare recorded evaluation calls and the configured cap, known estimates, held amounts, unknown costs and available allowance. Each new evaluation request reserves an estimate from the prepared input and capped output. Check the Anthropic Console credit balance, invoice and provider-side limit separately without sharing credentials. Known usage settles against the estimate. Unknown charges remain held in evaluation mode across month boundaries. Closing the tab or cancelling a request does not cancel a dispatched provider request.
4. For authorized subject-photo tests, change `AI_LIVE_PHOTO_ADVICE=false` to `AI_LIVE_PHOTO_ADVICE=true` in the launch commands. For authorized reference comparisons, also set `AI_LIVE_REFERENCE_IMAGES=true`. In Brand Studio approve an eligible on-brand photo version and have the image owner explicitly allow that version for live evaluation. Current team sharing remains required. Confirm photo privacy before each edit request.
5. To stop, press **Control-C**. The temporary Bash process exits and its newly entered key is discarded. Restart from the explicit practice command above to see simulated replies.

Do not put the credential in the repository, app interface or chat. These instructions were reviewed against the code and exercised with test providers. No paid request was sent.

### Open the recovery checkpoint

Stop the preview and verify that your tracked working tree is clean. Fetch the annotated source baseline and compare migrations before switching in the original checkout:

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant" &&
  test -z "$(git status --porcelain --untracked-files=no)" &&
  git fetch origin tag integration-baseline-2026-11-30 &&
  git diff --exit-code HEAD integration-baseline-2026-11-30 -- db/migrations &&
  git switch --detach integration-baseline-2026-11-30 &&
  git log -1 --oneline
```

Use the same launcher and data directories. Return with `git switch main`. Stop if the database has been upgraded beyond the checkpoint's migrations and verify compatibility first.

### Inspect unsettled evaluation reservations

Run this from the repository in a second terminal with the isolated evaluation running on your Mac. It checks the database directory before querying and outputs only reservation metadata. Migration 035 adds the failure reason for new calls. For older holds, compare the UTC timestamps and task with retained local request logs and Anthropic’s usage records. Keep any amount with an unverified outcome reserved.

```bash
pocket_eval_psql="$(brew --prefix postgresql@17)/bin/psql"
pocket_eval_url='postgresql://pocket_preview@127.0.0.1:55437/postgres'
if [ "$("$pocket_eval_psql" "$pocket_eval_url" -XAtc 'SHOW data_directory')" = "$(pwd -P)/.tmp/live-evaluation/postgres" ]; then
  "$pocket_eval_psql" "$pocket_eval_url" -X <<'SQL'
BEGIN READ ONLY;
SELECT id, task, reserved_usd, started_at AT TIME ZONE 'UTC' AS started_utc,
       finished_at AT TIME ZONE 'UTC' AS finished_utc, failure_reason
FROM ai_spend_reservations
WHERE actual_usd IS NULL
ORDER BY started_at;
ROLLBACK;
SQL
else
  printf '%s\n' 'Start this checkout’s isolated live evaluation before inspecting its reservations.'
fi
```

## Phase 4A document preview

After updating the feature branch, run `npm ci` once from the repository root. The lockfile changed. Start the usual preview. Migration 019 upgrades the existing local database without clearing conversation history. In At a Glance, choose **+ → Upload documents**, select up to three fictional PDF, DOCX, XLSX, TXT or CSV files, confirm privacy and send a question. Reopen the conversation and use **Conversation documents** to preview, remove or delete an extract. The separate photo picker remains available.

### Phase 4B practice workflow

Start a thread from At a Glance. In Advisor, attach up to three photos one at a time from the picker and confirm privacy. Send a comparison, then choose **Preview recommended edit in Visual Studio**. In the editor, confirm image privacy, ask for “a little less warm,” and preview the suggested adjustments. Save an edited copy explicitly, then use **Return to conversation** and **Reopen edited copy**. Reload the thread or editor to check restoration. The mock provider selects the first photo solely to exercise the handoff.

For an authorized live run, `AI_LIVE_PHOTO_ADVICE=true` enables subject review from the Advisor composer and photo editing. `AI_LIVE_REFERENCE_IMAGES=true` additionally permits eligible approved reference bytes with exact-version owner consent and current team sharing. Use the isolated launcher with a finite call allowance, an approved budget, preconfigured local credentials, and fictional data. Estimated per-tenant dollars are not a provider billing cap. A click to cancel stops waiting in the browser. A provider request already in progress can still finish and count toward usage.

The API allows up to two simultaneous provider calls per account and eight per restaurant in one API process. The isolated live allowance is reserved in PostgreSQL before each provider call.

### Phase 4C.1 fictional Instagram

In the usual practice launcher, sign in as **Administrator**, open **Feed Preview**, and choose **Connect fictional Instagram**. Confirm in the fictional authorization screen and return to Feed Preview. Select **Refresh feed** to show the photo, carousel representative cover and Reel thumbnail. A fourth fixture illustrates an unavailable thumbnail. Use **Practice scenario** to simulate a rate limit or expiration. Reconnect, refresh and reload to check persistence. The launcher saves a separate local practice encryption key with the practice database. A contributor can see current previews and the connection status. [Official integration setup after approval](INSTAGRAM_SETUP.md)

### Phase 4C.2 standalone Feed Planner

Open **Feed Planner** in the isolated practice launch. An administrator can choose **Edit existing feed**, select several library photos or upload up to 12 files at once, and save their order. Existing-feed photos require a team album. The setup offers a separate action to share the selected photos you own. The baseline supports 36 tiles. Private layouts support 24 additional tiles.

Add planned photos, use drag-and-drop or the arrow buttons in a photo's disclosure, and save a named arrangement. **Save a private copy** makes an alternative without changing the source layout. Open a planned photo in Visual Studio, save an edited copy, and use **Return to Feed Planner**. In the planned photo's disclosure choose **Replace with edited copy** and save the arrangement. If the named layout has unsaved changes, save it before navigating to the editor. Management can record a manual publication with **Mark as published**.

In **Evaluate feed**, provide a question and confirm privacy. Review history is private. The panel identifies excluded grid positions and earlier arrangements. Use **Discuss this evaluation in Advisor** to start a thread or continue an eligible owned conversation. The optional fictional Instagram workflow lives under **Optional Instagram integration**.

Live feed evaluation requires `AI_LIVE_FEED_REVIEW=true` with the existing isolated Claude evaluation setup. `AI_LIVE_REFERENCE_IMAGES=true` separately allows eligible approved reference bytes with owner consent. The default preview uses fictional providers.

### Phase 4E practice walkthrough

Migrations 027–029 apply when the isolated launcher starts. The existing lockfile works. The mock workspace adds a fictional publication, verified business examples and a management-only revenue example. These fixtures are skipped by the separate isolated live evaluation launcher.

Open **Performance Insights** as Administrator. Compare Current and Previous month, enter one measured zero and one unavailable value, correct a result, verify its latest revision and open Revision history. Export the brand reference and activity report, then choose **Discuss performance with Advisor**. In the AI operating costs section, set the practice budget to zero, reload, and try an Advisor request. Manual tools remain available. Restore the previous budget before leaving the practice environment. Compare Contributor and Viewer permissions.

#### Generic aggregate exchange format

Use the CSV export headers as the exchange template. For example:

```csv
metric,kind,value,status,unit,from,through,channel,audience,source,owner,collected_on,coverage,revision
event_inquiries,actual,0,measured,count,2026-10-01,2026-10-31,all,all,event_summary,events,2026-11-01,complete,1
hotel_referrals,actual,,unknown,count,2026-10-01,2026-10-31,all,all,referral_log,hospitality,2026-11-01,partial,1
```

Use manual aggregate entry for intake. CSV import and vendor adapters remain outside this checkpoint. Keep source files at the restaurant and record only aggregate results.

## Phase 4F.1 update

Run `npm ci` after pulling because the lockfile adds the Markdown renderer and table support. Use separate development and evaluation workspaces. Relaunch the preview so migrations 030–031 apply. Test combined attachments in Advisor with fictional files and separate photo and document consent. See the [clean initialization guide](CLEAN_CLIENT_INITIALIZATION.md) for client setup and staging gates.

## Phase 4F.3 practice update

In Terminal, open your existing clone, stop a running preview with Control-C, then update and restart:

```bash
git switch feat/marketing-studio
git pull --ff-only origin feat/marketing-studio
POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
```

Use the PostgreSQL installation you already configured if it differs from Homebrew PostgreSQL 17. This phase does not change the lockfile. Run `npm ci` only if dependencies are missing or your previous update requires it. Open `http://127.0.0.1:5173` on the same Mac after the script says the preview is ready. The script applies the planning migrations to the existing practice database and starts the mock email worker alongside the API and web app. The separate evaluation database stays separate. See the [employee walkthrough](EMPLOYEE_GUIDE.md) and [administrator guide](ADMINISTRATOR_GUIDE.md).
