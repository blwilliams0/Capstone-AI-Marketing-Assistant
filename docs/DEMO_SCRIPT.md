# Capstone rehearsal and demonstration

Keep the existing Mac checkout at `e7aaf90`, the version the owner accepted. No branch switch, pull or reinstall is needed for that checkout. Rehearse in the same mode, role and browser profile that you will use on presentation day. Practice and isolated live evaluation keep separate databases and photo files. Saved content survives restarting either mode from the same checkout. [Release record](V1_RELEASE.md)

## Start the accepted version on the Mac

1. If a preview is still running and you need to restart or change mode, press **Control-C** in its terminal and wait for the worker and PostgreSQL to stop. Check the revision in your existing checkout. If the revision differs, verify which version and mode are already in use before changing anything.

   ```bash
   cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
   git log -1 --oneline
   export PATH="$(brew --prefix node@24)/bin:$PATH"
   ```

   The accepted SHA begins with `e7aaf90`. Use the existing dependencies and PostgreSQL installation. The launcher can reuse the existing API and worker build cache. [First-time Mac setup](STUDIO_PREVIEW.md#on-a-mac)

2. To start **practice**, run this in Terminal 1 and leave it open. In Chrome on the same Mac open **http://127.0.0.1:5173** and select a practice role. The browser can reopen the same workspace on the same URL after restart.

   ```bash
   POCKET_PREVIEW_LIVE_EVALUATION=false \
     POCKET_PREVIEW_PG_BIN="$(brew --prefix postgresql@17)/bin" bash scripts/preview.sh
   ```

3. In Terminal 2 run the read-only preflight. Start without `--require-prepared` after first setup to see what content is missing. Use the strict flag on presentation day.

   ```bash
   cd "$HOME/Developer/Capstone-AI-Marketing-Assistant"
   export PATH="$(brew --prefix node@24)/bin:$PATH"
   node scripts/demo-preflight.mjs --expect e7aaf90 --role contributor --require-prepared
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

Run `node scripts/demo-preflight.mjs --evaluation --expect e7aaf90 --role contributor --require-prepared --require-live` in Terminal 2. Check **Performance Insights → AI operating costs** as the Administrator. The effective workspace budget can be lower than $10. Check provider credits, request-specific reservation capacity and consent separately. Prior recorded calls and unsettled holds carry forward. Capture any blocked condition locally and use practice or a completed example. [Owner live acceptance](CAPSTONE_LIVE_ACCEPTANCE.md) · [Evaluation ledger and troubleshooting](STUDIO_PREVIEW.md#authorized-live-claude-evaluation)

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
