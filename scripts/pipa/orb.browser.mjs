/* Run against an isolated mock-mode web preview. PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE are optional. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PIPA_PREVIEW_URL || 'http://127.0.0.1:5188';
const output = process.env.PIPA_CAPTURE_DIR;
const start = { name: 'Let me show you around' };
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

async function open(browser, options = {}, role = 'admin') {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());
  await page.addInitScript(value => sessionStorage.setItem('the-pocket-mock-role', value), role);
  return page;
}

async function capture(page, name) {
  if (output) await page.screenshot({ path: join(output, name + '.png') });
}

async function ready(page, live = true) {
  await page.locator(`.pipa-glass[data-live="${live}"][data-paused="false"]`).waitFor();
  await page.locator('.pipa-glass-still img').evaluate(image => image.decode());
  await page.evaluate(() => document.fonts.ready);
}

async function checkDesktop(browser) {
  const page = await open(browser);
  const requests = [];
  const errors = [];
  page.on('request', request => { if (request.method() === 'POST') requests.push(new URL(request.url()).pathname); });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Show full introduction' }).focus();
  await page.keyboard.press('Space');
  const button = dialog.getByRole('button', start);
  await button.waitFor();
  assert.ok(await button.evaluate(element => element === document.activeElement));
  await ready(page);
  await capture(page, 'welcome-desktop');

  const began = Date.now();
  await page.keyboard.press('Enter');
  assert.ok(await button.isDisabled());
  await page.locator('.pipa-handoff[data-handoff="true"]').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Exit tour' }).count(), 0);
  // Sample the actual interpolation so a timer or crossfade alone can't satisfy the check.
  const handoff = await page.locator('.pipa-handoff').evaluate(element => {
    const art = element.querySelector('.pipa-handoff-art');
    const marker = element.querySelector('.pipa-handoff-marker');
    const animations = [art.getAnimations()[0], marker.getAnimations()[0]];
    const playbackTimes = animations.map(animation => animation.currentTime);
    const seek = time => animations.forEach(animation => { animation.currentTime = time; });
    const scale = () => new DOMMatrix(getComputedStyle(art).transform).a;
    const x = () => marker.getBoundingClientRect().x;
    // Sample known points on the shared animation timeline. Wall-clock sleeps can
    // overrun the transition under CI load and measure a detached marker.
    animations.forEach(animation => animation.pause());
    try {
      seek(0);
      const initial = scale();
      const startX = x();
      seek(755);
      const contracted = scale();
      const appearance = getComputedStyle(marker.querySelector('.pipa-orb'));
      const markerStyle = [appearance.backgroundImage, appearance.boxShadow, appearance.width];
      seek(1100);
      return { initial, contracted, markerStyle, traveled: x() - startX };
    } finally {
      animations.forEach((animation, index) => {
        animation.currentTime = playbackTimes[index];
        animation.play();
      });
    }
  });
  assert.ok(handoff.initial > .93 && handoff.contracted < .34, JSON.stringify(handoff));
  assert.ok(handoff.traveled > 25, JSON.stringify(handoff));
  await page.getByRole('button', { name: 'Exit tour' }).waitFor({ timeout: 3500 });
  const elapsed = Date.now() - began;
  assert.ok(elapsed >= 1050, `Tour began at ${elapsed} ms`);
  assert.deepEqual(handoff.markerStyle, await page.locator('.pipa-marker .pipa-orb').evaluate(node => {
    const style = getComputedStyle(node);
    return [style.backgroundImage, style.boxShadow, style.width];
  }));
  const tour = page.locator('[data-studio-guidance="tour"]');
  assert.match(await tour.innerText(), /Step 1 \/ 18/);
  await page.locator('.pipa-spotlight').waitFor();
  await capture(page, 'guided-tour-desktop');
  await tour.getByRole('button', { name: 'Next', exact: true }).click();
  assert.match(await tour.innerText(), /Start with an idea/);
  await tour.getByRole('button', { name: 'Back', exact: true }).click();
  assert.match(await tour.innerText(), /See what’s happening today/);
  await tour.getByRole('button', { name: 'Exit tour' }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Resume tour' }).click();
  assert.match(await tour.innerText(), /Step 1 \/ 18/);
  await tour.getByRole('button', { name: 'Skip tour' }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Replay introduction and tour' }).click();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();

  await page.goto(base + '/assistant');
  await ready(page);
  await capture(page, 'advisor-desktop');
  assert.equal(await page.getByRole('heading', { name: 'P.I.P.A.' }).evaluate(node => getComputedStyle(node).fontStyle), 'italic');
  const detail = await page.locator('.pipa-glass').evaluate(async art => {
    const wisps = [...art.querySelectorAll('.pipa-glass-wisp')];
    const nodes = [...wisps, ...art.querySelectorAll('.pipa-glass-breath, .pipa-glass-light')];
    const timing = nodes.map(node => node.getAnimations()[0].effect.getTiming());
    const transform = () => nodes.map(node => getComputedStyle(node).transform);
    const first = transform();
    await new Promise(resolve => setTimeout(resolve, 430));
    return { periods: timing.map(t => t.duration), changed: transform().map((value, i) => value !== first[i]),
      urls: [...art.querySelectorAll('img')].map(image => image.currentSrc) };
  });
  assert.equal(new Set(detail.periods.slice(0, 10)).size, 10);
  assert.equal(detail.periods[10], 5800);
  assert.equal(detail.urls.length, 14);
  assert.ok(detail.changed.every(Boolean));

  const samples = await page.evaluate(async () => {
    const frames = [];
    const started = performance.now();
    await new Promise(resolve => {
      function sample(t) {
        frames.push(t);
        if (t - started < 1500) requestAnimationFrame(sample);
        else resolve();
      }
      requestAnimationFrame(sample);
    });
    const elapsed = frames.at(-1) - frames[0];
    const intervals = frames.slice(1).map((time, index) => time - frames[index]).sort((a,b) => a-b);
    return { frames: frames.length, elapsed, p95ms: intervals[Math.floor(intervals.length * .95)],
      artworkTransfer: performance.getEntriesByType('resource').filter(r => r.name.includes('brand/pipa-orb/')).reduce((bytes, r) => bytes + r.encodedBodySize, 0) };
  });
  const live = page.locator('.pipa-glass');
  await live.evaluate(node => { node.style.translate = '0 1700px'; });
  await page.locator('.pipa-glass[data-paused="true"]').waitFor({ state: 'attached' });
  await live.evaluate(node => { node.style.translate = ''; });
  await ready(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('.pipa-glass[data-paused="true"]').waitFor();
  assert.equal(await live.locator('.pipa-glass-wisp').first().evaluate(node => getComputedStyle(node).animationPlayState), 'paused');
  await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  await ready(page);
  assert.deepEqual(requests.filter(path => path.startsWith('/api/assistant')), []);

  let finish;
  const hold = new Promise(resolve => { finish = resolve; });
  await page.route('**/api/assistant/ask', async route => {
    await hold;
    await route.fulfill({ status: 503, json: { error: 'Isolated browser verification', reason: 'disabled' } });
  });
  try {
    const input = page.getByRole('textbox', { name: "What are we cookin' up today?" });
    await input.fill('A fictional practice question');
    const original = await page.locator('.advisor-welcome .pipa-glass').boundingBox();
    await page.getByRole('button', { name: 'Send to AI Advisor' }).click();
    await page.locator('.studio-spoon').waitFor();
    const avatar = page.locator('.pipa-chat-avatar');
    await avatar.evaluate(image => image.decode());
    await page.locator('[data-pipa-docking]').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.advisor-welcome .pipa-glass').count(), 0);
    const docked = await avatar.boundingBox();
    assert.ok(docked.y < original.y && Math.abs(docked.width - 36) < .1);
    await capture(page, 'advisor-active-desktop');
  } finally {
    finish();
  }
  assert.equal(requests.filter(path => path === '/api/assistant/ask').length, 1);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(JSON.stringify({ desktop: 'pass', handoffMs: elapsed, travelPx: Math.round(handoff.traveled), periodsMs: detail.periods, ...samples }));
}

async function checkFallbacks(browser) {
  const reduced = await open(browser, { ...mobile, reducedMotion: 'reduce' });
  await reduced.goto(base);
  await ready(reduced, false);
  assert.equal(await reduced.locator('.pipa-glass-layers').count(), 0);
  await capture(reduced, 'welcome-reduced-motion-mobile');
  await reduced.getByRole('button', start).click();
  await reduced.getByRole('button', { name: 'Exit tour' }).waitFor({ timeout: 750 });
  await reduced.close();

  const phone = await open(browser, mobile);
  await phone.goto(base);
  await ready(phone);
  await phone.getByRole('button', start).waitFor();
  await capture(phone, 'welcome-mobile');
  await phone.getByRole('button', start).click();
  await phone.locator('.pipa-handoff[data-handoff="true"]').waitFor();
  await phone.getByRole('button', { name: 'Skip', exact: true }).click();
  await phone.waitForTimeout(1500);
  assert.equal(await phone.getByRole('button', { name: 'Exit tour' }).count(), 0);
  await phone.goto(base + '/assistant');
  await ready(phone);
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await capture(phone, 'advisor-mobile');
  await phone.close();

  const broken = await open(browser);
  await broken.route('**/brand/pipa-orb/wisp-04.webp', route => route.abort());
  await broken.goto(base);
  await broken.getByRole('button', start).waitFor();
  await ready(broken, false);
  assert.equal(await broken.locator('.pipa-glass-still').evaluate(node => getComputedStyle(node).visibility), 'visible');
  await broken.addStyleTag({ content: '.pipa-handoff-marker { animation: none !important; }' });
  await broken.getByRole('button', start).click();
  await broken.getByRole('button', { name: 'Exit tour' }).waitFor({ timeout: 1800 });
  await broken.close();

  const employee = await open(browser, { reducedMotion: 'reduce' }, 'viewer');
  await employee.goto(base);
  await employee.getByRole('button', start).click();
  const tour = employee.locator('[data-studio-guidance="tour"]');
  assert.doesNotMatch(await tour.innerText(), /Step 1 \/ 18/);
  await employee.close();
  console.log('Mobile, reduced motion, cancellation, missing layer, animation watchdog and role-specific step counts passed.');
}

async function main() {
  if (output) await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ['--no-sandbox'] });
  try {
    await checkDesktop(browser);
    await checkFallbacks(browser);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
