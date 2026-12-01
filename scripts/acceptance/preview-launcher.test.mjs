import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

async function executable(path, source) {
  await writeFile(path, '#!/usr/bin/env bash\n' + source);
  await chmod(path, 0o755);
}

for (const [system, evaluation, expected] of [
  ['Darwin', false, "-h 127.0.0.1 -p 55437 -k ''"],
  ['Linux', false, "-h 127.0.0.1 -p 55437 -k ''"],
  ['MINGW64_NT-10.0', true, '-h 127.0.0.1 -p 55437 -c unix_socket_directories='],
]) {
  test(`preview preserves loopback, database path and cleanup on ${system}`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'pocket-launch-'));
    const stubs = join(root, 'stubs');
    const postgres = join(root, 'PostgreSQL installation');
    const data = join(root, '.tmp', evaluation ? 'live-evaluation' : 'preview', 'postgres');
    const trace = join(root, 'trace');
    try {
      for (const path of [stubs, postgres, data, join(root, 'scripts'), join(root, 'node_modules', '.bin')]) {
        await mkdir(path, { recursive: true });
      }
      await copyFile(new URL('../preview.sh', import.meta.url), join(root, 'scripts', 'preview.sh'));
      await writeFile(join(data, 'PG_VERSION'), '17\n');
      await executable(join(root, 'node_modules', '.bin', 'vite'), 'exit 0');
      await executable(join(stubs, 'uname'), 'printf "%s\\n" "$FIXTURE_PLATFORM"');
      await executable(join(stubs, 'npm'), 'exit 0');
      await executable(join(stubs, 'sleep'), 'exit 0');
      await executable(join(stubs, 'node'), `case "$1" in
        -e) printf '%s\\n' 'fixture-only' ;;
        scripts/preview-db.mjs) printf 'environment:%s|%s|%s|%s\\n' "$TRUST_PROXY" "$AUTH_MODE" "$AI_ISOLATED_EVALUATION" "$DATABASE_URL" >> "$FIXTURE_TRACE" ;;
        apps/api/dist/index.js|apps/worker/dist/index.js|node_modules/vite/bin/vite.js) exec /bin/sleep 60 ;;
      esac`);
      const suffix = evaluation ? '.exe' : '';
      await executable(join(postgres, 'initdb' + suffix), `printf '%s\\n' 'unexpected-initdb' >> "$FIXTURE_TRACE"; exit 99`);
      await executable(join(postgres, 'pg_ctl' + suffix), `printf '%s\\n' "$0" "$@" >> "$FIXTURE_TRACE"`);

      // Stop during the first readiness check after the database and backend have started.
      await executable(join(stubs, 'curl'), 'kill -TERM "$PPID"; exit 22');
      const result = spawnSync('bash', ['scripts/preview.sh'], {
        cwd: root, encoding: 'utf8', timeout: 5000,
        env: { ...process.env, PATH: stubs + ':' + process.env.PATH,
          FIXTURE_PLATFORM: system, FIXTURE_TRACE: trace, POCKET_PREVIEW_PG_BIN: postgres,
          POCKET_PREVIEW_LIVE_EVALUATION: evaluation ? 'true' : 'false', TRUST_PROXY: '192.0.2.18' },
      });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 143, result.stderr);
      const args = (await readFile(trace, 'utf8')).trimEnd().split('\n');
      const ctl = join(postgres, 'pg_ctl' + suffix);
      assert.deepEqual(args, [
        ctl, '-D', data, '-l', join(data, '..', 'postgres.log'), '-o', expected, '-w', 'start',
        `environment:0|mock|${evaluation}|postgresql://pocket_preview@127.0.0.1:55437/postgres`,
        ctl, '-D', data, 'stop', '-m', 'fast',
      ]);
      assert.equal(await readFile(join(data, 'PG_VERSION'), 'utf8'), '17\n');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}
