// Use a disposable practice database and the mock provider.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.POCKET_ACCEPTANCE_URL || 'http://127.0.0.1:5193';
const account = { Authorization: 'Bearer mock:admin' };
const stamp = randomUUID().slice(0, 6);
const format = (day) => new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(day + 'T00:00:00Z'));
const today = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'America/Los_Angeles' }).format(new Date());
const date = new Date(today + 'T00:00:00Z');
date.setUTCDate(date.getUTCDate() + 1);
const selected = date.toISOString().slice(0, 10);

async function post(path, body, headers = {}) {
  const response = await fetch(base + path, { method: 'POST', headers: { ...account,
    'Content-Type': Buffer.isBuffer(body) ? 'image/jpeg' : 'application/json', ...headers },
  body: Buffer.isBuffer(body) ? body : JSON.stringify(body) });
  assert.ok(response.ok, path + ' ' + response.status + ' ' + await response.clone().text().then(text => text.slice(0, 200)));
  return response.json();
}

const status = await fetch(base + '/api/assistant/status', { headers: account }).then(response => response.json());
assert.equal(status.provider, 'mock');
const event = await post('/api/planning', { kind: 'event', title: 'Fictional content review ' + stamp, day: selected,
  time: '11:00', endTime: '12:00', visibility: 'team', notes: 'Fictional agenda description ' + stamp });
const picture = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#473f32' } }).jpeg().toBuffer();
const photo = await post('/api/visual/assets', picture, { 'X-Photo-Id': randomUUID(), 'X-Photo-Label': 'Fictional study ' + stamp });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
const quiet = 'Looking for an Instagram caption';
const unsent = 'Unsent notes for the next reply';

async function enter(viewport) {
  const page = await browser.newPage({ viewport });
  await page.addInitScript(() => {
    sessionStorage.setItem('the-pocket-mock-role', 'admin');
    sessionStorage.setItem('pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-000000000001', '{"state":"done"}');
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  return page;
}

async function agenda(page) {
  await page.goto(base + '/calendar');
  const rail = page.getByRole('complementary', { name: 'Daily agenda and marketing opportunities' });
  await rail.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  if (today.slice(0, 7) !== selected.slice(0, 7)) {
    await page.getByRole('button', { name: 'Next month' }).click();
    await rail.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  }
  await page.getByRole('button', { name: format(selected), exact: true }).click();
  await rail.getByRole('heading', { name: format(selected) }).waitFor();
  await rail.getByText('Fictional agenda description ' + stamp).waitFor();
  assert.match(await rail.innerText(), /11:00 AM–12:00 PM/);
  await rail.getByRole('link', { name: new RegExp('Fictional content review ' + stamp) }).click();
  await page.getByRole('heading', { name: event.title ?? 'Fictional content review ' + stamp }).first().waitFor();
  await rail.getByRole('button', { name: 'Back to Today' }).click();
  await rail.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

try {
  const desktop = await enter({ width: 1440, height: 900 });
  await agenda(desktop);
  await desktop.goto(base + '/');
  const textbox = desktop.getByRole('textbox', { name: "What are we cookin' up today?" });
  const send = desktop.getByRole('button', { name: 'Send to AI Advisor' });
  const calendarLink = desktop.locator('a[href="/calendar"]').first();
  const advisorLink = desktop.locator('a[href="/assistant"]').first();
  await textbox.fill(quiet);
  await send.click();
  await desktop.waitForURL(/conversation=/);
  await desktop.getByText(quiet, { exact: true }).waitFor();
  const conversation = desktop.url();
  await textbox.fill(unsent);
  await desktop.locator('input[type=file][accept*=".txt"]').setInputFiles({
    name: 'fictional-draft.txt', mimeType: 'text/plain', buffer: Buffer.from('Fictional record for navigation acceptance'),
  });
  await desktop.getByRole('button', { name: 'Remove fictional-draft.txt' }).waitFor();
  await calendarLink.click();
  await desktop.getByRole('heading', { name: 'Calendar', exact: true }).waitFor();
  await advisorLink.click();
  await desktop.waitForURL(conversation);
  await desktop.waitForFunction(value => Array.from(document.querySelectorAll('textarea')).find(node => node.getAttribute('aria-label')?.includes('cookin'))?.value === value, unsent);
  assert.equal(await textbox.inputValue(), unsent);
  await desktop.getByRole('button', { name: 'Remove fictional-draft.txt' }).click();
  await desktop.getByText('Advisor menu', { exact: true }).click();
  await desktop.getByText('Recent Chats', { exact: true }).click();
  await desktop.getByText('Social copy and captions', { exact: true }).first().waitFor();
  const edit = desktop.getByRole('button', { name: /Edit description for/ }).first();
  await edit.click();
  await desktop.getByRole('textbox', { name: 'Conversation description' }).fill('Fictional edited subtitle');
  await desktop.getByRole('button', { name: 'Save', exact: true }).click();
  await desktop.getByText('Fictional edited subtitle', { exact: true }).waitFor();
  await desktop.getByRole('button', { name: 'New conversation' }).click();
  await desktop.getByRole('heading', { name: 'P.I.P.A.', exact: true }).waitFor();
  const deferred = Promise.withResolvers();
  let dispatched = 0;
  await desktop.route('**/api/assistant/ask', async route => {
    dispatched++;
    await deferred.promise;
    await route.continue();
  });
  const pending = 'Fictional campaign follow-up';
  await textbox.fill(pending);
  await send.click();
  await desktop.getByText(pending, { exact: true }).waitFor();
  await desktop.locator('.studio-spoon').waitFor();
  await calendarLink.click();
  await desktop.getByRole('heading', { name: 'Calendar', exact: true }).waitFor();
  await advisorLink.click();
  await desktop.locator('.studio-spoon').waitFor();
  deferred.resolve();
  await desktop.waitForURL(/conversation=/);
  await desktop.locator('.studio-spoon').waitFor({ state: 'hidden' });
  assert.equal(dispatched, 1);
  await calendarLink.click();
  await desktop.getByRole('heading', { name: 'Calendar', exact: true }).waitFor();
  await desktop.clock.setFixedTime(new Date(Date.now() + 31 * 60_000));
  await advisorLink.click();
  await desktop.getByRole('heading', { name: 'P.I.P.A.', exact: true }).waitFor();
  assert.equal(new URL(desktop.url()).search, '');
  await desktop.clock.setFixedTime(new Date());
  await desktop.goto(base + '/visual?asset=' + photo.id);
  const close = desktop.getByRole('button', { name: 'Close photo editor' });
  if (!await close.count()) {
    await desktop.getByRole('button', { name: 'Media Library', exact: true }).click();
    await desktop.getByRole('button', { name: new RegExp('Fictional study ' + stamp) }).click();
  }
  await desktop.getByRole('button', { name: 'Next preset' }).click();
  await close.click();
  await desktop.getByRole('group', { name: 'Unsaved adjustments' }).waitFor();
  await desktop.getByRole('button', { name: 'Cancel', exact: true }).click();
  await close.click();
  await desktop.getByRole('button', { name: 'Save and close editor' }).click();
  await close.waitFor({ state: 'hidden' });
  const albums = await fetch(base + '/api/visual/assets', { headers: account }).then(response => response.json());
  assert.ok(albums.assets.some(asset => asset.parentId === photo.id));
  assert.ok(albums.assets.some(asset => asset.id === photo.id));
  console.log('Desktop agenda, At a Glance send, Advisor draft and attachment restoration, subtitle editing, New conversation, pending request continuity, inactivity expiry, and Save and close passed.');

  const mobile = await enter({ width: 390, height: 844 });
  await agenda(mobile);
  await mobile.goto(base + '/visual');
  await mobile.getByRole('button', { name: 'Media Library', exact: true }).click();
  await mobile.getByRole('button', { name: new RegExp('Fictional study ' + stamp + ' Source photo') }).click();
  const mobileClose = mobile.getByRole('button', { name: 'Close photo editor' });
  await mobileClose.click();
  await mobileClose.waitFor({ state: 'hidden' });
  console.log('Mobile selected agenda and clean photo deselection passed.');
} finally {
  await browser.close();
}
