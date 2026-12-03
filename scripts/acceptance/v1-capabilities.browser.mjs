// Use two loopback fixtures. Practice has a mock provider. Disabled uses a non-dispatching spy and both photo flags off.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const practice = new URL(process.env.POCKET_ACCEPTANCE_URL);
const disabled = new URL(process.env.POCKET_DISABLED_ACCEPTANCE_URL);
for (const origin of [practice, disabled]) {
  assert.equal(origin.protocol, 'http:');
  assert.equal(origin.hostname, '127.0.0.1');
}
const account = { Authorization: 'Bearer mock:admin' };
const get = async (origin, path) => {
  const response = await fetch(new URL(path, origin), { headers: account });
  assert.equal(response.ok, true);
  return response.json();
};
assert.equal((await get(practice, '/api/assistant/status')).photoAdviceState, 'simulated');
assert.equal((await get(disabled, '/api/assistant/status')).photoAdviceState, 'disabled');
assert.equal((await get(disabled, '/api/visual/feed-review-status')).state, 'disabled');

const assetId = randomUUID();
const photo = await sharp({ create: { width: 180, height: 120, channels: 3, background: '#75684a' } }).jpeg().toBuffer();
assert.equal((await fetch(new URL('/api/visual/assets', disabled), { method: 'POST',
  headers: { ...account, 'Content-Type': 'image/jpeg', 'X-Photo-Id': assetId, 'X-Photo-Label': 'Fictional V1 edit fixture' }, body: photo })).status, 201);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
async function enter(origin, mobile) {
  const page = await browser.newPage({ viewport: { width: mobile ? 390 : 1440, height: 900 }, hasTouch: mobile,
    isMobile: mobile, reducedMotion: mobile ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(25_000);
  await page.addInitScript(() => {
    sessionStorage.setItem('the-pocket-mock-role', 'admin');
    sessionStorage.setItem('pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-000000000001', '{"state":"done"}');
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  return page;
}
try {
  const desktop = await enter(disabled, false);
  await desktop.goto(new URL('/visual?asset=' + assetId, disabled).href);
  const editorNotice = desktop.getByRole('region', { name: 'AI photo tools' });
  await editorNotice.getByText('Disabled.', { exact: true }).waitFor();
  assert.equal(await desktop.getByRole('button', { name: 'Save edited copy' }).isVisible(), true);
  assert.equal(await desktop.getByRole('button', { name: 'Suggest adjustments' }).count(), 0);
  const exposure = desktop.getByRole('slider', { name: 'Exposure', exact: true });
  await exposure.press('ArrowRight');
  const copy = desktop.waitForResponse(res => new URL(res.url()).pathname === '/api/visual/assets'
    && res.request().method() === 'POST' && res.status() === 201);
  await desktop.getByRole('button', { name: 'Save edited copy' }).click();
  await copy;
  await desktop.getByRole('button', { name: 'Media Library', exact: true }).click();
  await desktop.getByRole('dialog', { name: 'Media Library' }).waitFor();

  await desktop.goto(new URL('/performance#ai-costs', disabled).href);
  await desktop.getByText('AI capability readiness', { exact: true }).click();
  await desktop.getByText('External reference-image processing', { exact: true }).waitFor();
  await desktop.getByText('Advisor and drafting', { exact: true }).waitFor();

  const mobile = await enter(disabled, true);
  await mobile.goto(new URL('/feed-planner', disabled).href);
  await mobile.getByText('Disabled.', { exact: true }).waitFor();
  assert.equal(await mobile.getByRole('heading', { name: 'Feed Planner', exact: true }).isVisible(), true);
  assert.equal(await mobile.getByRole('button', { name: 'Evaluate arrangement' }).count(), 0);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

  const simulated = await enter(practice, false);
  await simulated.goto(new URL('/feed-planner', practice).href);
  await simulated.getByText('Simulated.', { exact: true }).waitFor();
  await simulated.getByRole('button', { name: 'Evaluate arrangement' }).waitFor();
  await simulated.goto(new URL('/visual', practice).href);
  await simulated.getByRole('heading', { name: 'Creative Photo Review' }).waitFor();
  await simulated.getByText('Simulated.', { exact: true }).waitFor();
  console.log('V1 Chromium passed disabled photo and feed explanations, manual editor/library, admin readiness, mobile layout and simulated tools.');
} finally {
  await browser.close();
}
