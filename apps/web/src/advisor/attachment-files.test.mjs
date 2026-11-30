import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pastedImages, prepareAttachments } from './attachment-files.ts';

test('mixed drops maintain order and report individual validation and capacity errors', () => {
  const menu = new File(['fictional menu'], 'menu.txt');
  const photo = new File(['photo'], 'squash.png', { type: 'image/png' });
  const bad = new File(['bad'], 'invalid.exe');
  const large = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.pdf');
  const extra = new File(['photo'], 'extra.webp', { type: 'image/webp' });
  const { accepted, errors } = prepareAttachments([menu, photo, bad, large, extra], { photo: 2, document: 0 }, true);
  assert.deepEqual(accepted.map(({ file, kind }) => [file.name, kind]), [['menu.txt', 'document'], ['squash.png', 'photo']]);
  assert.match(errors.join(' '), /invalid\.exe.*large\.pdf.*up to 5 MB.*extra\.webp.*up to three photos/);
  assert.deepEqual(prepareAttachments([photo], { photo: 0, document: 0 }, false).accepted, []);
  assert.equal(prepareAttachments([extra], { photo: 2, document: 0 }, true).accepted.length, 1);
});

test('clipboard attachment handling accepts only image files and leaves ordinary text paste alone', () => {
  const photo = new File(['photo'], 'image.png', { type: 'image/png' });
  const files = [photo, new File(['text'], 'note.txt', { type: 'text/plain' })];
  const items = [];
  assert.deepEqual(pastedImages({ files, items }), [photo]);
  assert.deepEqual(pastedImages({ files: [], items }), []);
});
