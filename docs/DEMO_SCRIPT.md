# Capstone rehearsal and demonstration

Use the existing Mac checkout and the commit published on [draft PR #9](https://github.com/blwilliams0/Capstone-AI-Marketing-Assistant/pull/9). Rehearse in your chosen mode with the same role, browser profile and checkout you will use on presentation day. Practice and isolated live evaluation keep separate databases and photo files. Saved content survives restarting either mode from the same checkout.

## Update and start on the Mac

1. Press **Control-C** in the terminal that started the preview and wait for the worker and PostgreSQL to stop. In that checkout, run the following commands. The update stops if there are tracked edits or the feature branch cannot fast-forward. Keep any local work and resolve that condition before updating. Run the Homebrew installation line only if Node 24 or PostgreSQL 17 is missing.

   ```bash
   cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
   git status --short
   test -z "$(git status --porcelain --untracked-files=no)" &&
     git fetch origin feat/brand-intelligence &&
     git switch feat/brand-intelligence &&
     git merge --ff-only origin/feat/brand-intelligence &&
     git log -1 --oneline
   # First setup only
   brew install node@24 postgresql@17
   export PATH="$(brew --prefix node@24)/bin:$PATH"
   node --version
   ```

   Compare the displayed SHA with the accepted candidate on the PR. Run `npm ci` during rehearsal if dependencies are absent or the lockfile changed. You can see lockfile changes with `git log -p -1 -- package-lock.json`. Allow time for the first API/worker build. Subsequent launches can reuse cached build artifacts.

2. To start **practice**, run this in Terminal 1 and leave it open. In Chrome on the same Mac open **http://127.0.0.1:5173** and select a practice role. The browser can reopen the same workspace on the same URL after restart.

   ```bash
   POCKET_PREVIEW_LIVE_EVALUATION=false \
     POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
   ```

3. In Terminal 2 run the read-only preflight. Replace `CANDIDATE_SHA` with the short or full commit SHA on the PR. Start without `--require-prepared` after first setup to see what content is missing. Use the strict flag on presentation day.

   ```bash
   cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
   export PATH="$(brew --prefix node@24)/bin:$PATH"
   node scripts/demo-preflight.mjs --expect CANDIDATE_SHA --role contributor --require-prepared
   ```

   Use `--role admin` if presenting as Administrator. Confirm the exact rehearsal images, layout, future calendar dates and draft titles in the browser. Counts can include older material. Keep the scan timestamp recent enough to observe a reminder at your planned due time. Practice email is simulated. The app checks the selected Mac port, current checkout, the worker and migration ledger, local sign-in roles, AI configuration and allowance, Brand Core and role-visible rehearsal content. This check reads local status and does not send an AI request.

### Separately authorized live evaluation

Stop practice first. The two modes share ports 5173, 5300 and 55437. Continue using the same checkout and the existing evaluation cluster. This command stops if the Mac’s existing evaluation database is missing. Use fictional or cleared non-sensitive test materials only, with the required external AI consent.

```bash
cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
export PATH="$(brew --prefix node@24)/bin:$PATH"
test -s .tmp/live-evaluation/postgres/PG_VERSION && bash -c '
  read -r -s -p "Authorized Anthropic key: " ANTHROPIC_API_KEY
  printf "\n"
  [ -n "$ANTHROPIC_API_KEY" ] || exit 1
  export ANTHROPIC_API_KEY
  export POCKET_PREVIEW_LIVE_EVALUATION=true AI_EVALUATION_MAX_CALLS=100 AI_MONTHLY_BUDGET_USD=10
  export AI_LIVE_PHOTO_ADVICE=true AI_LIVE_FEED_REVIEW=true AI_LIVE_REFERENCE_IMAGES=false
  POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
'
```

Run `node scripts/demo-preflight.mjs --evaluation --expect CANDIDATE_SHA --role contributor --require-prepared --require-live` in Terminal 2. Check **Performance Insights → AI operating costs** as the Administrator. The effective workspace budget can be lower than $10. A configured provider and positive balance do not guarantee valid credentials, sufficient Anthropic credits, available request-specific reservation capacity or consent. Prior recorded calls and unsettled holds carry forward. Capture any blocked condition locally and use practice or a completed example. [Owner live acceptance](CAPSTONE_LIVE_ACCEPTANCE.md) · [Evaluation ledger and troubleshooting](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

### Stop, restart or recover

- Use **Control-C** in Terminal 1. Wait for shutdown, then rerun the same command from the same checkout and mode. Keep `.tmp/preview` or `.tmp/live-evaluation` intact. An interrupted browser window can be reopened without restarting the server.
- If a port is occupied, run `lsof -nP -iTCP:5173 -iTCP:5300 -iTCP:55437 -sTCP:LISTEN`. Return to the terminal for the owning process and stop it there. If only your exact preview PostgreSQL instance is left, confirm the working directory and correct mode first. For practice run `"$(brew --prefix postgresql@17)/bin/pg_ctl" -D "$PWD/.tmp/preview/postgres" status`. If it identifies your running practice cluster, stop it using the same command with `stop -m fast` in place of `status`. For evaluation substitute `.tmp/live-evaluation/postgres`. Restart with the matching mode. If the port owner is unclear, leave it alone.
- If the API still reports a 50-call validation ceiling, compare `git log -1 --oneline` with the current candidate before troubleshooting credentials. From the candidate run `npm run build -- --filter=@the-pocket/api --filter=@the-pocket/worker --force` and rerun the launcher. A failed worker is reported by the launcher and preflight. Check its terminal output and restart, or demonstrate the calendar with previously prepared entries.
- For an offline rehearsal, install dependencies and launch practice once with network access. While the launcher is stopped, keep a private local backup of the matching whole `.tmp/preview` or `.tmp/live-evaluation` directory if permitted. This directory contains valuable private data. Reopen the same mode with its matching PostgreSQL version. The local development server and mock provider require no Anthropic or Supabase connectivity once dependencies are installed.
- If live AI stalls, switch the demonstration to an existing saved response with source chips, a saved photo derivative and a saved feed evaluation. Show the original versus edited photo and manually reorder the grid. If the application is unavailable, use rehearsed captures of the same paths or a short recording of the approved demo assets. Current developer evidence uses fictional mock fixtures.

## Prepare a realistic Feed Planner sequence

The owner selects and arranges the actual images. Prepare one nine-tile layout and a backup composition. Include a mix of food detail, people or service only where consent is recorded, a scene setter and flexible replacement tiles. Preserve the existing baseline when using one. Label demo-only images and test data locally. Keep all held images out of the live and presentation sets until cleared.

1. Sign in as the role that will present. Upload permitted files through **Media Library** and group them in an album. Name a draft grid `An Evening in Carmel · Capstone rehearsal`. Add photos, reorder them, replace one and save. Reload the browser and reopen the exact named layout. Check overall composition, the three-column reading order, the retained baseline and the replacement image.
2. Use an existing Calendar planning entry to associate the campaign and series with scheduled content. For example, title it `An Evening in Carmel · In the Pergola`. Put the layout name, selected tile/asset label, editorial series, intended date/Pacific time, audience and any verification gate in the notes. Use the entry’s related content selector for the actual saved draft. Repeat for featured rows or scheduled content. This gives a visible planning trail without adding a campaign taxonomy to each tile.
3. Pair potential moments rather than promising activity. **A Changing Table** can combine **From the Kitchen** and **Before Service**. **An Evening in Carmel** can use **In the Pergola** or **A Place in Carmel**. **Gather at The Pocket** can illustrate **Around the Table**. **Wine Dinner Campaigns** can use **By the Glass** when details are verified. **A Quieter Season** can use a quieter **A Place in Carmel** or **Before Service** sequence. The names are internal planning labels.
4. Prepare two corresponding drafts, one exact-version review example and a saved layout evaluation if authorized. Before evaluation, select the visible cleared images, review consent and give the review a specific question. Show how to retain, replace and reorder tiles as a creative decision. Direct publication and live Instagram synchronization are outside V1.

## Presentation order

| Segment | Demonstrate | Prepared fallback |
| --- | --- | --- |
| At a Glance, Welcome and Advisor | Open the approved P.I.P.A. introduction or tour. Ask one grounded question or reopen a rehearsed conversation. Open a source and show accepted knowledge versus a pending proposal. | Open the saved conversation and exact evidence version. |
| Visual Studio | Upload a cleared fictional food image, open Creative Photo Review, preview a guided adjustment, compare, undo or refine, save a derivative and prepare an export. | Compare a saved original/derivative, then manually adjust. Keep the saved review on hand. |
| Feed Planner and Calendar | Open the curated grid, swap a tile and save, open the linked planned content, then show one review insight or edit the layout manually. | Open the saved backup layout and show a saved evaluation or a planning screenshot. |
| Approval and measurement | Switch roles to show an exact-version approval and what a Viewer cannot change. Show a due local reminder and a verified KPI or the coverage state. | Open the recorded audit entry and a saved, labelled example. |

Use screenshots or clips from the exact accepted revision and cleared presentation materials. Keep an authorized local copy and rehearse the fallback offline before presentation day. [Capstone release gates](CAPSTONE_READINESS.md) · [Employee guide](EMPLOYEE_GUIDE.md) · [Administrator guide](ADMINISTRATOR_GUIDE.md)
