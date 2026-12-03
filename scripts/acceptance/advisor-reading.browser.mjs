// Requires disposable mock auth, approved test knowledge, long answers for "Long reading fixture" and a proposal for "Proposal reading fixture".
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const screenshot = process.env.POCKET_ADVISOR_SCREENSHOTS;
const origin = new URL(process.env.POCKET_ACCEPTANCE_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
assert.equal((await fetch(new URL('/api/assistant/status', origin), { headers: { Authorization: 'Bearer mock:admin' } })
  .then(response => response.json())).provider, 'mock');

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
async function enter(mobile = false) {
  const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 850 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: mobile ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(25_000);
  page.setDefaultNavigationTimeout(45_000);
  await page.addInitScript(() => {
    sessionStorage.setItem('the-pocket-mock-role', 'admin');
    sessionStorage.setItem('pocket.pipa.onboarding.v1.00000000-0000-0000-0000-00000000d3a0.00000000-0000-0000-0000-000000000001', '{"state":"done"}');
  });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort());
  return page;
}

function controls(page) {
  const transcript = page.locator('.advisor-transcript');
  const composer = page.getByRole('textbox', { name: "What are we cookin' up today?" });
  const question = (text) => transcript.getByText(text, { exact: true });
  const position = () => transcript.evaluate(element => element.scrollTop);
  const relative = (text) => question(text).evaluate(element => element.getBoundingClientRect().top - element.closest('.advisor-transcript').getBoundingClientRect().top);
  const waitNearTop = (text) => page.waitForFunction(value => {
    const port = document.querySelector('.advisor-transcript');
    const message = [...port.querySelectorAll('[data-advisor-turn] p')].find(node => node.textContent === value);
    if (!message) return false;
    const offset = message.getBoundingClientRect().top - port.getBoundingClientRect().top;
    return offset >= 0 && offset <= 60;
  }, text);
  async function send(text) {
    const started = Promise.withResolvers();
    const release = Promise.withResolvers();
    const handler = async (route) => { started.resolve(); await release.promise; await route.continue(); };
    await page.route('**/api/assistant/ask', handler, { times: 1 });
    await composer.fill(text);
    await page.getByRole('button', { name: 'Send to AI Advisor' }).click();
    await started.promise;
    return () => release.resolve();
  }
  return { transcript, question, position, relative, waitNearTop, send };
}

try {
  const desktop = await enter();
  const view = controls(desktop);
  await desktop.goto(new URL('/assistant', origin).href);
  const arrow = desktop.getByRole('button', { name: 'Jump to latest' });
  await arrow.waitFor({ state: 'hidden' });
  const first = 'Long reading fixture one';
  const release = await view.send(first);
  await view.waitNearTop(first);
  await desktop.getByRole('button', { name: 'Stop waiting' }).waitFor();
  release();
  await desktop.waitForURL(/conversation=/);
  const beforeFull = await desktop.getByRole('button', { name: 'Show full response' }).evaluate(button => {
    const port = button.closest('.advisor-transcript');
    const submitted = button.closest('[data-advisor-turn]').querySelector('p');
    const start = submitted.getBoundingClientRect().top - port.getBoundingClientRect().top;
    button.click();
    return start;
  });
  await view.waitNearTop(first);
  assert.ok(Math.abs(await view.relative(first) - beforeFull) <= 18, 'Showing the full answer should preserve the reading position.');
  await arrow.waitFor();
  const geometry = await arrow.boundingBox();
  const input = await view.transcript.locator('xpath=following-sibling::*[1]').boundingBox();
  assert.ok(Math.abs(geometry.x + geometry.width / 2 - (input.x + input.width / 2)) <= 2);
  assert.ok(geometry.y + geometry.height < input.y);
  if (screenshot) await desktop.screenshot({ path: screenshot + '/advisor-floating-arrow.png' });
  await arrow.focus();
  await desktop.keyboard.press('Enter');
  await desktop.waitForFunction(() => {
    const port = document.querySelector('.advisor-transcript');
    const tail = [...port.querySelectorAll('p')].find(node => node.textContent.startsWith('Fictional paragraph 24.'));
    return tail && tail.getBoundingClientRect().bottom <= port.getBoundingClientRect().bottom + 1;
  });
  await arrow.waitFor({ state: 'hidden' });
  assert.equal(await view.transcript.evaluate(node => node === document.activeElement), true);
  await desktop.getByText('Approved sources (1)', { exact: true }).click();
  await desktop.getByText('Approved knowledge consulted', { exact: true }).waitFor();
  await arrow.waitFor();
  await arrow.click();
  await arrow.waitFor({ state: 'hidden' });

  const second = 'Long reading fixture two';
  const finish = await view.send(second);
  await view.waitNearTop(second);
  await view.transcript.hover();
  await desktop.mouse.wheel(0, -560);
  await desktop.waitForFunction(() => {
    const port = document.querySelector('.advisor-transcript');
    const node = [...port.querySelectorAll('[data-advisor-turn] p')].find(p => p.textContent === 'Long reading fixture two');
    return node && node.getBoundingClientRect().top > port.getBoundingClientRect().top + 160;
  });
  const manual = await view.position();
  finish();
  await desktop.getByText('Fictional paragraph 24. Long reading fixture two.', { exact: true }).waitFor();
  assert.ok(Math.abs(await view.position() - manual) < 40, 'Response arrival should preserve upward scrolling.');
  const conversation = new URL(desktop.url()).search;
  await desktop.getByRole('link', { name: 'At a Glance', exact: true }).click();
  await desktop.getByRole('link', { name: 'AI Advisor', exact: true }).click();
  await desktop.waitForURL(url => url.search === conversation);
  await view.question(second).waitFor();
  assert.ok(Math.abs(await view.position() - manual) < 120, 'Reopening should restore the reading position.');
  assert.equal(await desktop.locator('[data-revealing=true]').count(), 0);

  await arrow.click();
  await arrow.waitFor({ state: 'hidden' });
  await desktop.waitForFunction(() => {
    const port = document.querySelector('.advisor-transcript');
    const tail = [...port.querySelectorAll('[data-advisor-turn]')].at(-1).firstElementChild;
    return tail.getBoundingClientRect().bottom <= port.getBoundingClientRect().bottom + 2;
  });

  const mobile = await enter(true);
  const phone = controls(mobile);
  await mobile.goto(new URL('/assistant', origin).href);
  const short = 'Short reading fixture';
  const finishShort = await phone.send(short);
  await phone.waitNearTop(short);
  finishShort();
  await mobile.waitForURL(/conversation=/);
  await mobile.getByRole('button', { name: 'Copy response' }).waitFor();
  await phone.waitNearTop(short);
  assert.equal(await mobile.locator('[data-revealing=true]').count(), 0);
  const mobileArrow = mobile.getByRole('button', { name: 'Jump to latest' });
  await mobileArrow.waitFor({ state: 'hidden' });
  const beforeResize = await phone.relative(short);
  await mobile.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: 520 });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await mobile.waitForFunction(() => document.querySelector('.advisor-workspace').style.getPropertyValue('--advisor-viewport') === '520px');
  assert.ok(Math.abs(await phone.relative(short) - beforeResize) <= 24, 'Simulated mobile keyboard should preserve the question position.');
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const proposal = 'Proposal reading fixture';
  (await phone.send(proposal))();
  await mobile.getByRole('heading', { name: 'Suggested knowledge update' }).waitFor();
  await mobileArrow.waitFor();
  await mobileArrow.tap();
  await mobileArrow.waitFor({ state: 'hidden' });
  await mobile.getByRole('button', { name: 'Edit or revise an existing record' }).tap();
  await mobile.getByLabel('Proposed wording').waitFor();
  await mobileArrow.waitFor();
  await mobileArrow.tap();
  await mobileArrow.waitFor({ state: 'hidden' });

  await desktop.goto(new URL('/settings', origin).href);
  const recall = desktop.getByRole('checkbox', { name: 'Remember previous conversations' });
  await recall.waitFor();
  await desktop.waitForFunction(() => {
    const input = document.querySelector('#conversation-recall-help')?.previousElementSibling?.querySelector('input');
    return input && !input.disabled;
  });
  assert.equal(await recall.isChecked(), false);
  await recall.focus();
  await desktop.keyboard.press('Space');
  await desktop.getByText('Conversation memory is on.', { exact: true }).waitFor();
  await desktop.reload();
  await recall.waitFor();
  await desktop.waitForFunction(() => document.getElementById('conversation-recall-help')?.previousElementSibling?.querySelector('input')?.checked);
  if (screenshot) {
    await recall.scrollIntoViewIfNeeded();
    await desktop.screenshot({ path: screenshot + '/advisor-remember-conversations.png' });
  }
  const submitFixture = text => fetch(new URL('/api/assistant/ask', origin),
    { method: 'POST', headers: { Authorization: 'Bearer mock:admin', 'Content-Type': 'application/json' }, body: JSON.stringify({ question: text }) });
  const earlier = await submitFixture('Fictional saffron newsletter campaign for private events.').then(res => res.json());
  const follow = await submitFixture('Continue the saffron newsletter campaign we discussed.').then(res => res.json());
  assert.deepEqual(follow.personalReferences, [earlier.conversationId]);
  await desktop.goto(new URL('/assistant?conversation=' + follow.conversationId, origin).href);
  await desktop.getByRole('link', { name: 'Earlier conversation' }).click();
  await desktop.waitForURL(url => url.searchParams.get('conversation') === earlier.conversationId);
  await desktop.getByText('Fictional saffron newsletter campaign for private events.', { exact: true }).waitFor();
  await desktop.getByText('Advisor menu', { exact: true }).click();
  await desktop.getByText('Recent Chats', { exact: true }).click();
  desktop.once('dialog', dialog => dialog.accept());
  await desktop.getByRole('button', { name: 'Delete current conversation' }).click();
  await desktop.waitForURL(url => url.pathname === '/assistant' && !url.searchParams.has('conversation'));
  await desktop.goto(new URL('/settings', origin).href);
  await desktop.waitForFunction(() => document.querySelector('#conversation-recall-help')?.previousElementSibling?.querySelector('input')?.checked);
  await recall.click();
  await desktop.getByText('Conversation memory is off.', { exact: true }).waitFor();
  assert.equal(await recall.isChecked(), false);
  console.log('Advisor Chromium verification passed for desktop keyboard, mobile touch and reduced motion, reading position, reveal, sources, proposal expansion, restoration, viewport resize and opt-in history links.');
} finally { await browser.close(); }
