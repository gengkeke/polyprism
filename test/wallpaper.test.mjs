import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  buildWallpaperRuntimeScript,
  clampWallpaperBlur,
  clampWallpaperOpacity,
  clampWallpaperScrim,
  detectMediaMime,
  loadWallpaperMediaPayload,
  normalizeWallpaperMode,
} from '../core/wallpaper-runtime.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function createWallpaperSandbox() {
  const listeners = new Map();
  const createdBlobs = [];
  const revokedBlobs = [];
  let blobSeq = 0;

  const matchesSingle = (node, sel) => {
    const s = sel.trim();
    if (!s) return false;
    const attrMatch = s.match(/^([a-z0-9_-]+)?\[([^=\]]+)(?:="([^"]+)")?\]$/i);
    if (attrMatch) {
      const [, tag, attr, val] = attrMatch;
      if (tag && node.tagName.toLowerCase() !== tag.toLowerCase()) return false;
      return val !== undefined ? node.getAttribute(attr) === val : node.hasAttribute(attr);
    }
    return node.tagName.toLowerCase() === s.toLowerCase();
  };

  class MockEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.id = '';
      this.src = '';
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.style = {};
      this.textContent = '';
      this.muted = false;
      this.loop = false;
      this.autoplay = false;
      this.playsInline = false;
      this.preload = '';
      this.playCount = 0;
      this.pauseCount = 0;
      this.paused = true;
    }
    get firstChild() {
      return this.children[0] || null;
    }
    setAttribute(k, v) {
      const val = String(v);
      this.attributes.set(k, val);
      if (k === 'id') this.id = val;
      if (k === 'src') this.src = val;
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
    }
    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === 'src') this.src = '';
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      const idx = ref ? this.children.indexOf(ref) : -1;
      child.parentNode = this;
      if (idx === -1) this.children.push(child);
      else this.children.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      if (child) child.parentNode = null;
      this.children = this.children.filter((c) => c !== child);
      return child;
    }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
      this.parentNode = null;
    }
    querySelectorAll(sel) {
      const sels = sel.split(',').map((s) => s.trim()).filter(Boolean);
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out.filter((n) => sels.some((s) => matchesSingle(n, s)));
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
    play() {
      this.playCount += 1;
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.pauseCount += 1;
      this.paused = true;
    }
    load() {}
  }

  const html = new MockEl('html');
  const head = new MockEl('head');
  const body = new MockEl('body');
  body.appendChild(new MockEl('div'));
  html.appendChild(head);
  html.appendChild(body);

  const allNodes = (root) => {
    const res = [root];
    for (const c of root.children) res.push(...allNodes(c));
    return res;
  };

  const document = {
    documentElement: html,
    head,
    body,
    hidden: false,
    createElement(tag) {
      return new MockEl(tag);
    },
    getElementById(id) {
      return allNodes(html).find((n) => n.id === id) || null;
    },
    querySelectorAll(sel) {
      const sels = sel.split(',').map((s) => s.trim()).filter(Boolean);
      return allNodes(html).filter((n) => sels.some((s) => matchesSingle(n, s)));
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(type) {
      for (const fn of listeners.get(type) || []) fn({ type });
    },
  };

  class MockBlob {
    constructor(parts, opts) {
      this.parts = parts;
      this.type = opts?.type || '';
    }
  }

  const sandbox = {
    window: {},
    document,
    Blob: MockBlob,
    URL: {
      createObjectURL(blob) {
        const u = `blob:mock/${++blobSeq}`;
        createdBlobs.push({ url: u, blob });
        return u;
      },
      revokeObjectURL(url) {
        revokedBlobs.push(url);
      },
    },
    atob: (b64) => Buffer.from(b64, 'base64').toString('binary'),
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => fn(),
  };
  sandbox.window = sandbox;
  return { sandbox, document, body, createdBlobs, revokedBlobs };
}

test('loadWallpaperMediaPayload reads bundled MIT assets and custom media safely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-wp-'));
  try {
    const customPng = join(dir, 'custom.png');
    await writeFile(customPng, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const media = await loadWallpaperMediaPayload({ customPath: customPng, rootDir: ROOT_DIR });
    assert.equal(media.builtInImage?.kind, 'image');
    assert.equal(media.builtInImage?.mime, 'image/jpeg');
    assert.ok(media.builtInImage?.base64.length > 1000);

    assert.equal(media.builtInVideo?.kind, 'video');
    assert.equal(media.builtInVideo?.mime, 'video/mp4');
    assert.ok(media.builtInVideo?.base64.length > 1000);

    assert.equal(media.customMedia?.kind, 'image');
    assert.equal(media.customMedia?.mime, 'image/png');

    assert.equal(normalizeWallpaperMode('bogus'), 'off');
    assert.equal(clampWallpaperOpacity(5), 1);
    assert.equal(clampWallpaperOpacity(0.01), 0.1);
    assert.equal(clampWallpaperBlur(99), 24);
    assert.equal(clampWallpaperScrim(2), 0.85);
    assert.equal(clampWallpaperScrim(-1), 0);
    assert.equal(clampWallpaperScrim(0.35), 0.35);
    assert.deepEqual(detectMediaMime('clip.webm'), { kind: 'video', mime: 'video/webm' });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('wallpaper runtime mounts image/video, pauses on hidden tab, accepts custom file, and cleans up without innerHTML', async () => {
  const script = buildWallpaperRuntimeScript({
    mode: 'image',
    opacity: 0.72,
    blur: 0,
    appearance: 'dark',
    builtInImage: { kind: 'image', mime: 'image/jpeg', base64: Buffer.from('imgdata').toString('base64'), name: 'starry-purple.jpg' },
    builtInVideo: { kind: 'video', mime: 'video/mp4', base64: Buffer.from('viddata').toString('base64'), name: 'forest-rain.mp4' },
  });

  assert.equal(script.includes('innerHTML'), false);

  const { sandbox, document, body, createdBlobs, revokedBlobs } = createWallpaperSandbox();
  vm.runInNewContext(script, sandbox);

  // Image mode mounts behind existing body child
  const wpContainer = document.querySelector('[data-polyprism-wallpaper="true"]');
  assert.ok(wpContainer);
  assert.equal(document.documentElement.getAttribute('data-polyprism-wallpaper'), 'active');
  assert.equal(body.children[0], wpContainer);
  const img = wpContainer.querySelector('img');
  const scrim = wpContainer.querySelector('[data-polyprism-wallpaper-scrim="true"]');
  assert.ok(img);
  assert.ok(scrim);
  assert.ok(img.src.startsWith('data:image/jpeg;base64,'));
  assert.equal(img.style.opacity, '0.72');
  assert.equal(img.style.filter, 'none');
  assert.equal(img.style.transform, 'none');

  // At 100% opacity, scrim is transparent, blur=0 keeps transform=none, and CSS clears veils & blur
  sandbox.__POLYPRISM_WALLPAPER__.update({ opacity: 1, blur: 0 });
  assert.equal(img.style.opacity, '1');
  assert.equal(img.style.transform, 'none');
  assert.equal(scrim.style.background, 'transparent');
  const wpStyleAt100 = document.getElementById('polyprism-wallpaper-styles')?.textContent || '';
  assert.ok(wpStyleAt100.includes('0%, transparent)'));
  assert.ok(wpStyleAt100.includes('backdrop-filter: none !important;'));
  assert.ok(wpStyleAt100.includes('[data-testid="changed-files-card"]'));
  assert.ok(wpStyleAt100.includes('[data-testid="conversation-view"] div.pointer-events-none.absolute.bottom-0'));
  assert.ok(wpStyleAt100.includes('html[data-polyprism-wallpaper="active"] .surface-composer'));
  assert.ok(wpStyleAt100.includes('text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);'));

  // Independent conversation scrim slider overrides contentVeilPct live
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.scrim, 0);
  sandbox.__POLYPRISM_WALLPAPER__.update({ scrim: 0.35 });
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.scrim, 0.35);
  const wpStyleWithScrim = document.getElementById('polyprism-wallpaper-styles')?.textContent || '';
  assert.ok(wpStyleWithScrim.includes('35%, transparent)'));
  sandbox.__POLYPRISM_WALLPAPER__.update({ scrim: 0 });

  // Tuning opacity & blur
  sandbox.__POLYPRISM_WALLPAPER__.update({ opacity: 0.45, blur: 6 });
  assert.equal(img.style.opacity, '0.45');
  assert.equal(img.style.filter, 'blur(6px)');
  assert.equal(img.style.transform, 'scale(1.03)');
  assert.ok(scrim.style.background.startsWith('rgba('));

  // Video mode uses Blob URL and plays/pauses on document.hidden
  sandbox.__POLYPRISM_WALLPAPER__.update({ mode: 'video' });
  await Promise.resolve();
  const video = document.querySelector('video');
  assert.ok(video);
  assert.ok(video.src.startsWith('blob:mock/'));
  assert.equal(video.muted, true);
  assert.equal(video.loop, true);
  assert.equal(video.playCount, 1);
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.videoPlaying, true);

  document.hidden = true;
  document.dispatchEvent('visibilitychange');
  assert.equal(video.pauseCount, 1);
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.videoPlaying, false);

  document.hidden = false;
  document.dispatchEvent('visibilitychange');
  await Promise.resolve();
  assert.equal(video.playCount, 2);
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.videoPlaying, true);

  // Custom local file picker API
  const accepted = sandbox.__POLYPRISM_WALLPAPER__.setCustomFile({ type: 'image/png', name: 'wall.png' });
  assert.equal(accepted, true);
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.mode, 'custom');
  assert.ok(document.querySelector('img').src.startsWith('blob:mock/'));
  assert.equal(createdBlobs.length, 2);

  // Off removes container
  sandbox.__POLYPRISM_WALLPAPER__.update({ mode: 'off' });
  assert.equal(document.querySelector('[data-polyprism-wallpaper="true"]'), null);
  assert.equal(document.getElementById('polyprism-wallpaper-styles'), null);
  assert.equal(document.documentElement.getAttribute('data-polyprism-wallpaper'), null);

  // Pack-backed HTTP loopback streaming URL overrides offline base64 when configured
  const packScript = buildWallpaperRuntimeScript({
    mode: 'video',
    pack: 'gemini',
    opacity: 0.42,
    blur: 0,
    packMedia: {
      gemini: {
        previewUrl: 'http://127.0.0.1:47120/media/packs/gemini/preview.jpg',
        loopUrl: 'http://127.0.0.1:47120/media/packs/gemini/loop.mp4',
      },
    },
  });
  vm.runInNewContext(packScript, sandbox);
  await Promise.resolve();
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__.state.pack, 'gemini');
  assert.equal(document.querySelector('video').src, 'http://127.0.0.1:47120/media/packs/gemini/loop.mp4');
  sandbox.__POLYPRISM_WALLPAPER__.update({ mode: 'image' });
  assert.equal(document.querySelector('img').src, 'http://127.0.0.1:47120/media/packs/gemini/preview.jpg');

  // Failed image load (complete === true && naturalWidth === 0) retries src assignment on update
  const retryImg = document.querySelector('img');
  retryImg.complete = true;
  retryImg.naturalWidth = 0;
  let removeSrcCalled = false;
  const origRemoveAttr = retryImg.removeAttribute.bind(retryImg);
  retryImg.removeAttribute = (k) => {
    if (k === 'src') removeSrcCalled = true;
    origRemoveAttr(k);
  };
  sandbox.__POLYPRISM_WALLPAPER__.update({ mode: 'image' });
  assert.equal(removeSrcCalled, true);
  assert.equal(retryImg.src, 'http://127.0.0.1:47120/media/packs/gemini/preview.jpg');

  // Cleanup revokes Blobs & clears controller
  assert.equal(sandbox.__POLYPRISM_WALLPAPER_CLEANUP__(), true);
  assert.equal(sandbox.__POLYPRISM_WALLPAPER__, undefined);
  assert.equal(document.documentElement.getAttribute('data-polyprism-wallpaper'), null);
  assert.equal(revokedBlobs.length >= 2, true);
});
