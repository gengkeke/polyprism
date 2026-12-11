import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { compileTheme } from '../core/compiler.mjs';
import { buildAntiFoucBootstrapScript } from '../core/injector.mjs';
import { buildInAppUiScript, buildThemeCatalog } from '../core/ui-runtime.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Create a lightweight mock DOM environment inside a `vm` context.
 */
function createMockDomSandbox() {
  const observers = [];
  const docListeners = new Map();

  class MockShadowRoot {
    constructor(host) {
      this.host = host;
      this.children = [];
      this.ownerDocument = document;
    }
    appendChild(el) {
      el.parentNode = this;
      this.children.push(el);
      return el;
    }
    querySelector(selector) {
      const m = selector.match(/data-polyprism-id="([^"]+)"/);
      if (m) return this.children.find((c) => c.getAttribute('data-polyprism-id') === m[1]) || null;
      return null;
    }
    querySelectorAll(selector) {
      if (selector === '*') return this.children;
      if (selector.includes('data-polyprism-shadow')) {
        return this.children.filter((c) => c.getAttribute('data-polyprism-shadow') === 'true');
      }
      if (selector.includes('data-polyprism-id')) {
        return this.children.filter((c) => c.hasAttribute('data-polyprism-id'));
      }
      return [];
    }
  }

  const matchesSingleSelector = (node, sel) => {
    const s = sel.trim();
    if (!s) return false;
    if (s === '*') return true;
    if (s.startsWith('.')) return node._className.split(/\s+/).includes(s.slice(1));
    const tagAttr = s.match(/^([a-z0-9_-]+)?\[([^=\]]+)(?:="([^"]+)")?\]$/i);
    if (tagAttr) {
      const [, tag, attr, val] = tagAttr;
      if (tag && node.tagName.toLowerCase() !== tag.toLowerCase()) return false;
      if (val !== undefined) return node.getAttribute(attr) === val;
      return node.hasAttribute(attr);
    }
    return node.tagName.toLowerCase() === s.toLowerCase();
  };

  class MockElement {
    constructor(tagName) {
      this.nodeType = 1;
      this.tagName = tagName.toUpperCase();
      this.id = '';
      this.type = '';
      this.title = '';
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.nextSibling = null;
      this.style = {};
      this.dataset = {};
      this.textContent = '';
      this.shadowRoot = null;
      this._className = '';
      this._innerHTML = '';
      this.onclick = null;
    }
    get className() {
      return this._className;
    }
    set className(val) {
      this._className = String(val);
      notifyObservers(this, 'class');
    }
    get innerHTML() {
      return this._innerHTML;
    }
    set innerHTML(val) {
      this._innerHTML = String(val);
      this.children = [];
      if (this._innerHTML.includes('data-pp-label="true"')) {
        const span = new MockElement('span');
        span.setAttribute('data-pp-label', 'true');
        this.appendChild(span);
      }
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this._className = String(v);
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
    }
    removeAttribute(k) {
      this.attributes.delete(k);
    }
    appendChild(child) {
      child.parentNode = this;
      child.parentElement = this;
      if (this.children.length > 0) {
        this.children[this.children.length - 1].nextSibling = child;
      }
      this.children.push(child);
      return child;
    }
    insertBefore(child, refNode) {
      if (!refNode) return this.appendChild(child);
      const idx = this.children.indexOf(refNode);
      if (idx === -1) return this.appendChild(child);
      child.parentNode = this;
      child.parentElement = this;
      this.children.splice(idx, 0, child);
      for (let i = 0; i < this.children.length; i++) {
        this.children[i].nextSibling = this.children[i + 1] || null;
      }
      return child;
    }
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode.children)) {
        const siblings = this.parentNode.children.filter((c) => c !== this);
        this.parentNode.children = siblings;
        for (let i = 0; i < siblings.length; i++) {
          siblings[i].nextSibling = siblings[i + 1] || null;
        }
      }
      this.parentNode = null;
      this.parentElement = null;
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (matchesSingleSelector(cur, selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    attachShadow(init) {
      const sr = new MockShadowRoot(this);
      if (init?.mode === 'open') this.shadowRoot = sr;
      return sr;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    querySelectorAll(selector) {
      const selectors = selector.split(',').map((s) => s.trim()).filter(Boolean);
      const all = [];
      const walk = (node) => {
        for (const ch of node.children || []) {
          all.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return all.filter((el) => selectors.some((s) => matchesSingleSelector(el, s)));
    }
  }

  const notifyObservers = (target, attributeName) => {
    for (const obs of observers) {
      if (obs.disconnected) continue;
      for (const watch of obs.targets) {
        if (watch.target === target && (!watch.filter || watch.filter.includes(attributeName))) {
          obs.cb([{ type: 'attributes', target, attributeName }]);
        }
      }
    }
  };

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      this.disconnected = false;
      observers.push(this);
    }
    observe(target, opts) {
      this.targets.push({ target, filter: opts?.attributeFilter || null });
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  const html = new MockElement('html');
  const head = new MockElement('head');
  const body = new MockElement('body');
  body._className = 'theme-standalone theme-light';
  html.appendChild(head);
  html.appendChild(body);

  const findAll = (rootNode) => {
    const out = [rootNode];
    for (const child of rootNode.children || []) {
      out.push(...findAll(child));
    }
    return out;
  };

  const document = {
    documentElement: html,
    head,
    body,
    createElement(tag) {
      return new MockElement(tag);
    },
    getElementById(id) {
      return findAll(html).find((n) => n.id === id) || null;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const selectors = selector.split(',').map((s) => s.trim()).filter(Boolean);
      const all = findAll(html);
      return all.filter((n) => selectors.some((s) => matchesSingleSelector(n, s)));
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
    Element: MockElement,
    ShadowRoot: MockShadowRoot,
    MutationObserver: MockMutationObserver,
    CSS: { escape: (s) => s },
    queueMicrotask,
    setTimeout,
  };
  sandbox.window = sandbox;
  return { sandbox, document, head, body, MockElement };
}

test('bootstrap script injects anti-FOUC bg, shadow styles, ignores font-size mutations, and yields on native light/dark switch', async () => {
  const { sandbox, document, body, MockElement } = createMockDomSandbox();

  const script = buildAntiFoucBootstrapScript({
    themeId: 'nebula',
    antiFoucBg: '#0B0F17',
    mainCss: ':root { --background: #0B0F17; }',
    shadowCss: ':host { color: #F1F5F9; }',
    appearance: 'dark',
    yieldOnNativeAppearanceChange: true,
    safeMode: false,
  });

  const result = vm.runInNewContext(script, sandbox);
  assert.equal(result.ok, true);
  assert.equal(result.nativeAppearance, 'light');
  assert.equal(document.documentElement.style.backgroundColor, '#0B0F17');

  const styleEl = document.getElementById('polyprism-theme');
  assert.ok(styleEl);
  assert.equal(styleEl.getAttribute('data-polyprism-ui'), 'true');
  assert.equal(styleEl.getAttribute('data-ag-plugin-ui'), 'true');
  assert.equal(styleEl.getAttribute('data-polyprism-theme'), 'nebula');

  // attachShadow hook should inject shadow CSS asynchronously via microtask
  const hostEl = new MockElement('div');
  body.appendChild(hostEl);
  const sr = hostEl.attachShadow({ mode: 'open' });
  await Promise.resolve();
  assert.equal(sr.children.length, 1);
  assert.equal(sr.children[0].getAttribute('data-polyprism-shadow'), 'true');

  // Mutating inline style (e.g. font-size) must NOT yield
  document.documentElement.style.fontSize = '18px';
  assert.equal(sandbox.__POLYPRISM_STATE__.yielded, false);
  assert.ok(document.getElementById('polyprism-theme'));

  // Native appearance class switch on <body> (theme-light -> theme-dark) triggers auto-yield
  body.className = 'theme-standalone theme-dark';
  assert.equal(sandbox.__POLYPRISM_STATE__.yielded, true);
  assert.equal(document.getElementById('polyprism-theme'), null);
  assert.equal(sr.children.length, 0);
  assert.equal(document.documentElement.style.backgroundColor, '');
  assert.equal(document.documentElement.dataset.polyprismYielded, 'true');
});

test('inAppUiScript mounts strictly inside Settings Appearance card (no sidebar switcher), switches theme/optical/motion, and cleans up zero residue', async () => {
  const { sandbox, document, body, MockElement } = createMockDomSandbox();

  // Mock Antigravity sidebar settings button + legacy switcher node to verify cleanup
  const sidebarFooter = new MockElement('div');
  const settingsBtn = new MockElement('button');
  settingsBtn.setAttribute('data-testid', 'settings-button');
  const legacySwitcher = new MockElement('button');
  legacySwitcher.setAttribute('data-polyprism-switcher', 'true');
  sidebarFooter.appendChild(legacySwitcher);
  sidebarFooter.appendChild(settingsBtn);
  body.appendChild(sidebarFooter);

  // Mock exact Antigravity 2.x Appearance .agy-card containing System/Light/Dark toggle-group
  const settingsModal = new MockElement('div');
  settingsModal.className = 'settings-modal-container';
  const agyCard = new MockElement('div');
  agyCard.className = 'agy-card';
  const themeRow = new MockElement('div');
  const toggleGroup = new MockElement('div');
  toggleGroup.setAttribute('data-slot', 'toggle-group');
  for (const label of ['System', 'Light', 'Dark']) {
    const b = new MockElement('button');
    b.setAttribute('aria-label', label);
    toggleGroup.appendChild(b);
  }
  themeRow.appendChild(toggleGroup);
  agyCard.appendChild(themeRow);
  settingsModal.appendChild(agyCard);
  body.appendChild(settingsModal);

  const nebula = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));
  const aurora = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'aurora.json'), 'utf8'));
  const glade = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'glade.json'), 'utf8'));
  const mist = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'mist.json'), 'utf8'));
  const tokenMap = JSON.parse(await readFile(join(ROOT_DIR, 'hosts', 'antigravity', 'tokens.json'), 'utf8'));
  const catalog = buildThemeCatalog({ themes: [nebula, aurora, glade, mist], tokenMap, patchesCss: '' });
  const compiled = compileTheme({ theme: nebula, tokenMap, opticalMode: 'prism', backdropMode: 'gemini', motionLevel: 'subtle' });

  const inAppUiScript = buildInAppUiScript({
    catalog,
    activeThemeId: 'nebula',
    opticalMode: 'prism',
    backdropMode: 'gemini',
    beamMode: 'always',
    motionLevel: 'subtle',
  });

  const bootstrap = buildAntiFoucBootstrapScript({
    themeId: 'nebula',
    antiFoucBg: compiled.antiFoucBg,
    mainCss: compiled.mainCss,
    shadowCss: compiled.shadowCss,
    appearance: compiled.appearance,
    inAppUiScript,
  });

  vm.runInNewContext(bootstrap, sandbox);

  // Legacy sidebar switcher & context vial must be removed and never mounted
  assert.equal(document.querySelector('[data-polyprism-switcher]'), null);
  assert.equal(document.querySelector('[data-polyprism-vial]'), null);

  // Settings Appearance controls mounted strictly inside .agy-card with clean Chinese controls
  const card = agyCard.querySelector('[data-polyprism-settings-card="true"]');
  assert.ok(card);
  assert.equal(card.getAttribute('data-ag-plugin-ui'), 'true');
  assert.equal(card.querySelector('[data-pp-font-status]'), null);
  assert.equal(card.querySelector('[data-pp-optical]'), null);
  assert.equal(card.querySelector('[data-pp-beam]'), null);
  assert.equal(card.querySelector('[data-pp-motion]'), null);
  assert.equal(card.querySelector('[data-pp-home]'), null);

  // Clicking glade, aurora, mist chips, backdrop/wallpaper/pack/boot toggles updates state & CSS
  card.querySelector('[data-pp-theme-id="glade"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.themeId, 'glade');
  assert.equal(document.documentElement.style.backgroundColor, glade.palette.surface.base);

  card.querySelector('[data-pp-theme-id="aurora"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.themeId, 'aurora');
  assert.equal(document.documentElement.style.backgroundColor, aurora.palette.surface.base);

  card.querySelector('[data-pp-theme-id="mist"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.themeId, 'mist');
  assert.equal(document.documentElement.style.backgroundColor, mist.palette.surface.base);
  assert.equal(document.getElementById('polyprism-theme').getAttribute('data-polyprism-theme'), 'mist');

  card.querySelector('[data-pp-backdrop="gemini"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.backdropMode, 'gemini');
  const geminiCss = document.getElementById('polyprism-theme').textContent;
  assert.ok(geminiCss.includes('/* Polyprism backdrop: gemini */'));
  assert.ok(geminiCss.includes('display: block !important;'));
  assert.ok(geminiCss.includes('z-index: 1 !important;'));
  assert.equal(geminiCss.includes('display: none !important;'), false);

  card.querySelector('[data-pp-backdrop="waves"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.backdropMode, 'waves');
  assert.ok(document.getElementById('polyprism-theme').textContent.includes('/* Polyprism backdrop: waves */'));

  card.querySelector('[data-pp-backdrop="off"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.backdropMode, 'off');
  assert.ok(document.getElementById('polyprism-theme').textContent.includes('/* Polyprism backdrop: off */'));

  assert.ok(card.querySelector('[data-pp-wallpaper="image"]'));
  assert.ok(card.querySelector('[data-pp-wallpaper="video"]'));
  assert.equal(card.querySelector('[data-pp-pack]'), null);

  card.querySelector('[data-pp-wallpaper="image"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.wallpaperMode, 'image');
  assert.ok(card.querySelector('[data-pp-pack="gemini"]'));
  assert.ok(card.querySelector('[data-pp-wp-opacity="true"]'));

  card.querySelector('[data-pp-pack="gemini"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.wallpaperPack, 'gemini');

  assert.ok(card.querySelector('[data-pp-boot="on"]'));
  assert.ok(card.querySelector('[data-pp-boot-replay="true"]'));
  card.querySelector('[data-pp-boot="on"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.bootEnabled, true);

  assert.ok(card.querySelector('[data-pp-locale="zh-CN"]'));
  assert.ok(card.querySelector('[data-pp-locale="en"]'));
  card.querySelector('[data-pp-locale="en"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.locale, 'en');

  // Cleanup removes all Polyprism nodes cleanly
  const cleanupRes = sandbox.__POLYPRISM_REMOVE__();
  assert.equal(cleanupRes.ok, true);
  assert.equal(document.querySelectorAll('[data-polyprism-ui="true"]').length, 0);
  assert.equal(document.getElementById('polyprism-theme'), null);
  assert.equal(document.getElementById('polyprism-ui-styles'), null);
});

test('day/night followSystem auto-pairing swaps lightTheme and darkTheme on native appearance change without yielding', async () => {
  const { sandbox, document, body, MockElement } = createMockDomSandbox();

  const settingsModal = new MockElement('div');
  settingsModal.className = 'settings-modal-container';
  const agyCard = new MockElement('div');
  agyCard.className = 'agy-card';
  const toggleGroup = new MockElement('div');
  toggleGroup.setAttribute('data-slot', 'toggle-group');
  for (const label of ['System', 'Light', 'Dark']) {
    const b = new MockElement('button');
    b.setAttribute('aria-label', label);
    toggleGroup.appendChild(b);
  }
  agyCard.appendChild(toggleGroup);
  settingsModal.appendChild(agyCard);
  body.appendChild(settingsModal);

  const nebula = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));
  const aurora = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'aurora.json'), 'utf8'));
  const glade = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'glade.json'), 'utf8'));
  const mist = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'mist.json'), 'utf8'));
  const tokenMap = JSON.parse(await readFile(join(ROOT_DIR, 'hosts', 'antigravity', 'tokens.json'), 'utf8'));
  const catalog = buildThemeCatalog({ themes: [nebula, aurora, glade, mist], tokenMap, patchesCss: '' });
  const compiled = compileTheme({ theme: mist, tokenMap, opticalMode: 'prism', backdropMode: 'gemini', motionLevel: 'subtle' });

  const inAppUiScript = buildInAppUiScript({
    catalog,
    activeThemeId: 'mist',
    followSystem: false,
    lightTheme: 'mist',
    darkTheme: 'nebula',
  });

  const bootstrap = buildAntiFoucBootstrapScript({
    themeId: 'mist',
    antiFoucBg: compiled.antiFoucBg,
    mainCss: compiled.mainCss,
    shadowCss: compiled.shadowCss,
    appearance: compiled.appearance,
    yieldOnNativeAppearanceChange: true,
    inAppUiScript,
  });

  vm.runInNewContext(bootstrap, sandbox);

  const card = agyCard.querySelector('[data-polyprism-settings-card="true"]');
  assert.ok(card);
  assert.equal(card.querySelector('[data-pp-light-theme]'), null);

  // Enable followSystem -> mounts day/night selectors
  card.querySelector('[data-pp-follow-system="on"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.followSystem, true);
  assert.ok(card.querySelector('[data-pp-light-theme="glade"]'));
  assert.ok(card.querySelector('[data-pp-dark-theme="aurora"]'));

  // Pick glade (day) and aurora (night)
  card.querySelector('[data-pp-light-theme="glade"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.lightTheme, 'glade');
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.themeId, 'glade');
  card.querySelector('[data-pp-dark-theme="aurora"]').onclick({ stopPropagation() {} });
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.darkTheme, 'aurora');

  // Switch body class to dark -> auto-switches to aurora WITHOUT yielding
  body.className = 'theme-standalone theme-dark';
  assert.equal(sandbox.__POLYPRISM_STATE__.yielded, false);
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.themeId, 'aurora');
  assert.equal(document.getElementById('polyprism-theme').getAttribute('data-polyprism-theme'), 'aurora');

  // Switch body class back to light -> auto-switches to glade WITHOUT yielding
  body.className = 'theme-standalone theme-light';
  assert.equal(sandbox.__POLYPRISM_STATE__.yielded, false);
  assert.equal(sandbox.__POLYPRISM_UI_STATE__.themeId, 'glade');
  assert.equal(document.getElementById('polyprism-theme').getAttribute('data-polyprism-theme'), 'glade');
});
