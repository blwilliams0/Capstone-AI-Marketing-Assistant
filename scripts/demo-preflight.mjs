import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createPgDb } from '@the-pocket/db';
import { migrations, previewDatabaseUrl, previewDirectory, verifyPreviewDatabase } from './preview-local.mjs';

const web = 'http://127.0.0.1:5173';
const api = 'http://127.0.0.1:5300';
const root = new URL('../', import.meta.url);
const roles = ['admin', 'approver', 'contributor', 'viewer'];
const sha = /^[a-f0-9]{40}$/;
const pacificTime = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium', timeStyle: 'long', timeZone: 'America/Los_Angeles',
});

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}

async function get(path, role, origin = web) {
  const response = await fetch(origin + path, {
    redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: role ? { Authorization: 'Bearer mock:' + role } : {},
  });
  check(response.ok, `${path} returned HTTP ${response.status}${role ? ` for ${role}` : ''}.`);
  return path === '/' ? response.headers.get('content-type') : response.json();
}

async function main() {
  const { values } = parseArgs({ options: {
    evaluation: { type: 'boolean' }, expect: { type: 'string' }, role: { type: 'string', default: 'admin' },
    'require-prepared': { type: 'boolean' }, 'require-live': { type: 'boolean' },
  } });
  const evaluation = values.evaluation === true;
  const role = values.role;
  check(['admin', 'approver', 'contributor'].includes(role), 'Choose --role admin, approver or contributor for the creative demonstration.');
  check(!values['require-live'] || evaluation, '--require-live requires --evaluation.');
  check(!values.expect || /^[a-f0-9]{7,40}$/.test(values.expect), '--expect takes a 7–40 character Git commit SHA.');
  const head = git('rev-parse', '--verify', 'HEAD');
  if (values.expect) {
    check(git('rev-parse', '--verify', values.expect + '^{commit}') === head, 'This checkout does not match the requested revision.');
  }
  const directory = previewDirectory(evaluation);
  const stateFile = new URL('demo-run', directory);
  const state = await readFile(stateFile, 'utf8').catch(err => {
    if (err.code === 'ENOENT') throw new Error('No ready launcher was recorded for this mode. Start the preview from this checkout and wait until it is ready.');
    throw err;
  });
  const [started, tree, ...pids] = state.trim().split('\n');
  check(sha.test(started) && started === head && tree === 'clean' && !git('status', '--porcelain', '--untracked-files=no'),
    'The running preview does not match a clean copy of this Git revision. Stop, check your Git status and restart.');
  check(pids.length === 3, 'The preview has incomplete process information. Restart from the launcher.');
  for (const [index, service] of ['API', 'Web', 'Reminder worker'].entries()) {
    check(/^[1-9][0-9]*$/.test(pids[index]), `${service} has no recorded process. Restart from the launcher.`);
    try { process.kill(Number(pids[index]), 0); }
    catch { throw new Error(`${service} is no longer running. Restart with the same mode to keep the saved data.`); }
  }

  const db = createPgDb(previewDatabaseUrl);
  let latestScan;
  try {
    await verifyPreviewDatabase(db, evaluation);
    const expected = (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort();
    const ledger = (await db.query('SELECT name FROM public.schema_migrations ORDER BY name')).map(row => row.name);
    check(expected.join('\n') === ledger.join('\n'), 'Local migration ledger differs from the checkout. Check the launcher log.');
    console.log(`OK · ${head} · ${evaluation ? 'isolated evaluation' : 'practice'} · ${ledger.length} database migrations`);
    [{ latest: latestScan }] = await db.query(
      "SELECT max(updated_at) AS latest FROM jobs WHERE type='reminders.scan' AND status='succeeded'");
  } finally {
    await db.close();
  }

  const [direct, proxy, html] = await Promise.all([get('/health', undefined, api), get('/health'), get('/')]);
  check(direct.status === 'ok' && proxy.status === 'ok' && html?.includes('text/html'), 'The API, browser entry point or local proxy is unhealthy.');
  const members = await Promise.all(roles.map(role => get('/api/me', role)));
  check(members.every((member, index) => member.role === roles[index] && member.restaurantId === members[0].restaurantId),
    'The four practice roles do not resolve to one local workspace.');
  console.log('OK · Browser, API and Administrator, Approver, Contributor and Viewer sign-ins');
  console.log(latestScan
    ? `OK · Reminder worker running · Last successful scan ${pacificTime.format(new Date(latestScan))}`
    : 'CHECK · Reminder worker running · No completed scan yet. Recheck before demonstrating reminders.');

  const [usage, advisor, feed, knowledge, core, media, planner, content] = await Promise.all([
    get('/api/ai/usage', 'admin'), get('/api/assistant/status', role), get('/api/visual/feed-review-status', role),
    get('/api/knowledge', 'admin'), get('/api/knowledge/brand-core', role), get('/api/visual/assets', role),
    get('/api/visual/collections?kind=feed', role), get('/api/posts', role),
  ]);
  check(Boolean(usage.evaluation) === evaluation && usage.provider === advisor.provider &&
    (evaluation ? ['anthropic', 'disabled'].includes(usage.provider) : usage.provider === 'mock'),
  'The AI provider or ledger disagrees with the selected mode. Stop and check the launcher environment.');
  check(usage.readiness.writing === advisor.writingState && usage.readiness.photos === advisor.photoAdviceState &&
    usage.readiness.feed === feed.state, 'AI availability changed during the check. Run preflight again.');
  console.log(`AI · ${usage.provider} · Advisor ${advisor.writingState} · Photo review/editing ${advisor.photoAdviceState} · Feed ${feed.state} · External references ${usage.readiness.externalReferences}`);
  const dollars = number => '$' + number.toFixed(4);
  console.log(`Ledger · ${dollars(usage.remainingUsd)} estimated remaining of ${dollars(usage.budgetUsd)} effective budget (server ceiling ${dollars(usage.ceilingUsd)}) · ${dollars(usage.heldUsd)} held · ${usage.uncertainReservations} uncertain`);
  if (evaluation) {
    const { recordedCalls, maxCalls } = usage.evaluation;
    console.log(`Ledger · ${recordedCalls}/${maxCalls} cumulative calls recorded`);
    const live = [advisor.writingState, advisor.photoAdviceState, feed.state].every(state => state === 'available') &&
      usage.readiness.externalReferences === 'disabled' && usage.remainingUsd > 0 && recordedCalls < maxCalls;
    if (!live) console.log('CHECK · One or more live checks are unavailable or external reference transmission is enabled. Use the prepared fallback.');
    if (live) console.log('CHECK · Live configuration only. Credentials, provider credits, photo consent and room for a specific request are checked separately.');
    check(!values['require-live'] || live, 'The live demonstration is not configured and funded for all three AI workflows.');
  } else {
    console.log('Practice uses simulated responses and does not consume live evaluation allowance.');
  }

  const approved = knowledge.items.filter(item => !item.retired && item.current?.status === 'approved' && !item.current.expired).length;
  const pending = knowledge.items.reduce((total, item) => total + item.pending.length, 0);
  const layouts = planner.collections.filter(layout => layout.items.length >= 2 && layout.feedSlots?.every(Boolean)).length;
  const drafts = content.posts.filter(post => post.status === 'draft').length;
  console.log(`Content · ${approved} current approved knowledge records · ${core.entries.length} Brand Core entries · ${pending} pending versions`);
  console.log(`Content · ${role} can see ${media.assets.length} photos · ${layouts} layouts with at least two accessible tiles · ${drafts} drafts`);
  const prepared = approved > 0 && core.entries.length > 0 && media.assets.length >= 2 && layouts > 0 && drafts > 0;
  if (!prepared) console.log('CHECK · Add approved rehearsal knowledge, photographs, a saved feed layout and a draft in this exact mode and role before presenting.');
  check(!values['require-prepared'] || (prepared && latestScan), 'Rehearsal content or completed reminder processing is missing.');
  console.log('Finished read-only preflight. Review the exact records and images in the browser.');
}

try {
  await main();
} catch (error) {
  console.error('Preflight failed. ' + (error.cause?.code ? error.cause.code + '. Check the local launcher terminal.' : error.message));
  process.exitCode = 1;
}
