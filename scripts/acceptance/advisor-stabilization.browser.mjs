// Uses the isolated mock app. The photo failure is intercepted before dispatch.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.POCKET_ACCEPTANCE_URL || 'http://127.0.0.1:5199';
const admin = { Authorization: 'Bearer mock:admin' };
const label = 'Fictional failed-review photo ' + randomUUID().slice(0, 6);
const photo = await sharp({ create: { width: 160, height: 120, channels: 3, background: '#836743' } }).jpeg().toBuffer();
const status = await fetch(base + '/api/assistant/status', { headers: admin }).then(response => response.json());
assert.equal(status.provider, 'mock');
const upload = await fetch(base + '/api/visual/assets', { method: 'POST', headers: { ...admin,
  'Content-Type': 'image/jpeg', 'X-Photo-Id': randomUUID(), 'X-Photo-Label': label }, body: photo });
assert.equal(upload.status, 201);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8_000);
  await page.addInitScript(() => {
    sessionStorage.setItem('the-pocket-mock-role', 'admin');
    sessionStorage.setItem('pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-000000000001', '{"state":"done"}');
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  let reviews = 0;
  await page.route('**/api/visual/review', async route => {
    reviews++;
    await route.fulfill({ status: 422, json: { reason: 'provider_invalid_review', error: 'Fictional incomplete review.' } });
  });
  let asks = 0;
  const replied = Promise.withResolvers();
  const deliver = Promise.withResolvers();
  await page.route('**/api/assistant/ask', async route => {
    asks++;
    const response = await route.fetch();
    replied.resolve(await response.json());
    await deliver.promise;
    await route.fulfill({ response });
  });

  const editor = page.getByRole('textbox', { name: "What are we cookin' up today?" });
  const fresh = page.getByRole('heading', { name: 'P.I.P.A.', exact: true });
  const sidebar = page.getByRole('link', { name: 'AI Advisor', exact: true });
  const send = page.getByRole('button', { name: 'Send to AI Advisor' });
  const waitForBlankComposer = () => page.waitForFunction(() =>
    document.querySelector('textarea[aria-label^="What are we cookin"]')?.value === '');
  async function openRecent() {
    const menu = page.getByText('Advisor menu', { exact: true });
    if (!await menu.evaluate(node => node.parentElement.open)) await menu.click();
    const recent = page.getByText('Recent Chats', { exact: true });
    if (!await recent.evaluate(node => node.parentElement.open)) await recent.click();
  }

  await page.goto(base + '/assistant');
  await fresh.waitFor();
  await editor.fill('Evaluate this photo for the Instagram grid.');
  await page.getByRole('button', { name: 'Attach photos' }).click();
  await page.getByRole('button', { name: label }).click();
  await page.getByLabel('I have permission to use these photos').check();
  await send.click();
  await page.getByText('Fictional incomplete review.', { exact: false }).waitFor();
  assert.equal(reviews, 1);
  await openRecent();
  await page.getByRole('button', { name: 'New conversation' }).click();
  await fresh.waitFor();
  assert.equal(await editor.inputValue(), '');
  assert.equal(await page.getByRole('button', { name: 'Retry message' }).count(), 0);
  await openRecent();
  await page.getByRole('button', { name: /Unfinished conversation.*Evaluate this photo/ }).click();
  await page.getByRole('button', { name: 'Retry message' }).waitFor();
  await page.getByRole('button', { name: 'Edit message' }).click();
  assert.equal(await editor.inputValue(), 'Evaluate this photo for the Instagram grid.');
  await page.getByRole('button', { name: new RegExp('Remove ' + label) }).waitFor();
  await sidebar.click();
  await fresh.waitFor();
  await waitForBlankComposer();
  assert.equal(await editor.inputValue(), '');
  assert.equal(await page.getByRole('button', { name: new RegExp('Remove ' + label) }).count(), 0);
  await editor.fill('Discard this unsent draft');
  await sidebar.click();
  await waitForBlankComposer();
  assert.equal(await editor.inputValue(), '');
  assert.equal(asks, 0);
  assert.equal(reviews, 1);

  await editor.fill('A fictional question about Instagram captions');
  await send.click();
  await page.locator('.studio-spoon').waitFor();
  const saved = await replied.promise;
  assert.ok(saved.conversationId);
  await openRecent();
  await page.getByRole('button', { name: 'New conversation' }).click();
  await fresh.waitFor();
  await editor.fill('Keep this new draft');
  deliver.resolve();
  const history = page.getByRole('button', { name: /Social copy and captions/ });
  await openRecent();
  await history.waitFor();
  assert.equal(new URL(page.url()).search, '');
  assert.equal(await editor.inputValue(), 'Keep this new draft');
  assert.equal(asks, 1);
  await sidebar.click();
  await fresh.waitFor();
  await waitForBlankComposer();
  assert.equal(await editor.inputValue(), '');

  const requested = Promise.withResolvers();
  const allowDetails = Promise.withResolvers();
  await page.route('**/api/assistant/conversations/' + saved.conversationId, async route => {
    requested.resolve();
    await allowDetails.promise;
    await route.continue().catch(() => {});
  }, { times: 1 });
  await openRecent();
  await history.click();
  await requested.promise;
  await sidebar.click();
  allowDetails.resolve();
  await fresh.waitFor();
  assert.equal(new URL(page.url()).search, '');
  await openRecent();
  await history.click();
  await page.getByText('A fictional question about Instagram captions', { exact: true }).waitFor();
  await page.reload();
  await page.getByText('A fictional question about Instagram captions', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('conversation'), saved.conversationId);
  assert.equal(asks, 1);
  assert.equal(reviews, 1);
  console.log('Failed-review recovery, repeated Advisor entry, late reply and detail races, history and reload passed without extra dispatches.');
} finally {
  await browser.close();
}
