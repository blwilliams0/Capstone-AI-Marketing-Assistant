import assert from 'node:assert/strict';
import test from 'node:test';
import { frameAt, introductionPose } from '../../apps/web/src/onboarding/layered-pipa/motion.ts';

test('the actual text count drives lean and warming independently of time', () => {
  assert.deepEqual(introductionPose(0, 42, 18), { lean: 0, warmth: 0, auraSpread: 0 });
  assert.equal(introductionPose(42, 42, 18).lean, 1);
  assert.ok(introductionPose(51, 42, 18).lean < 1);
  assert.deepEqual(introductionPose(60, 42, 18), { lean: 0, warmth: .24, auraSpread: .032 });
});

test('the prepared clip picks one tile per frame and terminates at the real frame count', () => {
  const atlas = {
    width: 240,
    height: 180,
    fps: 25,
    orbFrame: 5,
    sheets: [
      { path: 'first.webp', columns: 2, rows: 2, frames: 4 },
      { path: 'second.webp', columns: 2, rows: 1, frames: 2 },
    ],
  };

  assert.deepEqual(frameAt(0, atlas), { frame: 0, sheet: 0, x: 0, y: 0 });
  assert.deepEqual(frameAt(120, atlas), { frame: 3, sheet: 0, x: 240, y: 180 });
  assert.deepEqual(frameAt(160, atlas), { frame: 4, sheet: 1, x: 0, y: 0 });
  assert.deepEqual(frameAt(200, atlas), { frame: 5, sheet: 1, x: 240, y: 0 });
  assert.equal(frameAt(240, atlas), undefined);
});
