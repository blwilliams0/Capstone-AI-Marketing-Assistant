// Run against a fresh, disposable, mock-only practice workspace.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.env.POCKET_ACCEPTANCE_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
const output = process.env.POCKET_CAPTURE_DIR;
if (output) await mkdir(output, { recursive: true });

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
  const page = await browser.newPage({ viewport: { width, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  page.setDefaultTimeout(12_000);
  await page.addInitScript(({ role, user }) => {
    sessionStorage.setItem('the-pocket-mock-role', role);
    sessionStorage.setItem(`pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-00000000000${user}`, '{"state":"done"}');
  }, { role, user });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  return page;
}

async function capture(page, name) {
  if (output) await page.screenshot({ path: join(output, name + '.png'), fullPage: true });
}

try {
  const page = await enter('admin', 1, 1440);
  page.on('dialog', dialog => dialog.accept());
  const card = (title) => page.locator('section').filter({ has: page.locator('summary').getByText(title, { exact: true }) });
  const search = page.getByRole('searchbox', { name: 'Search knowledge', exact: true });
  await page.goto(new URL('/knowledge?kind=fact', origin).href);
  await page.getByRole('link', { name: 'Brand interview records' }).waitFor();
  assert.equal(await page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Brand Interviews' }).count(), 0);
  await search.fill('Fictional staff confirmation.');
  await page.getByLabel('Status', { exact: true }).selectOption('pending');
  await card(eventTitle).waitFor();
  assert.equal(await card(eventTitle).getByRole('button', { name: 'Approve exactly as written' }).isVisible(), false);
  await card(eventTitle).locator('summary').first().click();
  await card(eventTitle).getByRole('button', { name: 'Approve exactly as written' }).click();
  await page.getByText('Approved. The assistant will use this version.', { exact: true }).waitFor();
  const grounded = await ask();
  assert.ok(grounded.consulted.some(source => source.title.includes(eventTitle)));
  assert.ok(!grounded.consulted.some(source => source.title.includes(strategyTitle)));

  await page.getByRole('button', { name: 'Add restaurant fact', exact: true }).click();
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Unfinished fictional fact');
  await page.getByRole('button', { name: 'Close form', exact: true }).click();
  await page.getByRole('button', { name: 'Add restaurant fact', exact: true }).click();
  assert.equal(await page.getByRole('textbox', { name: 'Title', exact: true }).inputValue(), 'Unfinished fictional fact');
  await page.getByRole('button', { name: 'Close form', exact: true }).click();
  const category = page.getByRole('navigation', { name: 'Knowledge categories' });
  await page.goto(new URL('/knowledge', origin).href);
  await category.getByRole('button', { name: 'All knowledge', exact: true, pressed: true }).waitFor();
  await card(strategyTitle).waitFor();
  await capture(page, 'brand-studio-desktop');

  await page.getByRole('button', { name: 'Start marketing setup' }).click();
  const setupDialog = page.getByRole('dialog', { name: 'Let’s get to know The Pocket' });
  await setupDialog.getByRole('button', { name: 'Encourage return visits' }).click();
  await setupDialog.getByRole('button', { name: 'Grow private-event inquiries' }).click();
  assert.match(await setupDialog.getByRole('textbox', { name: 'Your answer' }).inputValue(), /return visits.*private-event inquiries/);
  const answer = 'Fictional priorities and capacity for ' + stamp;
  await setupDialog.getByRole('textbox', { name: 'Your answer' }).fill(answer);
  await capture(page, 'brand-studio-guided-setup');
  await setupDialog.getByRole('button', { name: 'Continue', exact: true }).click();
  await setupDialog.getByRole('button', { name: 'Save and finish later' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Resume marketing setup' }).click();
  await setupDialog.getByText('Question 2 of 7').waitFor();
  await setupDialog.getByRole('button', { name: 'Back' }).click();
  assert.equal(await setupDialog.getByRole('textbox', { name: 'Your answer' }).inputValue(), answer);
  await setupDialog.getByRole('button', { name: 'Continue', exact: true }).click();
  for (let count = 0; count < 6; count++) await setupDialog.getByRole('button', { name: 'Skip', exact: true }).click();
  await setupDialog.getByRole('button', { name: 'Save answers as proposals' }).click();
  await page.getByText('Marketing setup answers saved for review.').waitFor();
  await category.getByRole('button', { name: 'Marketing Strategy', exact: true }).click();
  const setup = card('Marketing setup: Marketing priorities');
  await setup.locator('summary').first().click();
  await setup.getByText('Version history', { exact: true }).click();
  await setup.getByText('proposed', { exact: true }).first().waitFor();
  await setup.getByText(answer, { exact: true }).first().waitFor();

  await category.getByRole('button', { name: 'Visual Standards', exact: true }).click();
  const visual = page.getByRole('region', { name: 'Visual Standards collection' });
  await visual.getByRole('button', { name: 'Add visual standard' }).click();
  await visual.getByText('Take or upload a reference photo', { exact: true }).waitFor();
  await visual.getByLabel('Standard type').selectOption('preset');
  await visual.getByLabel('Name', { exact: true }).fill('Fictional preset ' + stamp);
  await visual.getByLabel('Category or intended context').fill('Fictional treatment');
  await visual.getByLabel('Rationale').fill('Verified only in a disposable workspace.');
  await visual.getByRole('button', { name: 'Save proposal' }).click();
  await visual.getByText('Proposal saved for management review.').waitFor();
  await visual.getByText('Fictional preset ' + stamp, { exact: false }).first().waitFor();
  assert.equal(await visual.getByLabel('Rationale').count(), 0);
  await category.getByRole('button', { name: 'Marketing Strategy', exact: true }).click();
  const proposal = card(strategyTitle);
  await proposal.locator('summary').first().click();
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
  await page.getByRole('button', { name: 'Copy response' }).last().click();
  await page.getByText('Response copied.').waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /Cited Brand Studio evidence/);
  assert.match(copied, /Fictional terrace/);
  await page.reload();
  await page.getByText(/Approved sources/).last().click();
  await page.getByText('Approved knowledge consulted').last().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Show full response' }).count(), 0);

  await composer.fill('The next unsent message stays here.');
  await page.getByText('Advisor menu', { exact: true }).click();
  await page.getByRole('button', { name: 'Propose a restaurant update' }).click();
  const manual = page.getByRole('dialog', { name: 'Propose a restaurant update' });
  await manual.getByRole('button', { name: 'Close', exact: true }).click();
  assert.equal(await composer.inputValue(), 'The next unsent message stays here.');
  await page.goto(new URL('/assistant', origin).href);
  await composer.fill("Just so you know, we're going to focus on a fictional community supper.");
  await send.click();
  const preview = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Suggested knowledge update' }) });
  await preview.waitFor();
  await capture(page, 'advisor-proposal-preview');
  assert.equal(await preview.getByRole('button', { name: 'Save proposal' }).isDisabled(), true);
  await composer.fill('This unsent message also stays here.');
  await preview.getByRole('button', { name: 'Edit or revise an existing record' }).click();
  const target = preview.getByLabel('Add or revise');
  await target.getByRole('option', { name: strategyTitle }).waitFor({ state: 'attached' });
  await target.selectOption({ label: strategyTitle });
  await preview.getByRole('textbox', { name: 'Proposed wording' }).fill('A fictional revised community supper for review.');
  await preview.getByRole('checkbox').check();
  await preview.getByRole('button', { name: 'Save proposal', exact: true }).click();
  await page.getByRole('link', { name: 'Open Brand Studio record' }).last().waitFor();
  assert.equal(await composer.inputValue(), 'This unsent message also stays here.');
  await page.reload();
  await page.getByRole('link', { name: 'Open Brand Studio record' }).last().waitFor();
  await composer.fill('Our marketing priority is a fictional winter supper.');
  await send.click();
  await preview.getByRole('button', { name: 'Not now' }).click();
  await page.reload();
  await page.getByText('Our marketing priority is a fictional winter supper.', { exact: true }).waitFor();
  assert.equal(await preview.count(), 0);

  const documentQuote = 'Fictional Sunday service begins at 5 pm.';
  const documentName = 'fictional-current-hours.txt';
  const simulateDocumentDraft = async (route) => {
    const original = await route.fetch();
    assert.equal(original.status(), 200);
    const [documentId] = route.request().postDataJSON().documentIds;
    await route.fulfill({ response: original, json: { ...await original.json(), knowledgeSuggestions: [{ submissionId: randomUUID(),
      kind: 'fact', title: 'Fictional Sunday hours ' + stamp, body: documentQuote,
      evidence: { documentId, name: documentName, location: 'Line 1', quote: documentQuote } }] } });
  };
  await page.route('**/api/assistant/ask', simulateDocumentDraft);
  await composer.fill('Identify the changes supported by this document.');
  await page.locator('input[type=file][accept*=".txt"]').setInputFiles({ name: documentName, mimeType: 'text/plain', buffer: Buffer.from(documentQuote) });
  await page.getByRole('button', { name: 'Remove ' + documentName }).waitFor();
  await page.getByRole('checkbox', { name: /I may use these files/ }).check();
  await send.click();
  await preview.getByText(documentName + ' · Line 1', { exact: true }).waitFor();
  await preview.getByRole('checkbox').check();
  const savedDocument = page.waitForResponse(result => result.request().method() === 'POST'
    && new URL(result.url()).pathname === '/api/assistant/knowledge-proposals');
  await preview.getByRole('button', { name: 'Save proposal', exact: true }).click();
  assert.equal((await savedDocument).status(), 201);
  const library = await api('/api/knowledge');
  assert.match(library.items.find(item => item.title === 'Fictional Sunday hours ' + stamp).pending[0].sourceNote, /fictional-current-hours.txt, Line 1/);
  await page.unroute('**/api/assistant/ask', simulateDocumentDraft);

  const viewer = await enter('viewer', 4, 390);
  await viewer.goto(new URL('/knowledge?kind=fact&proposal=1', origin).href);
  await viewer.getByText(eventTitle, { exact: true }).waitFor();
  assert.equal(await viewer.getByRole('button', { name: /marketing setup/ }).count(), 0);
  assert.equal(await viewer.getByRole('button', { name: 'Save as proposal' }).count(), 0);
  assert.equal(await viewer.getByRole('button', { name: 'Approve exactly as written' }).count(), 0);
  assert.equal(await viewer.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await capture(viewer, 'brand-studio-mobile');
  console.log('Brand Studio filters, collapsed records, approvals, setup resume, source copy/reload, visual standard entry, Advisor revision, exact document evidence and mobile Viewer passed.');
} finally {
  await browser.close();
}
