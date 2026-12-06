import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldAutoEnterQuest } from '../src/quest-launch.js';

const base = 'https://preview.example/';
const manifestPath = new URL('../public/manifest.webmanifest', import.meta.url);

test('only a secure configured installed Quest launch attempts automatic XR', () => {
  const installed = { href: base + '?quest=1', isSecureContext: true, hasDigitalGoodsService: true };
  assert.equal(shouldAutoEnterQuest(installed), true);
  for (const context of [
    { ...installed, hasDigitalGoodsService: false },
    { ...installed, isSecureContext: false },
    { ...installed, href: base },
    { ...installed, href: base + '?quest=0' },
    { ...installed, href: 'http://preview.example/?quest=1' },
    { ...installed, href: 'not a URL' },
    {},
  ]) assert.equal(shouldAutoEnterQuest(context), false);
});

test('the Quest manifest launches in scope and declares real PNGs at the expected sizes', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const launch = new URL(manifest.start_url, base);
  assert.equal(launch.origin, new URL(base).origin);
  assert.equal(launch.searchParams.get('quest'), '1');
  assert.equal(launch.pathname.startsWith(manifest.scope), true);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'landscape');
  assert.match(await readFile(new URL('../index.html', import.meta.url), 'utf8'), /rel="manifest" href="\/manifest\.webmanifest"/);
  const actual = [];
  for (const { src, sizes, purpose, type } of manifest.icons) {
    assert.equal(type, 'image/png');
    assert.match(src, /^\/icons\/[a-z0-9-]+\.png$/);
    const png = await readFile(new URL('../public' + src, import.meta.url));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.subarray(12, 16).toString(), 'IHDR');
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
    actual.push(purpose + ':' + sizes);
  }
  assert.deepEqual(actual.sort(), ['any:192x192', 'any:512x512', 'maskable:512x512']);
});
