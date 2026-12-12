import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import manifest from '../app/manifest.ts';

test('final ring assets have the exact declared PNG sizes and alpha formats', () => {
  for (const [name, size, colorType] of [
    ['jr-ring-logo', 256, 6], ['jr-ring-favicon', 64, 6],
    ['jr-ring-apple-touch', 180, 2], ['jr-ring-app-192', 192, 2], ['jr-ring-app-512', 512, 2],
  ]) {
    const png = readFileSync(new URL(`../public/${name}.png`, import.meta.url));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), size, name);
    assert.equal(png.readUInt32BE(20), size, name);
    assert.equal(png[25], colorType, name);
  }
});

test('installed app uses ring icons without changing its origin or start route', () => {
  const app = manifest();
  assert.equal(app.start_url, '/');
  assert.equal(app.display, 'standalone');
  assert.equal(app.name, '杰克宝石');
  assert.deepEqual(app.icons.map(({ src, sizes, purpose }) => [src, sizes, purpose]), [
    ['/jr-ring-app-192.png', '192x192', 'any'],
    ['/jr-ring-app-512.png', '512x512', 'any'],
    ['/jr-ring-app-512.png', '512x512', 'maskable'],
  ]);
});
