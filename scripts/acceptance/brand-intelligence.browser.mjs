// Run against a fresh, disposable, mock-only practice workspace.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.env.POCKET_ACCEPTANCE_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');

async function api(path, body, expected = 200) {
  const result = await fetch(new URL(path, origin), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer mock:admin', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(result.status, expected, path);
  return result.json();
}

assert.equal((await api('/api/assistant/status')).provider, 'mock');
const stamp = randomUUID().slice(0, 8);
const eventTitle = 'Fictional terrace ' + stamp;
const strategyTitle = 'Fictional campaign ' + stamp;
await api('/api/knowledge', {
  kind: 'fact', title: eventTitle, body: 'The fictional restaurant offers a private terrace. Verify capacity per inquiry.',
  sourceNote: 'Fictional staff confirmation.',
}, 201);
await api('/api/knowledge', {
  kind: 'strategy', title: strategyTitle, body: 'Test a fictional terrace campaign with approved photography.',
}, 201);
const ask = () => api('/api/assistant/ask', { question: 'Can we market the private terrace?' });
assert.ok(!(await ask()).consulted.some(source => source.title.includes(eventTitle)));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
async function enter(role, user, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, acceptDownloads: true });
  await page.addInitScript(({ role, user }) => {
    sessionStorage.setItem('the-pocket-mock-role', role);
    sessionStorage.setItem(`pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-00000000000${user}`, '{"state":"done"}');
  }, { role, user });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  return page;
}

try {
  const page = await enter('admin', 1, 1440);
  page.on('dialog', dialog => dialog.accept());
  const card = (title) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  const search = page.getByRole('searchbox', { name: 'Filter knowledge in this category' });
  await page.goto(new URL('/knowledge?kind=fact', origin).href);
  await page.getByRole('link', { name: 'Brand interview records' }).waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Brand Interviews' }).count(), 0);
  await search.fill('Fictional staff confirmation.');
  await card(eventTitle).getByRole('button', { name: 'Approve exactly as written' }).click();
  await page.getByText('Approved. The assistant will use this version.', { exact: true }).waitFor();
  const grounded = await ask();
  assert.ok(grounded.consulted.some(source => source.title.includes(eventTitle)));
  assert.ok(!grounded.consulted.some(source => source.title.includes(strategyTitle)));

  const setupSummary = page.getByText('Optional marketing setup', { exact: true });
  await setupSummary.click();
  await page.getByRole('button', { name: 'Staff capacity', exact: true }).click();
  await page.getByText('Who can contribute and how much time can the team spend on marketing?', { exact: true }).waitFor();
  const answer = `A fictional team member can contribute after Friday service. ${stamp}`;
  await page.getByRole('textbox', { name: 'Text', exact: true }).fill(answer);
  await page.getByRole('button', { name: 'Save as proposal', exact: true }).click();
  const setup = card('Marketing setup: Staff capacity');
  await setup.getByText(answer, { exact: true }).waitFor();
  await page.reload();
  await setup.getByText(answer, { exact: true }).waitFor();
  await setup.getByText('Version history', { exact: true }).click();
  await setup.getByText('proposed', { exact: true }).waitFor();
  await setupSummary.click();
  await page.getByRole('button', { name: 'Staff capacity · Review', exact: true }).click();
  await setup.waitFor();
  await search.fill('');

  const proposal = card(strategyTitle);
  await proposal.getByText('Explore with P.I.P.A.', { exact: true }).click();
  const saving = page.waitForEvent('download');
  await proposal.getByRole('button', { name: 'Save proposal excerpt' }).click();
  const download = await saving;
  const excerpt = await readFile(await download.path());
  assert.match(excerpt.toString('utf8'), /^Unapproved Brand Studio proposal/);
  await proposal.getByRole('link', { name: 'Open Advisor' }).click();
  const composer = page.getByRole('textbox', { name: "What are we cookin' up today?" });
  await composer.waitFor();
  assert.match(await composer.inputValue(), /unapproved proposal/);
  await page.locator('input[type=file][accept*=".txt"]').setInputFiles({
    name: download.suggestedFilename(), mimeType: 'text/plain', buffer: excerpt,
  });
  await page.getByRole('button', { name: 'Remove ' + download.suggestedFilename() }).waitFor();
  const send = page.getByRole('button', { name: 'Send to AI Advisor' });
  assert.equal(await send.isDisabled(), true);
  await page.getByRole('checkbox', { name: /I may use these files/ }).check();
  const receipt = page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/assistant/ask');
  await send.click();
  const response = await receipt;
  assert.equal(response.status(), 200);
  assert.ok(!(await response.json()).consulted.some(source => source.title.includes(strategyTitle)));
  await page.waitForURL(/conversation=/);
  await page.getByText('Advisor menu', { exact: true }).click();
  await page.getByRole('link', { name: 'Propose a restaurant update' }).click();
  await page.getByRole('button', { name: 'Save as proposal' }).waitFor();

  const viewer = await enter('viewer', 4, 390);
  await viewer.goto(new URL('/knowledge?kind=fact&proposal=1', origin).href);
  await viewer.getByRole('heading', { name: eventTitle }).waitFor();
  assert.equal(await viewer.getByText('Optional marketing setup').count(), 0);
  assert.equal(await viewer.getByRole('button', { name: 'Save as proposal' }).count(), 0);
  assert.equal(await viewer.getByRole('button', { name: 'Approve exactly as written' }).count(), 0);
  console.log('Brand Studio approval, setup persistence, version history, Advisor attachment consent and mobile Viewer permissions passed.');
} finally {
  await browser.close();
}
