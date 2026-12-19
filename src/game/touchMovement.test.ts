import assert from 'node:assert/strict';
import test from 'node:test';
import { touchDirection } from './touchMovement';

test('touch drag starts at eight CSS pixels', () => {
  assert.equal(touchDirection(7.999, 0), null);
  assert.deepEqual(touchDirection(8, 0), { x: 1, y: 0 });
});

test('touch direction locks within ten degrees of each axis and preserves other angles', () => {
  const delta = Math.tan(Math.PI / 18) * 80;
  assert.deepEqual(touchDirection(80, delta), { x: 1, y: 0 });
  assert.deepEqual(touchDirection(-80, -delta), { x: -1, y: 0 });
  assert.deepEqual(touchDirection(delta, 80), { x: 0, y: 1 });
  assert.deepEqual(touchDirection(-delta, -80), { x: 0, y: -1 });
  const diagonal = touchDirection(80, delta + 0.001);
  assert.ok(diagonal && diagonal.x > 0 && diagonal.y > 0);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-12);
});
