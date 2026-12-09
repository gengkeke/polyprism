import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  MEDIA_PACKS,
  buildPackMediaUrls,
  fetchMediaPack,
  listMediaPacks,
  normalizeMediaPack,
} from '../core/media-packs.mjs';
import { createMediaRequestHandler } from '../core/media-server.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('MEDIA_PACKS catalog, normalization, fetchMediaPack GitHub Blob + jsDelivr fallback, and HTTP 206 Range streaming', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-packs-'));
  try {
    assert.equal(normalizeMediaPack('gemini'), 'gemini');
    assert.equal(normalizeMediaPack('unknown'), 'builtin');
    assert.equal(MEDIA_PACKS.gemini.upstreamDir, 'antigravity');
    assert.equal(MEDIA_PACKS.deepseek.upstreamDir, 'deepseek');
    assert.equal(MEDIA_PACKS.claude.upstreamDir, 'claude');
    assert.equal(MEDIA_PACKS.codex.upstreamDir, 'codex');

    const treePayload = {
      tree: [
        { type: 'blob', path: 'antigravity/docs/preview.jpg', sha: 'sha-preview', size: 12 },
        { type: 'blob', path: 'antigravity/assets/loop.mp4', sha: 'sha-loop', size: 16 },
        { type: 'blob', path: 'antigravity/assets/intro.mp4', sha: 'sha-intro', size: 20 },
        { type: 'blob', path: 'antigravity/assets/LICENSE.md', sha: 'sha-lic', size: 14 },
      ],
    };

    const requests = [];
    const mockFetch = async (url) => {
      requests.push(url);
      if (url.includes('/git/trees/')) {
        return new Response(JSON.stringify(treePayload), { status: 200 });
      }
      if (url.endsWith('/git/blobs/sha-preview')) {
        // Trigger fallback to jsDelivr to test fallback branch
        return new Response('rate limited', { status: 403 });
      }
      if (url.includes('cdn.jsdelivr.net') && url.endsWith('antigravity/docs/preview.jpg')) {
        return new Response(Buffer.from('JPEG-PREVIEW'), { status: 200 });
      }
      if (url.endsWith('/git/blobs/sha-loop')) {
        return new Response(Buffer.from('0123456789ABCDEF'), { status: 200 });
      }
      if (url.endsWith('/git/blobs/sha-intro')) {
        return new Response(Buffer.from('INTRO-VIDEO-MP4-DATA'), { status: 200 });
      }
      if (url.endsWith('/git/blobs/sha-lic')) {
        return new Response(Buffer.from('CC BY-NC-ND 4.0'), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const fetched = await fetchMediaPack('gemini', {
      userDir,
      fetchImpl: /** @type {any} */ (mockFetch),
    });
    assert.equal(fetched.ok, true);
    assert.equal(fetched.downloaded.length, 4);
    assert.ok(requests.some((u) => u.includes('cdn.jsdelivr.net')));

    const previewRecord = fetched.downloaded.find((d) => d.key === 'preview');
    assert.equal(previewRecord?.source, 'jsdelivr');
    assert.equal(await readFile(previewRecord.path, 'utf8'), 'JPEG-PREVIEW');

    const packs = await listMediaPacks({ userDir, rootDir: ROOT_DIR });
    const geminiPack = packs.find((p) => p.id === 'gemini');
    assert.equal(geminiPack?.readyPreview, true);
    assert.equal(geminiPack?.readyLoop, true);
    assert.equal(geminiPack?.readyIntro, true);

    const urls = buildPackMediaUrls(packs, 'http://127.0.0.1:47120');
    assert.equal(urls.gemini.loopUrl, 'http://127.0.0.1:47120/media/packs/gemini/loop.mp4');
    assert.equal(urls.gemini.introUrl, 'http://127.0.0.1:47120/media/packs/gemini/intro.mp4');

    // HTTP Range (206 Partial Content) streaming & path traversal guard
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
      const fullRes = await fetch(`${baseUrl}/media/packs/gemini/loop.mp4`);
      assert.equal(fullRes.status, 200);
      assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
      assert.equal(await fullRes.text(), '0123456789ABCDEF');

      const rangeRes = await fetch(`${baseUrl}/media/packs/gemini/loop.mp4`, {
        headers: { Range: 'bytes=4-9' },
      });
      assert.equal(rangeRes.status, 206);
      assert.equal(rangeRes.headers.get('content-range'), 'bytes 4-9/16');
      assert.equal(rangeRes.headers.get('content-length'), '6');
      assert.equal(await rangeRes.text(), '456789');

      // Disallow traversal / arbitrary files
      const badRes = await fetch(`${baseUrl}/media/packs/gemini/LICENSE.md`);
      assert.equal(badRes.status, 400);

      // Built-in fallback endpoint works too
      const builtinRes = await fetch(`${baseUrl}/media/builtin/starry-purple.jpg`);
      assert.equal(builtinRes.status, 200);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});
