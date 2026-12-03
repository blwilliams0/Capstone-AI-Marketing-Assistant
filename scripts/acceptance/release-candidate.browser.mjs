// Exercise collaboration and approved-source grounding against a disposable practice workspace.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.env.POCKET_ACCEPTANCE_URL || 'http://127.0.0.1:5198');
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
const output = process.env.POCKET_CAPTURE_DIR;
if (output) await mkdir(output, { recursive: true });

async function api(role, path, body, expected = body === undefined ? 200 : 201, headers = {}) {
  const response = await fetch(new URL(path, origin), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer mock:' + role, 'Content-Type': Buffer.isBuffer(body) ? 'image/png' : 'application/json', ...headers },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  assert.equal(response.status, expected, path + ' ' + await response.clone().text().then(text => text.slice(0, 300)));
  return response.json();
}

assert.equal((await api('contributor', '/api/assistant/status')).provider, 'mock');
const stamp = randomUUID().slice(0, 6);
const rule = await api('contributor', '/api/knowledge', {
  kind: 'brand_rule', title: '! Fictional tone ' + stamp,
  body: '## Seasonal cue\nUse **seasonal pairing**.\n[Source note](https://example.invalid/note)\n<img src="https://example.invalid/track">',
});
await api('admin', '/api/knowledge/versions/' + rule.versionId + '/approve', {}, 200);
await api('admin', '/api/knowledge/' + rule.itemId + '/brand-core', { inBrandCore: true }, 200);

const photoId = randomUUID();
const photo = await sharp({ create: { width: 360, height: 240, channels: 3, background: '#70644f' } }).png().toBuffer();
await api('contributor', '/api/visual/assets', photo, 201, { 'X-Photo-Id': photoId, 'X-Photo-Label': 'Fictional banquet ' + stamp });
const title = 'Fictional reception ' + stamp;
const post = await api('contributor', '/api/posts', {
  channel: 'instagram', audience: 'both', title, caption: 'Fictional independent review fixture.',
  photoAssetId: photoId, sourceVersionIds: [rule.versionId],
});

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
async function enter(role, number, width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: width < 600 ? 'reduce' : 'no-preference' });
  await page.addInitScript(({ role, number }) => {
    sessionStorage.setItem('the-pocket-mock-role', role);
    sessionStorage.setItem('pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-00000000000' + number, '{"state":"done"}');
  }, { role, number });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  return page;
}

async function capture(page, name) {
  if (output) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(output, name + '.png'), fullPage: true });
  }
}

async function checkQuote(page) {
  await page.goto(new URL('/assistant', origin).href);
  const textbox = page.getByRole('textbox', { name: "What are we cookin' up today?" });
  await textbox.fill('How should we introduce the fictional seasonal pairing?');
  await page.getByRole('button', { name: 'Send to AI Advisor' }).click();
  await page.waitForURL(/conversation=/);
  const chatId = new URL(page.url()).searchParams.get('conversation');
  const disclosure = page.getByText('Approved sources (1)', { exact: true });
  await disclosure.click();
  const quote = page.locator('blockquote').filter({ hasText: 'Seasonal cue' });
  await quote.waitFor();
  assert.match(await quote.textContent(), /Use \*\*seasonal pairing\*\*/);
  assert.equal(await quote.locator('a, img').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await api('admin', '/api/assistant/conversations/' + chatId, undefined, 404);
  await capture(page, 'advisor-approved-source-' + page.viewportSize().width);
}

try {
  const contributor = await enter('contributor', 3);
  const approver = await enter('approver', 2);
  await checkQuote(contributor);
  await checkQuote(await enter('contributor', 3, 390));
  const postPath = '/posts/' + post.itemId;
  await contributor.goto(new URL(postPath, origin).href);
  assert.equal(await contributor.getByRole('link', { name: 'Staff Management' }).count(), 0);
  await contributor.getByRole('button', { name: 'Submit for approval' }).click();
  await contributor.getByText('Submitted for approval.', { exact: true }).waitFor();

  await approver.goto(new URL(postPath, origin).href);
  await approver.getByLabel('Note (required to send back or decline)').fill('Please identify the audience without making availability claims.');
  await approver.getByRole('button', { name: 'Ask for changes' }).click();
  await approver.getByText('Sent back for changes.', { exact: true }).waitFor();
  await contributor.reload();
  await contributor.getByText('Changes requested', { exact: true }).waitFor();
  await contributor.getByRole('button', { name: 'Edit', exact: true }).click();
  await contributor.getByLabel('Post text').fill('Revised fictional invitation for local guests.');
  await contributor.getByRole('button', { name: 'Save new version' }).click();
  await contributor.getByRole('heading', { name: 'Current text (version 2)' }).waitFor();
  await contributor.getByRole('button', { name: 'Submit for approval' }).click();
  await contributor.getByText('Submitted for approval.', { exact: true }).waitFor();
  await approver.reload();
  await approver.getByRole('button', { name: 'Approve this version' }).click();
  await approver.getByText('Approved. It is now in Ready to post.', { exact: true }).waitFor();
  await approver.goto(new URL('/ready', origin).href);
  const approved = approver.getByRole('region', { name: title });
  await approved.getByText('Revised fictional invitation for local guests.').waitFor();
  await capture(approver, 'ready-to-post-approved-version');
  await approved.getByLabel('Link to the live post (optional)').fill('https://example.invalid/fictional-post');
  await approved.getByRole('button', { name: 'I posted it' }).click();
  await approver.getByText('"' + title + '" recorded as posted.', { exact: true }).waitFor();
  const detail = await api('contributor', '/api/posts/' + post.itemId);
  assert.equal(detail.status, 'posted');
  assert.equal(detail.versions[0].media.sha256, detail.versions[1].media.sha256);
  assert.notEqual(detail.versions[0].digest, detail.versions[1].digest);

  await contributor.goto(new URL('/visual?asset=' + photoId, origin).href);
  const originalUrl = new URL('/api/visual/assets/' + photoId + '/image', origin);
  const originalHeaders = { Authorization: 'Bearer mock:contributor' };
  const original = Buffer.from(await (await fetch(originalUrl, { headers: originalHeaders })).arrayBuffer());
  const edit = contributor.locator('form').filter({ hasText: 'Ask for an Edit' });
  await edit.getByRole('textbox').fill('Make the photo slightly cooler and preserve the crop.');
  await edit.getByRole('checkbox').check();
  const result = contributor.waitForResponse(res => res.url().endsWith('/api/visual/edit-advice') && res.ok());
  await edit.getByRole('button', { name: 'Suggest adjustments' }).click();
  assert.deepEqual((await (await result).json()).changedFields, ['warmth']);
  await contributor.getByText('Color', { exact: true }).click();
  const warmth = contributor.getByRole('slider', { name: 'Warmth', exact: true });
  const initialWarmth = await warmth.inputValue();
  await edit.getByRole('button', { name: 'Preview suggested adjustments' }).click();
  assert.notEqual(await warmth.inputValue(), initialWarmth);
  await contributor.getByText(/Previewing recommended adjustments/).waitFor();
  await capture(contributor, 'relative-edit-practice');
  await contributor.getByRole('button', { name: 'Show before' }).click();
  await contributor.getByRole('button', { name: 'Show adjustments' }).click();
  await contributor.getByRole('button', { name: 'Undo recommendation preview' }).click();
  assert.equal(await warmth.inputValue(), initialWarmth);

  const waiting = Promise.withResolvers();
  const arrived = Promise.withResolvers();
  let adviceRequests = 0;
  await contributor.route('**/api/visual/edit-advice', async route => {
    adviceRequests++;
    arrived.resolve();
    await waiting.promise;
    await route.continue();
  });
  const exposure = contributor.getByRole('slider', { name: 'Exposure', exact: true });
  await edit.getByRole('textbox').fill('Cool this a little more.');
  await edit.getByRole('button', { name: 'Suggest adjustments' }).click();
  await arrived.promise;
  assert.equal(await edit.getByRole('button', { name: 'Suggest adjustments' }).isDisabled(), true);
  await exposure.fill('0.22');
  await edit.getByRole('textbox').fill('My next edit instruction');
  waiting.resolve();
  await edit.getByText(/Your current edits are preserved/).waitFor();
  assert.equal(adviceRequests, 1);
  assert.equal(await edit.getByRole('button', { name: 'Preview suggested adjustments' }).isDisabled(), true);
  assert.equal(await exposure.inputValue(), '0.22');
  assert.equal(await warmth.inputValue(), initialWarmth);
  assert.equal(await edit.getByRole('textbox').inputValue(), 'My next edit instruction');
  await capture(contributor, 'photo-stale-recommendation');

  await contributor.getByText('More actions', { exact: true }).click();
  await contributor.getByRole('button', { name: /^Prepare (PNG|JPEG)$/ }).click();
  const download = contributor.waitForEvent('download');
  await contributor.getByRole('link', { name: 'Download image' }).click();
  assert.match((await download).suggestedFilename(), /pocket-photo\.(png|jpg)$/);
  const saved = contributor.waitForResponse(res => res.request().method() === 'POST' && res.url().endsWith('/api/visual/assets') && res.status() === 201);
  await contributor.getByRole('button', { name: 'Save edited copy' }).click();
  const derivative = await (await saved).json();
  assert.equal(derivative.parentId, photoId);
  const source = await fetch(originalUrl, { headers: originalHeaders });
  assert.equal(source.status, 200);
  assert.deepEqual(Buffer.from(await source.arrayBuffer()), original);

  const admin = await enter('admin', 1);
  for (const [path, heading] of [
    ['/performance', 'Performance Insights'], ['/knowledge', 'Brand Studio'], ['/staff', 'Staff access'],
    ['/reminders', 'Reminders'], ['/settings', 'Settings'], ['/interviews', 'Brand interviews'],
  ]) {
    await admin.goto(new URL(path, origin).href);
    await admin.getByRole('heading', { name: heading, exact: true }).waitFor();
  }
  const interview = await api('admin', '/api/interviews', {
    label: 'Fictional team interview', intervieweeName: 'Practice manager', notesConsent: true, aiConsent: true, isPractice: true,
  });
  const sessionPath = '/interviews/' + (interview.id ?? interview.sessionId);
  await api('admin', '/api' + sessionPath + '/transcripts', {
    fileName: 'fictional-interview.txt', text: 'Manager: The fictional event used handmade paper menus.',
  });
  await admin.goto(new URL(sessionPath, origin).href);
  await admin.getByText('fictional-interview.txt', { exact: false }).waitFor();
  console.log('Desktop and mobile approved-source grounding, private chat access, cross-role exact-photo approval and manual record, photo preview/undo, delayed stale advice, download, source preservation, administration, performance, reminders, settings and transcript smoke passed.');
} finally {
  await browser.close();
}
