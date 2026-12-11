import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  BACKDROP_MODES,
  buildBackdropCss,
  buildBackdropRuntimeScript,
  normalizeBackdropMode,
} from '../core/backdrop.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

function createCanvasMockDom() {
  const docListeners = new Map();
  const winListeners = new Map();
  let rafQueue = [];
  let nextRafId = 1;
  let drawCount = 0;

  const mockCtx = {
    clearRect() {
      drawCount++;
    },
    fillRect() {},
    beginPath() {},
    arc() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    stroke() {},
    fill() {},
    save() {},
    restore() {},
    setLineDash() {},
    setTransform() {},
    createRadialGradient() {
      return { addColorStop() {} };
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };

  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    attributes: new Map(),
    children: [],
    parentNode: null,
    style: {},
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
    },
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    },
    getContext(kind) {
      return kind === '2d' ? mockCtx : null;
    },
    appendChild(ch) {
      ch.parentNode = this;
      this.children.push(ch);
      return ch;
    },
    insertBefore(ch, ref) {
      ch.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx === -1) this.children.push(ch);
      else this.children.splice(idx, 0, ch);
      return ch;
    },
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
      this.parentNode = null;
    },
  });

  const html = makeEl('html');
  const body = makeEl('body');
  html.appendChild(body);

  const findAll = (n) => {
    const out = [n];
    for (const c of n.children || []) out.push(...findAll(c));
    return out;
  };

  const document = {
    hidden: false,
    documentElement: html,
    body,
    createElement: makeEl,
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      if (sel.includes('data-polyprism-backdrop')) {
        return findAll(html).filter((n) => n.getAttribute('data-polyprism-backdrop') === 'true');
      }
      return [];
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
  };

  const sandbox = {
    window: {},
    document,
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 2,
    performance: { now: () => 100 },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame(fn) {
      const id = nextRafId++;
      rafQueue.push({ id, fn });
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
  };
  sandbox.window = sandbox;

  const triggerVisibility = (hidden) => {
    document.hidden = hidden;
    for (const fn of docListeners.get('visibilitychange') || []) fn();
  };

  return {
    sandbox,
    document,
    getDrawCount: () => drawCount,
    getRafCount: () => rafQueue.length,
    triggerVisibility,
  };
}

test('normalizeBackdropMode supports gemini default and buildBackdropCss keeps [data-main-content-body] clear without blur wash', async () => {
  assert.deepEqual(BACKDROP_MODES, ['off', 'gemini', 'aurora', 'starfield', 'waves']);
  assert.equal(normalizeBackdropMode(), 'gemini');
  assert.equal(normalizeBackdropMode('gemini'), 'gemini');
  assert.equal(normalizeBackdropMode('ambient'), 'aurora');
  assert.equal(normalizeBackdropMode('matrix'), 'starfield');
  assert.equal(normalizeBackdropMode('waves'), 'waves');
  assert.equal(normalizeBackdropMode('off'), 'off');

  const theme = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));

  const offCss = buildBackdropCss(theme, 'off');
  assert.ok(offCss.includes('/* Polyprism backdrop: off */'));
  assert.ok(offCss.includes('display: none !important;'));

  for (const mode of ['gemini', 'aurora', 'starfield', 'waves']) {
    const css = buildBackdropCss(theme, mode);
    assert.ok(css.includes(`/* Polyprism backdrop: ${mode} */`));
    assert.ok(css.includes('display: block !important;'));
    assert.ok(css.includes('z-index: 1 !important;'));
    assert.ok(css.includes('[data-main-content-body="true"]'));
    assert.ok(css.includes('backdrop-filter: none !important;'));
    assert.ok(css.includes('background-color: transparent !important;'));
  }
});

test('backdrop runtime renders gemini, aurora, starfield, and waves, pauses at 0fps when hidden, and cleans up', () => {
  const { sandbox, document, getDrawCount, getRafCount, triggerVisibility } = createCanvasMockDom();

  const script = buildBackdropRuntimeScript({
    appearance: 'dark',
    backdropMode: 'gemini',
    accentColor: '#9D7BFF',
    baseColor: '#070711',
  });
  assert.equal(script.includes('innerHTML'), false);

  vm.runInNewContext(script, sandbox);

  const canvas = document.querySelector('canvas[data-polyprism-backdrop="true"]');
  assert.ok(canvas);
  assert.equal(canvas.getAttribute('data-polyprism-ui'), 'true');
  assert.equal(canvas.getAttribute('data-ag-plugin-ui'), 'true');
  assert.equal(sandbox.__POLYPRISM_BACKDROP__.state.backdropMode, 'gemini');
  assert.ok(getDrawCount() >= 1);
  assert.ok(getRafCount() > 0, 'Expected scheduled animation frame in visible gemini mode');

  // Switch modes: aurora -> starfield -> waves -> light gemini
  const beforeSwitch = getDrawCount();
  sandbox.__POLYPRISM_BACKDROP__.update({ backdropMode: 'aurora' });
  sandbox.__POLYPRISM_BACKDROP__.update({ backdropMode: 'starfield' });
  sandbox.__POLYPRISM_BACKDROP__.update({ backdropMode: 'waves', appearance: 'light', accentColor: '#2D6A4F' });
  sandbox.__POLYPRISM_BACKDROP__.update({ backdropMode: 'gemini', appearance: 'light', accentColor: '#6D28D9' });
  assert.ok(getDrawCount() >= beforeSwitch + 4);
  assert.ok(getRafCount() > 0);

  // Document hidden must pause RAF immediately (0fps sleep)
  triggerVisibility(true);
  assert.equal(getRafCount(), 0);
  assert.equal(sandbox.__POLYPRISM_BACKDROP__.state.paused, true);

  // Returning visible resumes loop cleanly
  triggerVisibility(false);
  assert.ok(getRafCount() > 0);
  assert.equal(sandbox.__POLYPRISM_BACKDROP__.state.paused, false);

  // Switching to off removes canvas completely
  sandbox.__POLYPRISM_BACKDROP__.update({ backdropMode: 'off' });
  assert.equal(document.querySelector('canvas[data-polyprism-backdrop="true"]'), null);

  // Cleanup leaves zero residue
  sandbox.__POLYPRISM_BACKDROP_CLEANUP__();
  assert.equal(sandbox.__POLYPRISM_BACKDROP__, undefined);
});
