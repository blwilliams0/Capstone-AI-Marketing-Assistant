// Fails if the built web bundle contains server-only secrets or the dev mock sign-in.
// Run after `npm run build`:  npm run check:bundle
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/web/dist');
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
})(dist);

const forbidden = [
  [/sb_secret_[A-Za-z0-9_-]{8,}/, 'a Supabase secret key'],
  [/sk-ant-[A-Za-z0-9_-]{8,}/, 'an Anthropic API key'],
  [/SUPABASE_SECRET_KEY|DATABASE_URL|SESSION_SECRET|ANTHROPIC_API_KEY|INSTAGRAM_APP_SECRET|INSTAGRAM_TOKEN_KEY|INSTAGRAM_PRACTICE_KEY|RESEND_API_KEY/, 'a server-only variable name'],
  [/postgres(ql)?:\/\/[^"'\s]+/, 'a database connection string'],
  [/service_role/, 'a service-role reference'],
  [/Developer mock sign-in/, 'the development-only mock sign-in'],
];

let failed = false;
for (const file of files.filter((f) => /\.(js|html|css|map)$/.test(f))) {
  const text = readFileSync(file, 'utf8');
  for (const [re, what] of forbidden) {
    if (re.test(text)) {
      console.error(`FAIL: ${path.relative(dist, file)} contains ${what}`);
      failed = true;
    }
  }
}
if (failed) process.exit(1);
console.log(`OK: ${files.length} bundle files checked, no server secrets or mock sign-in found.`);

const manifest = JSON.parse(readFileSync(path.join(dist, 'manifest.webmanifest'), 'utf8'));
assert.equal(manifest.name, 'The Pocket Marketing Studio');
assert.equal(manifest.short_name, 'The Pocket');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.scope, '/');
assert.equal(manifest.start_url, '/');
assert.equal(manifest.theme_color.toUpperCase(), '#4E5156');
const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
assert.match(html, /rel="manifest" href="\/manifest.webmanifest"/);
assert.match(html, /rel="apple-touch-icon" href="\/icons\/apple-touch-icon.png"/);
assert.match(html, /rel="icon" href="\/icons\/favicon.png"/);
const icons = [...manifest.icons, { src: '/icons/apple-touch-icon.png', sizes: '180x180' }, { src: '/icons/favicon.png', sizes: '32x32' }];
assert(manifest.icons.some(({ purpose, sizes }) => purpose === 'maskable' && sizes === '512x512'));
assert(manifest.icons.some(({ purpose, sizes }) => purpose === 'any' && sizes === '192x192'));
assert(manifest.icons.some(({ purpose, sizes }) => purpose === 'any' && sizes === '512x512'));
for (const icon of icons) {
  assert.match(icon.src, /^\/icons\/[a-z0-9-]+\.png$/);
  const png = readFileSync(path.join(dist, icon.src));
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
}

const origin = 'https://studio.example.invalid';
const handlers = new Map();
const requests = [];
runInNewContext(readFileSync(path.join(dist, 'service-worker.js'), 'utf8'), {
  URL, Response, self: { location: { origin }, addEventListener: (name, handler) => handlers.set(name, handler) },
  fetch: (request, options) => { assert.equal(options.cache, 'no-store'); requests.push(request); return Promise.reject(new Error('offline')); },
});
const dispatch = (url, mode, method = 'GET') => {
  let result;
  handlers.get('fetch')({ request: { url, mode, method }, respondWith: (value) => { result = value; } });
  return result;
};
assert.equal(dispatch(`${origin}/api/planning`, 'navigate'), undefined);
assert.equal(dispatch(`${origin}/api/visual/assets/asset/image`, 'cors'), undefined);
assert.equal(dispatch('https://auth.example.invalid/user', 'navigate'), undefined);
assert.equal(dispatch(`${origin}/assets/index.js`, 'cors'), undefined);
assert.equal(dispatch(`${origin}/calendar`, 'navigate', 'POST'), undefined);
const offline = await dispatch(`${origin}/calendar`, 'navigate');
assert.equal(offline.status, 503);
assert.equal(offline.headers.get('cache-control'), 'no-store');
assert.equal(requests.length, 1);
console.log('OK: install metadata, PNG dimensions, and network-only service worker verified.');
