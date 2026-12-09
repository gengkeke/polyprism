import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildAntiFoucBootstrapScript } from '../core/injector.mjs';

/**
 * Create a minimal mock DOM environment inside a `vm` context for testing `buildAntiFoucBootstrapScript`.
 */
function createMockDomSandbox() {
  const observers = [];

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

  class MockElement {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.id = '';
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.style = {};
      this.dataset = {};
      this.textContent = '';
      this.shadowRoot = null;
      this._className = '';
    }
    get className() {
      return this._className;
    }
    set className(val) {
      this._className = val;
      notifyObservers(this, 'class');
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') this.id = String(v);
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode.children)) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
      this.parentNode = null;
    }
    attachShadow(init) {
      const sr = new MockShadowRoot(this);
      if (init?.mode === 'open') this.shadowRoot = sr;
      return sr;
    }
    querySelectorAll() {
      return [];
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
      const m = selector.match(/data-polyprism-id="([^"]+)"/);
      if (m) return findAll(html).find((n) => n.getAttribute('data-polyprism-id') === m[1]) || null;
      return null;
    },
    querySelectorAll(selector) {
      const all = findAll(html);
      if (selector === '*') return all;
      if (selector.includes('data-polyprism-id')) {
        return all.filter((n) => n.hasAttribute('data-polyprism-id'));
      }
      return [];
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
  };
  sandbox.window = sandbox;
  return { sandbox, document, head, body, MockElement };
}

test('bootstrap script injects anti-FOUC bg, shadow styles, ignores font-size mutations, and yields on native light/dark switch', async () => {
  const { sandbox, document, body, MockElement } = createMockDomSandbox();

  const script = buildAntiFoucBootstrapScript({
    themeId: 'ink',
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
  assert.equal(styleEl.getAttribute('data-polyprism-theme'), 'ink');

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
