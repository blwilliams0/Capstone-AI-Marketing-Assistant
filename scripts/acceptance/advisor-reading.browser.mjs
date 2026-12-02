// Requires disposable mock auth and a fixture provider that returns 24 paragraphs for "Long reading fixture".
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const origin = new URL(process.env.POCKET_ACCEPTANCE_URL);
assert.equal(origin.protocol, 'http:');
assert.equal(origin.hostname, '127.0.0.1');
assert.equal((await fetch(new URL('/api/assistant/status', origin), { headers: { Authorization: 'Bearer mock:admin' } })
  .then(response => response.json())).provider, 'mock');

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
async function enter(mobile = false) {
  const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 850 } : { width: 1440, height: 900 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: mobile ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(12_000);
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
  const first = 'Long reading fixture one';
  const release = await view.send(first);
  await view.waitNearTop(first);
  await desktop.getByRole('button', { name: 'Stop waiting' }).waitFor();
  release();
  await desktop.waitForURL(/conversation=/);
  await desktop.locator('[data-revealing=true]').waitFor();
  await view.waitNearTop(first);
  const start = await view.relative(first);
  await desktop.getByRole('button', { name: 'Show full response' }).click();
  assert.ok(Math.abs(await view.relative(first) - start) <= 18, 'Showing the full answer should preserve the reading position.');
  await desktop.getByRole('button', { name: 'Jump to latest' }).click();
  await desktop.waitForFunction(() => {
    const port = document.querySelector('.advisor-transcript');
    const tail = [...port.querySelectorAll('p')].find(node => node.textContent.startsWith('Fictional paragraph 24.'));
    return tail && tail.getBoundingClientRect().bottom <= port.getBoundingClientRect().bottom + 1;
  });
  await desktop.getByText('Approved sources (1)', { exact: true }).click();
  await desktop.getByText('Approved knowledge consulted', { exact: true }).waitFor();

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
  const beforeResize = await phone.relative(short);
  await mobile.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: 520 });
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await mobile.waitForFunction(() => document.querySelector('.advisor-workspace').style.getPropertyValue('--advisor-viewport') === '520px');
  assert.ok(Math.abs(await phone.relative(short) - beforeResize) <= 24, 'Simulated mobile keyboard should preserve the question position.');
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  console.log('Advisor desktop and mobile reading position, progressive and full reveal, sources, manual scroll, jump, restoration and viewport resize passed.');
} finally { await browser.close(); }
