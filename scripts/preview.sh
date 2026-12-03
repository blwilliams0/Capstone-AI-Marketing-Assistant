#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)'; then
  echo "Install Node.js 24 or newer before running the preview." >&2
  exit 1
fi
if [[ ! -x node_modules/.bin/vite ]]; then
  npm ci
fi

pg_bin="${POCKET_PREVIEW_PG_BIN:-$(command -v pg_config >/dev/null && pg_config --bindir || true)}"
pg_exe=''
pg_socket_option="-k ''"
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    # Keep the empty setting in a single argument to native Windows postgres.
    pg_socket_option='-c unix_socket_directories='
    if [[ -x "$pg_bin/initdb.exe" && -x "$pg_bin/pg_ctl.exe" ]]; then pg_exe='.exe'; fi
    ;;
esac
pg_initdb="$pg_bin/initdb$pg_exe"
pg_ctl="$pg_bin/pg_ctl$pg_exe"
if [[ ! -x "$pg_initdb" || ! -x "$pg_ctl" ]]; then
  echo "Install PostgreSQL and add its bin directory to PATH or set POCKET_PREVIEW_PG_BIN." >&2
  exit 1
fi

# A dedicated cluster and fixed loopback ports keep the preview separate from team services.
evaluation="${POCKET_PREVIEW_LIVE_EVALUATION:-false}"
preview_dir="$PWD/.tmp/preview"
if [[ "$evaluation" == true ]]; then
  preview_dir="$PWD/.tmp/live-evaluation"
  echo "Live evaluation selected. Use fictional, non-sensitive data only."
fi
pg_data="$preview_dir/postgres"
pg_port=55437
api_port=5300
web_port=5173
umask 077
mkdir -p "$preview_dir"
if [[ ! -f "$pg_data/PG_VERSION" ]]; then
  echo "Initializing the local practice database…"
  "$pg_initdb" -D "$pg_data" -U pocket_preview --auth=trust >/dev/null
fi

api_pid=''
web_pid=''
worker_pid=''
ready_state=''
started_pg=''
cleanup() {
  if [[ -n "$ready_state" ]]; then rm -f "$ready_state" "$ready_state.$$"; fi
  if [[ -n "${worker_pid:-}" ]]; then kill "$worker_pid" 2>/dev/null || true; wait "$worker_pid" 2>/dev/null || true; fi
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; fi
  if [[ -n "$started_pg" ]]; then "$pg_ctl" -D "$pg_data" stop -m fast >/dev/null; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

revision="$(git rev-parse --verify HEAD 2>/dev/null || printf 'unknown')"
tree_changes="$(git status --porcelain --untracked-files=no 2>/dev/null || printf 'unknown')"
tree_state=clean
if [[ -n "$tree_changes" ]]; then tree_state=changed; fi

echo "Starting local PostgreSQL…"
"$pg_ctl" -D "$pg_data" -l "$preview_dir/postgres.log" \
  -o "-h 127.0.0.1 -p $pg_port $pg_socket_option" -w start >/dev/null
started_pg=yes

export DATABASE_URL="postgresql://pocket_preview@127.0.0.1:$pg_port/postgres"
export REMINDER_EMAIL_MODE=mock REMINDER_APP_ORIGIN="http://127.0.0.1:$web_port"
export NODE_ENV=development AUTH_MODE=mock SUPABASE_PUBLISHABLE_KEY='' TRUST_PROXY=0
export AI_ISOLATED_EVALUATION="$evaluation"
if [[ "$evaluation" != true ]]; then
  export ANTHROPIC_API_KEY='' AI_LIVE_PHOTO_ADVICE=false AI_LIVE_FEED_REVIEW=false AI_LIVE_REFERENCE_IMAGES=false
fi
export API_PORT="$api_port" WEB_ORIGIN="http://127.0.0.1:$web_port" VITE_API_URL=''
export POCKET_PREVIEW_MEDIA_DIR="$preview_dir/media"
export POCKET_PREVIEW_PROXY="http://127.0.0.1:$api_port"
unset SUPABASE_URL SUPABASE_SECRET_KEY RESEND_API_KEY REMINDER_EMAIL_FROM
export INSTAGRAM_ENABLED=false
if [[ ! -s "$preview_dir/instagram-practice-key" ]]; then
  node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))' > "$preview_dir/instagram-practice-key"
fi
export INSTAGRAM_PRACTICE_KEY="$(cat "$preview_dir/instagram-practice-key")"

echo "Building the API and its dependencies (unchanged artifacts are cached)…"
npm run build -- --filter=@the-pocket/api --filter=@the-pocket/worker --concurrency=2
echo "Applying practice database migrations…"
node scripts/preview-db.mjs
node apps/api/dist/index.js &
api_pid=$!
node apps/worker/dist/index.js &
worker_pid=$!
wait_for_http() {
  local url="$1" process="$2" name="$3"
  for ((attempt = 0; attempt < 60; attempt++)); do
    if ! kill -0 "$process" 2>/dev/null; then
      echo "$name exited during startup. Check the terminal output above." >&2
      return 1
    fi
    if curl --fail --silent --max-time 1 "$url" >/dev/null; then return 0; fi
    sleep 1
  done
  echo "$name did not become ready at $url. Check for another process on that port." >&2
  return 1
}
echo "Waiting for the API…"
wait_for_http "http://127.0.0.1:$api_port/health" "$api_pid" "API"
node node_modules/vite/bin/vite.js apps/web --config apps/web/vite.config.ts --host 127.0.0.1 --port "$web_port" --strictPort &
web_pid=$!
wait_for_http "http://127.0.0.1:$web_port/health" "$web_pid" "Web preview"
if ! kill -0 "$worker_pid" 2>/dev/null; then
  echo "The reminder worker exited during startup. Check the terminal output above." >&2
  exit 1
fi
ready_state="$preview_dir/demo-run"
printf '%s\n' "$revision" "$tree_state" "$api_pid" "$web_pid" "$worker_pid" > "$ready_state.$$"
mv -f "$ready_state.$$" "$ready_state"
echo "Preview revision: $revision ($tree_state)"
preflight='node scripts/demo-preflight.mjs'
if [[ "$evaluation" == true ]]; then preflight="$preflight --evaluation"; fi
echo "For a rehearsal check, run $preflight from the same checkout in a second terminal."
echo "Open http://127.0.0.1:$web_port and choose a practice role. Press Control-C to stop."
# Bash 3 on macOS has no wait -n. Leaving web and API available after a worker
# failure allows a manual demonstration while keeping that failure visible.
worker_reported=false
while kill -0 "$web_pid" 2>/dev/null && kill -0 "$api_pid" 2>/dev/null; do
  if [[ "$worker_reported" == false ]] && ! kill -0 "$worker_pid" 2>/dev/null; then
    echo "The reminder worker stopped. Manual tools are still available. Restart the preview before demonstrating reminders." >&2
    worker_reported=true
  fi
  sleep 1
done
echo "A preview service stopped. See its terminal output above." >&2
exit 1
