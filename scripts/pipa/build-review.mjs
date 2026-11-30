import { readFile, writeFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const output = resolve(process.argv[2] ?? 'pipa-preview.html');
const temporary = await mkdtemp(join(tmpdir(), 'pipa-review-'));

try {
  await build({
    root,
    build: {
      outDir: temporary,
      emptyOutDir: true,
      copyPublicDir: false,
      cssCodeSplit: false,
      rollupOptions: { input: join(root, 'pipa-layered-review.html'), output: { inlineDynamicImports: true } },
    },
  });

  let html = await readFile(join(temporary, 'pipa-layered-review.html'), 'utf8');
  const assets = join(root, 'public/brand/pipa-layered');
  const embedded = {};
  for (const file of await readdir(assets)) {
    if (file.endsWith('.webp')) embedded[file] = 'data:image/webp;base64,' + (await readFile(join(assets,file))).toString('base64');
  }

  for (const tag of [...html.matchAll(/<script type="module" crossorigin src="\/([^"]+)"><\/script>/g)]) {
    const js = (await readFile(join(temporary,tag[1]),'utf8')).replaceAll(/<\/script/gi,'<\\/script');
    html = html.replace(tag[0],() => `<script>window.pipaEmbeddedArtwork=${JSON.stringify(embedded)};</script><script type="module">${js}</script>`);
  }

  for (const tag of [...html.matchAll(/<link rel="stylesheet" crossorigin href="\/([^"]+)">/g)]) {
    let css = await readFile(join(temporary,tag[1]),'utf8');
    const fonts = new Set([...css.matchAll(/url\(["']?\/fonts\/([^)'"]+)/g)].map(value=>value[1]));
    for (const font of fonts) {
      const data = await readFile(join(root,'public/fonts',font));
      css = css.replaceAll('/fonts/'+font,'data:font/woff2;base64,'+data.toString('base64'));
    }
    html = html.replace(tag[0],() => `<style>${css}</style>`);
  }

  await writeFile(output, html);
  console.log(output, Buffer.byteLength(html), 'bytes');
} finally {
  await rm(temporary, { recursive:true, force:true });
}
