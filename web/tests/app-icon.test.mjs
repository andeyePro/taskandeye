import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';

const dist = new URL('../dist-hosted/', import.meta.url);

test('every manifest icon ships, and the app-icon PNGs are opaque with a charcoal corner', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', dist), 'utf8'));
  assert.equal(manifest.background_color, '#1f2124');
  for (const icon of manifest.icons) await readFile(new URL(icon.src, dist));
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
  assert.match(await readFile(new URL('index.html', dist), 'utf8'), /rel="apple-touch-icon" href="\.\/app-icon-180\.png"/);
  for (const size of [180, 192, 512, 1024]) {
    const png = await readFile(new URL(`app-icon-${size}.png`, dist));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png[25], 2, 'colour type 2 is RGB without alpha');
    const idat = [];
    for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    // The first byte of a scanline is its filter; every filter leaves the top-left pixel as stored.
    assert.deepEqual([...inflateSync(Buffer.concat(idat)).subarray(1, 4)], [0x1f, 0x21, 0x24]);
  }
});
