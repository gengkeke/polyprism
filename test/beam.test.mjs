import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildBeamRuntimeScript, normalizeBeamMode } from '../core/beam-runtime.mjs';

function createBeamMockDom() {
  class MockNode {
    constructor(tagName) {
      this.nodeType = 1;
      this.tagName = tagName.toUpperCase();
      this.id = '';
      this.className = '';
      this.textContent = '';
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.style = {};
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'class') this.className = String(v);
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    appendChild(ch) {
      ch.parentNode = this;
      ch.parentElement = this;
      this.children.push(ch);
      return ch;
    }
    removeChild(ch) {
      this.children = this.children.filter((c) => c !== ch);
      ch.parentNode = null;
      return ch;
    }
    get firstChild() {
      return this.children[0] || null;
    }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
      this.parentNode = null;
      this.parentElement = null;
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (matches(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    getBoundingClientRect() {
      return { width: 768, height: 82 };
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
    querySelectorAll(sel) {
      const sels = sel.split(',').map((s) => s.trim()).filter(Boolean);
      const out = [];
      const walk = (n) => {
        for (const ch of n.children || []) {
          out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out.filter((n) => sels.some((s) => matches(n, s)));
    }
  }

  const matches = (node, sel) => {
    const s = sel.trim();
    if (!s) return false;
    const parts = s.split(':not(');
    const base = parts[0].trim();
    if (base.startsWith('.')) {
      if (!node.className.split(/\s+/).includes(base.slice(1))) return false;
    } else if (base.startsWith('#')) {
      if (node.id !== base.slice(1)) return false;
    } else if (base.startsWith('[')) {
      const m = base.match(/^\[([^=\]]+)(?:="([^"]+)")?\]$/);
      if (!m) return false;
      if (m[2] !== undefined ? node.getAttribute(m[1]) !== m[2] : !node.attributes.has(m[1])) return false;
    } else if (node.tagName.toLowerCase() !== base.toLowerCase()) {
      return false;
    }
    for (let i = 1; i < parts.length; i++) {
      const inner = parts[i].replace(/\)$/, '').trim();
      if (matches(node, inner)) return false;
    }
    return true;
  };

  const html = new MockNode('html');
  const head = new MockNode('head');
  const body = new MockNode('body');
  const composer = new MockNode('div');
  composer.className = 'surface-composer rounded-2xl';
  body.appendChild(composer);
  html.appendChild(head);
  html.appendChild(body);

  const findAll = (n) => {
    const out = [n];
    for (const ch of n.children || []) out.push(...findAll(ch));
    return out;
  };

  const document = {
    documentElement: html,
    head,
    body,
    createElement: (tag) => new MockNode(tag),
    createElementNS: (_ns, tag) => new MockNode(tag),
    getElementById: (id) => findAll(html).find((n) => n.id === id) || null,
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const sels = sel.split(',').map((s) => s.trim()).filter(Boolean);
      return findAll(html).filter((n) => sels.some((s) => matches(n, s)));
    },
  };

  const sandbox = {
    window: {},
    document,
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    getComputedStyle: () => ({ borderRadius: '21px' }),
    setTimeout,
    clearTimeout,
  };
  sandbox.window = sandbox;
  return { sandbox, document, composer };
}

test('normalizeBeamMode accepts always, active, off and defaults to always', () => {
  assert.equal(normalizeBeamMode('always'), 'always');
  assert.equal(normalizeBeamMode('active'), 'active');
  assert.equal(normalizeBeamMode('off'), 'off');
  assert.equal(normalizeBeamMode('unknown'), 'always');
});

test('beam runtime mounts pure-DOM SVG perimeter arcs on .surface-composer and cleans up zero residue', () => {
  const script = buildBeamRuntimeScript({
    beamMode: 'always',
    appearance: 'dark',
    themeId: 'nebula',
    accentColor: '#9D7BFF',
  });
  assert.equal(script.includes('innerHTML'), false);

  const { sandbox, document, composer } = createBeamMockDom();
  vm.runInNewContext(script, sandbox);

  const svg = composer.querySelector('[data-polyprism-beam="true"]');
  assert.ok(svg, 'Expected .pp-beam-svg mounted inside .surface-composer');
  assert.equal(svg.getAttribute('data-polyprism-ui'), 'true');
  assert.equal(svg.getAttribute('data-ag-plugin-ui'), 'true');
  assert.equal(svg.getAttribute('data-mode'), 'always');
  assert.equal(svg.getAttribute('viewBox'), '0 0 768 82');

  const paths = svg.querySelectorAll('path');
  assert.equal(paths.length, 2);
  assert.equal(paths[0].getAttribute('class'), 'pp-beam-glow');
  assert.equal(paths[1].getAttribute('class'), 'pp-beam-core');
  assert.equal(paths[0].getAttribute('pathLength'), '100');
  assert.ok(paths[0].getAttribute('d').startsWith('M '));

  // Switch to active mode updates attribute in-place
  sandbox.__POLYPRISM_BEAM__.update({ beamMode: 'active', themeId: 'aurora' });
  assert.equal(svg.getAttribute('data-mode'), 'active');
  assert.equal(svg.getAttribute('data-theme'), 'aurora');

  // Switch to off removes all beam DOM and styles
  sandbox.__POLYPRISM_BEAM__.update({ beamMode: 'off' });
  assert.equal(document.querySelector('[data-polyprism-beam="true"]'), null);
  assert.equal(document.getElementById('polyprism-beam-styles'), null);

  // Switch back to always re-mounts cleanly
  sandbox.__POLYPRISM_BEAM__.update({ beamMode: 'always' });
  assert.ok(composer.querySelector('[data-polyprism-beam="true"]'));

  // Cleanup leaves zero residue
  sandbox.__POLYPRISM_BEAM_CLEANUP__();
  assert.equal(document.querySelector('[data-polyprism-beam="true"]'), null);
  assert.equal(document.getElementById('polyprism-beam-styles'), null);
  assert.equal(sandbox.__POLYPRISM_BEAM__, undefined);
});
