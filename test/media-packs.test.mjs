import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MEDIA_PACKS,
  buildPackMediaUrls,
  listMediaPacks,
  normalizeMediaPack,
} from '../core/media-packs.mjs';
import { createMediaRequestHandler } from '../core/media-server.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('MEDIA_PACKS catalog, normalization, bundled assets inspection, and HTTP 206 Range streaming', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-packs-'));
  try {
    assert.equal(normalizeMediaPack('starwind'), 'starwind');
    assert.equal(normalizeMediaPack('gemini'), 'gemini');
    assert.equal(normalizeMediaPack('unknown'), 'starwind');
    assert.equal(MEDIA_PACKS.starwind.license, 'MIT');

    const packs = await listMediaPacks({ rootDir: ROOT_DIR });
    assert.deepEqual(packs.map((p) => p.id), ['starwind', 'gemini', 'deepseek', 'claude', 'codex']);
    for (const p of packs) {
      assert.equal(p.readyPreview, true);
      assert.equal(p.readyLoop, true);
      assert.equal(p.readyIntro, true);
    }

    const urls = buildPackMediaUrls(packs, 'http://127.0.0.1:47120');
    assert.equal(urls.starwind.previewUrl, 'http://127.0.0.1:47120/media/packs/starwind/preview.jpg');
    assert.equal(urls.starwind.loopUrl, 'http://127.0.0.1:47120/media/packs/starwind/loop.mp4');
    assert.equal(urls.starwind.introUrl, 'http://127.0.0.1:47120/media/packs/starwind/intro.mp4');
    assert.equal(urls.gemini.loopUrl, 'http://127.0.0.1:47120/media/packs/gemini/loop.mp4');

    const mediaHandler = createMediaRequestHandler({ userDir, rootDir: ROOT_DIR });
    const srv = createServer(async (req, res) => {
      const handled = await mediaHandler(req, res);
      if (!handled && !res.headersSent) {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = /** @type {any} */ (srv.address()).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const fullRes = await fetch(`${baseUrl}/media/packs/starwind/preview.jpg`);
      assert.equal(fullRes.status, 200);
      assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
      const previewBuf = await fullRes.arrayBuffer();
      assert.ok(previewBuf.byteLength > 1000);

      const rangeRes = await fetch(`${baseUrl}/media/packs/gemini/loop.mp4`, {
        headers: { Range: 'bytes=0-15' },
      });
      assert.equal(rangeRes.status, 206);
      assert.equal(rangeRes.headers.get('content-length'), '16');
      assert.equal((await rangeRes.arrayBuffer()).byteLength, 16);

      // Disallow arbitrary files and unknown packs
      const badFileRes = await fetch(`${baseUrl}/media/packs/starwind/LICENSE.md`);
      assert.equal(badFileRes.status, 400);
      await badFileRes.arrayBuffer();

      const badPackRes = await fetch(`${baseUrl}/media/packs/unknown/preview.jpg`);
      assert.equal(badPackRes.status, 400);
      await badPackRes.arrayBuffer();

      // Legacy `/media/builtin/*` route removed
      const legacyRes = await fetch(`${baseUrl}/media/builtin/starry-purple.jpg`);
      assert.equal(legacyRes.status, 404);
      await legacyRes.arrayBuffer();
    } finally {
      srv.closeAllConnections?.();
      await new Promise((r) => srv.close(r));
    }
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});
