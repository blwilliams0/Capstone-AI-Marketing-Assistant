// Run only against the isolated practice workspace and mock provider.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.POCKET_ACCEPTANCE_URL || 'http://127.0.0.1:5195';
const output = process.env.POCKET_CAPTURE_DIR;
const authorization = { Authorization: 'Bearer mock:admin' };
const status = await fetch(base + '/api/assistant/status', { headers: authorization }).then(response => response.json());
assert.equal(status.provider, 'mock');
if (output) await mkdir(output, { recursive: true });

const stamp = randomUUID().slice(0, 6);
const colors = ['#65644f', '#a98a67'];
const photos = await Promise.all(colors.map(async (background, index) => {
  const bytes = await sharp({ create: { width: 360, height: 240, channels: 3, background } }).jpeg().toBuffer();
  const id = randomUUID();
  const label = 'Fictional tabletop ' + stamp + ' ' + (index + 1);
  const uploaded = await fetch(base + '/api/visual/assets', {
    method: 'POST', headers: { ...authorization, 'Content-Type': 'image/jpeg', 'X-Photo-Id': id, 'X-Photo-Label': label }, body: bytes,
  });
  assert.equal(uploaded.status, 201);
  return { id, label, bytes };
}));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
const progressKey = 'pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-000000000001';
async function open(width, reducedMotion) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion });
  await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  return page;
}

async function capture(page, name) {
  if (output) await page.screenshot({ path: join(output, name + '.png'), fullPage: true });
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

async function stageFiles(page) {
  await page.goto(base);
  const composer = page.locator('form[data-tour=composer]');
  const textarea = composer.getByRole('textbox');
  await textarea.fill('Fictional caption request with files');
  await composer.getByRole('button', { name: 'Add to prompt' }).click();
  let uploads = 0;
  let asks = 0;
  page.on('request', request => {
    if (request.method() !== 'POST') return;
    const path = new URL(request.url()).pathname;
    if (path === '/api/visual/assets') uploads++;
    if (path === '/api/assistant/ask' || path === '/api/visual/review') asks++;
  });
  const upload = { name: 'Fictional table.jpg', mimeType: 'image/jpeg', buffer: photos[0].bytes };
  await composer.locator('input[aria-label="Photo files"]').setInputFiles(upload);
  await composer.getByRole('button', { name: 'Remove Fictional table' }).waitFor();
  await composer.locator('input[type=file][accept*=".txt"]').setInputFiles({
    name: 'Fictional menu.txt', mimeType: 'text/plain', buffer: Buffer.from('Fictional test menu, no restaurant facts.'),
  });
  await composer.getByRole('button', { name: 'Remove Fictional menu.txt' }).waitFor();
  await composer.getByRole('button', { name: 'Add to prompt' }).click();
  await composer.locator('input[aria-label="Photo files"]').setInputFiles(upload);
  await composer.getByText('Fictional table.jpg is already attached.').waitFor();
  assert.equal(uploads, 1);
  assert.equal(asks, 0);
  assert.ok(await composer.getByRole('button', { name: 'Send to AI Advisor' }).isDisabled());
  await capture(page, 'at-a-glance-staged-attachments');
  await page.locator('a[href="/calendar"]').first().click();
  await page.locator('a[href="/"]').first().click();
  await composer.getByRole('button', { name: 'Remove Fictional menu.txt' }).waitFor();
  assert.equal(await textarea.inputValue(), 'Fictional caption request with files');
  await composer.getByRole('button', { name: 'Remove Fictional menu.txt' }).click();
  await composer.getByRole('button', { name: 'Remove Fictional table' }).click();
  const failingUpload = route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Practice test upload could not finish."}' });
  await page.route('**/api/visual/assets', failingUpload, { times: 1 });
  await composer.getByRole('button', { name: 'Add to prompt' }).click();
  await composer.locator('input[aria-label="Photo files"]').setInputFiles(upload);
  await composer.getByRole('list', { name: 'Attachments that could not be added' }).waitFor();
  const retryGate = Promise.withResolvers();
  await page.route('**/api/visual/assets', async route => { await retryGate.promise; await route.continue(); }, { times: 1 });
  await composer.getByRole('button', { name: 'Retry', exact: true }).click();
  await composer.getByText(/Uploading and processing Fictional table/).waitFor();
  await page.locator('a[href="/calendar"]').first().click();
  await page.locator('a[href="/"]').first().click();
  await composer.getByText(/Uploading and processing Fictional table/).waitFor();
  retryGate.resolve();
  await composer.getByRole('button', { name: 'Remove Fictional table' }).waitFor();
  await composer.getByRole('button', { name: 'Remove Fictional table' }).click();
  await composer.getByRole('button', { name: 'Add to prompt' }).click();
  const camera = composer.locator('input[capture=environment]');
  await camera.setInputFiles({ ...upload, name: 'Fictional camera.jpg', buffer: photos[1].bytes });
  await composer.getByRole('button', { name: 'Remove Fictional camera' }).waitFor();
  let originalDocumentId;
  await page.route('**/api/assistant/documents', async route => {
    const stored = await route.fetch();
    assert.equal(stored.status(), 201);
    originalDocumentId = (await stored.json()).id;
    await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Simulated interrupted upload receipt."}' });
  }, { times: 1 });
  await composer.locator('input[type=file][accept*=".txt"]').setInputFiles({
    name: 'Fictional retry.txt', mimeType: 'text/plain', buffer: Buffer.from('Fictional attachment for testing a lost receipt.'),
  });
  await composer.getByRole('list', { name: 'Attachments that could not be added' }).waitFor();
  const retryDocument = page.waitForResponse(response => response.url() === base + '/api/assistant/documents' && response.status() === 201);
  await composer.getByRole('button', { name: 'Retry', exact: true }).click();
  assert.equal((await (await retryDocument).json()).id, originalDocumentId);
  await composer.getByRole('button', { name: 'Remove Fictional retry.txt' }).waitFor();
  assert.equal(asks, 0);
  assert.deepEqual(await composer.evaluate(element => [
    getComputedStyle(element).borderTopRightRadius, getComputedStyle(element).borderBottomLeftRadius,
  ]), ['21.6px', '21.6px']);
}

async function advisorReply(page) {
  await page.goto(base + '/assistant');
  const composer = page.locator('form[data-tour=composer]');
  const message = 'Fictional practice greeting ' + stamp;
  const gate = Promise.withResolvers();
  let calls = 0;
  await page.route('**/api/assistant/ask', async route => {
    calls++;
    await gate.promise;
    await route.continue();
  });
  await composer.getByRole('textbox').fill(message);
  await composer.getByRole('button', { name: 'Send to AI Advisor' }).click();
  await page.getByText(message, { exact: true }).waitFor();
  await page.locator('.studio-spoon').waitFor();
  gate.resolve();
  await page.waitForURL(/conversation=/);
  await page.locator('.pipa-response').waitFor();
  await page.getByRole('button', { name: 'Show full response' }).click();
  const saved = page.url();
  assert.equal(calls, 1);
  assert.equal(await page.getByText(message, { exact: true }).count(), 1);
  await page.goto(saved);
  await page.locator('.pipa-response').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Show full response' }).count(), 0);
  await capture(page, 'advisor-saved-reply-desktop');
}

async function manualDraft(page) {
  await page.goto(base + '/posts');
  const name = 'Fictional content ' + stamp;
  await page.getByRole('button', { name: 'Write one yourself' }).click();
  await page.getByLabel('Post text').fill('Unsaved text');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Discard draft' }).click();
  assert.equal(await page.getByLabel('Post text').inputValue(), 'Unsaved text');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Discard draft' }).click();
  await page.getByLabel('Post text').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Write one yourself' }).click();
  await page.getByLabel('Short name for this post').fill(name);
  await page.getByLabel('Post text').fill('Fictional test with an existing library photograph.');
  await page.getByRole('button', { name: 'Choose from Media Library' }).click();
  await page.getByRole('combobox', { name: 'Library photo', exact: true }).selectOption(photos[0].id);
  await page.getByRole('button', { name: 'Use selected photo' }).click();
  await page.locator('fieldset').filter({ hasText: 'Photo (optional)' }).locator('img').waitFor();
  await capture(page, 'manual-draft-with-photo');
  const failSave = route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Practice test save failed."}' });
  await page.route('**/api/posts', route => route.request().method() === 'POST' ? failSave(route) : route.fallback(), { times: 1 });
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Practice test save failed.').waitFor();
  assert.equal(await page.getByLabel('Post text').inputValue(), 'Fictional test with an existing library photograph.');
  await page.getByRole('button', { name: 'Remove photo' }).waitFor();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.waitForURL(/\/posts\/[a-f0-9-]{36}$/);
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByRole('button', { name: 'Withdraw and archive draft' }).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Withdraw and archive draft' }).click();
  await page.getByText('Archived.', { exact: true }).waitFor();
  await page.goto(base + '/posts');
  assert.equal(await page.getByRole('link', { name: new RegExp(name) }).count(), 0);
}

async function review(page, rendered) {
  await page.goto(base + '/visual?asset=' + photos[0].id);
  const panel = page.getByRole('region', { name: 'Creative Photo Review' });
  if (rendered) await panel.getByRole('button', { name: 'Rendered edit' }).click();
  await panel.getByRole('textbox', { name: /what should P.I.P.A. focus on/i }).fill('Fictional demo contrast');
  const consent = panel.getByRole('checkbox', { name: /I have permission/ });
  await consent.check();
  const gate = Promise.withResolvers();
  await page.route('**/api/visual/review', async route => { await gate.promise; await route.continue(); }, { times: 1 });
  await panel.getByRole('button', { name: rendered ? 'Assess this rendered edit' : 'Review photo', exact: true }).click();
  await panel.locator('.studio-spoon').waitFor();
  gate.resolve();
  const result = panel.getByText('Pipa says...', { exact: true });
  await result.waitFor();
  assert.equal(await panel.getByText('Fictional demo contrast', { exact: true }).count(), 1);
  const target = await panel.locator('.studio-response-region').boundingBox();
  const input = await panel.locator('.studio-result-split > div').first().boundingBox();
  assert.ok(rendered ? target.y > input.y : target.x > input.x);
  if (rendered) assert.equal(await panel.getByRole('button', { name: 'Show full response' }).count(), 0);
  else {
    const showFull = panel.getByRole('button', { name: 'Show full response' });
    await showFull.focus();
    await showFull.press('Enter');
    assert.equal(await panel.locator('[data-revealing]').count(), 0);
    await panel.getByRole('button', { name: 'Full response shown' }).press('Tab');
  }
  assert.equal(await noOverflow(page), true);
  await capture(page, rendered ? 'rendered-photo-review-mobile' : 'saved-photo-review-desktop');
}

async function feed(page) {
  await page.goto(base + '/feed-planner');
  await page.getByLabel('Select photos', { exact: true }).selectOption(photos.map(photo => photo.id));
  await page.getByRole('button', { name: 'Add planned photos' }).click();
  const panel = page.getByRole('region', { name: 'Evaluate feed' });
  await panel.getByRole('checkbox', { name: /I have permission/ }).check();
  const go = panel.getByRole('button', { name: 'Evaluate arrangement' });
  const gate = Promise.withResolvers();
  await page.route('**/api/visual/feed-review', async route => {
    assert.ok(route.request().postDataJSON().photos.length >= 2);
    await gate.promise;
    await route.continue();
  }, { times: 1 });
  await go.click();
  await panel.locator('.studio-spoon').waitFor();
  gate.resolve();
  await panel.getByText('Pipa says...', { exact: true }).waitFor();
  await panel.getByRole('link', { name: 'Discuss this evaluation in Advisor' }).waitFor();
  const report = await panel.locator('.studio-response-region').boundingBox();
  const given = await panel.locator('.studio-result-split > div').first().boundingBox();
  assert.ok(report.x > given.x);
  const history = panel.getByRole('combobox', { name: 'Review history' });
  const selected = await history.inputValue();
  await history.selectOption('');
  await history.selectOption(selected);
  assert.equal(await panel.getByRole('button', { name: 'Show full response' }).count(), 0);
  await capture(page, 'feed-evaluation-desktop');
}

try {
  const desktop = await open(1440);
  await desktop.goto(base);
  await desktop.getByRole('button', { name: /Administrator/ }).click();
  const welcome = desktop.getByRole('dialog');
  await welcome.getByRole('button', { name: 'Show full introduction' }).click();
  await welcome.getByRole('button', { name: 'Let me show you around' }).click();
  await desktop.locator('[data-studio-guidance=tour]').waitFor();
  await desktop.reload();
  await desktop.getByRole('heading', { name: /Hi,/ }).waitFor();
  await desktop.waitForFunction(() => document.querySelector('[data-studio-guidance]') === null);
  assert.equal(await welcome.count(), 0);
  await desktop.getByRole('button', { name: 'Sign out' }).click();
  await desktop.getByRole('button', { name: /Administrator/ }).click();
  await welcome.waitFor();
  await desktop.evaluate(key => sessionStorage.setItem(key, '{"state":"done"}'), progressKey);
  await desktop.reload();
  await stageFiles(desktop);
  await advisorReply(desktop);
  await manualDraft(desktop);
  await review(desktop, false);
  await feed(desktop);

  const mobile = await open(390, 'reduce');
  await mobile.addInitScript(key => {
    sessionStorage.setItem('the-pocket-mock-role', 'admin');
    sessionStorage.setItem(key, '{"state":"done"}');
  }, progressKey);
  await review(mobile, true);
  await mobile.goto(base + '/feed-planner');
  const mobileFeed = mobile.getByRole('region', { name: 'Evaluate feed' });
  await mobileFeed.getByRole('combobox', { name: 'Review history' }).selectOption({ index: 1 });
  await mobileFeed.getByText('Pipa says...', { exact: true }).waitFor();
  const mobileInput = await mobileFeed.locator('.studio-result-split > div').first().boundingBox();
  const mobileOutput = await mobileFeed.locator('.studio-response-region').boundingBox();
  assert.ok(mobileOutput.y > mobileInput.y);
  assert.equal(await noOverflow(mobile), true);
  console.log('Practice entry and refresh, attachment staging and retry, manual draft photo and archive, saved and rendered photo review, reduced motion and desktop feed evaluation passed.');
} finally {
  await browser.close();
}
