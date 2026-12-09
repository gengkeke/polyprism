import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildBootRuntimeScript, clampBootVolume } from '../core/boot-runtime.mjs';

function createBootSandbox({ rejectUnmutedOnce = false } = {}) {
  const docListeners = new Map();
  const storageMap = new Map();
  const timers = new Map();
  let timerSeq = 0;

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
      this.className = '';
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.style = {};
      this.textContent = '';
      this.playsInline = false;
      this.autoplay = false;
      this.preload = '';
      this.volume = 1;
      this.muted = false;
      this.currentTime = 0;
      this.paused = true;
      this.playCalls = 0;
      this.pauseCalls = 0;
      this.listeners = new Map();
      this.onclick = null;
    }
    setAttribute(k, v) {
      const val = String(v);
      this.attributes.set(k, val);
      if (k === 'id') this.id = val;
      if (k === 'src') this.src = val;
      if (k === 'muted') this.muted = true;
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
      if (k === 'muted') this.muted = false;
    }
    appendChild(ch) {
      ch.parentNode = this;
      this.children.push(ch);
      return ch;
    }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
      this.parentNode = null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out.filter((el) => matchesSingle(el, sel));
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    dispatchEvent(type) {
      for (const fn of this.listeners.get(type) || []) fn({ type });
    }
    play() {
      this.playCalls += 1;
      if (rejectUnmutedOnce && !this.muted && this.playCalls === 1) {
        return Promise.reject(new Error('NotAllowedError: play() failed because user did not interact'));
      }
      this.paused = false;
      return Promise.resolve();
    }
    pause() {
      this.pauseCalls += 1;
      this.paused = true;
    }
    load() {}
  }

  const html = new MockEl('html');
  const head = new MockEl('head');
  const body = new MockEl('body');
  html.appendChild(head);
  html.appendChild(body);

  const allNodes = (r) => {
    const out = [r];
    for (const c of r.children) out.push(...allNodes(c));
    return out;
  };

  const document = {
    documentElement: html,
    head,
    body,
    createElement: (tag) => new MockEl(tag),
    getElementById: (id) => allNodes(html).find((n) => n.id === id) || null,
    querySelectorAll: (sel) => allNodes(html).filter((n) => matchesSingle(n, sel)),
    querySelector: (sel) => allNodes(html).find((n) => matchesSingle(n, sel)) || null,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchKeydown(key) {
      for (const fn of docListeners.get('keydown') || []) fn({ key });
    },
  };

  const sandbox = {
    window: {},
    document,
    sessionStorage: {
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, String(v)),
    },
    matchMedia: () => ({ matches: false }),
    setTimeout(fn) {
      const id = ++timerSeq;
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    flushTimers() {
      for (const [id, fn] of Array.from(timers.entries())) {
        timers.delete(id);
        fn();
      }
    },
  };
  sandbox.window = sandbox;
  return { sandbox, document, storageMap };
}

test('boot runtime enforces zero innerHTML, muted autoplay fallback, timeupdate crossfade, session guard & replay', async () => {
  assert.equal(clampBootVolume(5), 1);
  assert.equal(clampBootVolume(-1), 0);

  const script = buildBootRuntimeScript({
    enabled: true,
    packId: 'gemini',
    introUrl: 'http://127.0.0.1:47120/media/packs/gemini/intro.mp4',
    volume: 0.75,
    fadeStartSeconds: 12.93,
    fadeDurationSeconds: 1.2,
    autoPlay: true,
  });

  assert.equal(script.includes('innerHTML'), false);

  const { sandbox, document, storageMap } = createBootSandbox({ rejectUnmutedOnce: true });
  vm.runInNewContext(script, sandbox);

  // Autoplay policy rejection falls back to muted + displays Unmute button
  await Promise.resolve();
  await Promise.resolve();

  const overlay = document.querySelector('[data-polyprism-boot="true"]');
  assert.ok(overlay);
  const video = overlay.querySelector('video');
  assert.ok(video);
  assert.equal(video.muted, true);
  assert.equal(video.paused, false);
  const unmuteBtn = overlay.querySelector('[data-pp-boot-unmute="true"]');
  assert.equal(unmuteBtn.style.display, '');
  assert.equal(sandbox.__POLYPRISM_BOOT__.state.mutedFallback, true);
  assert.equal(storageMap.get('polyprism:bootPlayed'), 'gemini');

  // Unmute button restores volume & hides HUD unmute chip
  unmuteBtn.onclick();
  assert.equal(video.muted, false);
  assert.equal(video.volume, 0.75);
  assert.equal(unmuteBtn.style.display, 'none');

  // timeupdate reaching fadeStartSeconds initiates crossfade and releases video after fade
  video.currentTime = 13.0;
  video.dispatchEvent('timeupdate');
  assert.equal(sandbox.__POLYPRISM_BOOT__.state.fading, true);
  assert.equal(overlay.style.opacity, '0');
  sandbox.flushTimers();
  assert.equal(document.querySelector('[data-polyprism-boot="true"]'), null);
  assert.equal(sandbox.__POLYPRISM_BOOT__.state.playing, false);

  // Re-evaluating bootstrap in the same session does NOT auto-replay unexpectedly
  vm.runInNewContext(script, sandbox);
  assert.equal(document.querySelector('[data-polyprism-boot="true"]'), null);

  // Explicit replay bypasses session guard, Escape triggers skip crossfade
  assert.equal(sandbox.__POLYPRISM_BOOT__.replay(), true);
  assert.ok(document.querySelector('[data-polyprism-boot="true"]'));
  document.dispatchKeydown('Escape');
  assert.equal(sandbox.__POLYPRISM_BOOT__.state.fading, true);
  sandbox.flushTimers();
  assert.equal(document.querySelector('[data-polyprism-boot="true"]'), null);

  assert.equal(sandbox.__POLYPRISM_BOOT_CLEANUP__(), true);
  assert.equal(sandbox.__POLYPRISM_BOOT__, undefined);
});
