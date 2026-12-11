import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildHomeRuntimeScript } from '../core/home-runtime.mjs';

function createHomeSandbox() {
  const observers = [];
  const intervals = new Set();
  let seq = 0;

  const matchesSingleToken = (node, rawToken) => {
    const notParts = [];
    const base = rawToken.replace(/:not\(([^)]+)\)/g, (_, inner) => {
      notParts.push(inner.trim());
      return '';
    }).trim();

    for (const np of notParts) {
      if (matchesSingleToken(node, np)) return false;
    }

    if (!base) return true;
    if (base.startsWith('.')) {
      return node._className.split(/\s+/).includes(base.slice(1));
    }
    const attrMatch = base.match(/^([a-z0-9_-]+)?\[([^=\]]+)(?:="([^"]+)")?\]$/i);
    if (attrMatch) {
      const [, tag, attr, val] = attrMatch;
      if (tag && node.tagName.toLowerCase() !== tag.toLowerCase()) return false;
      return val !== undefined ? node.getAttribute(attr) === val : node.hasAttribute(attr);
    }
    return node.tagName.toLowerCase() === base.toLowerCase();
  };

  const matchesSelectorClause = (node, clause) => {
    const parts = clause.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return false;
    if (!matchesSingleToken(node, parts[parts.length - 1])) return false;
    let cur = node.parentElement;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (cur && !matchesSingleToken(cur, parts[i])) {
        cur = cur.parentElement;
      }
      if (!cur) return false;
      cur = cur.parentElement;
    }
    return true;
  };

  class MockEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.id = '';
      this._className = '';
      this.attributes = new Map();
      this.children = [];
      this.parentNode = null;
      this.parentElement = null;
      this.nextSibling = null;
      this.textContent = '';
      this.style = {};
      this.onclick = null;
      this.dispatchedEvents = [];
    }
    get className() {
      return this._className;
    }
    set className(val) {
      this._className = String(val);
    }
    setAttribute(k, v) {
      const s = String(v);
      this.attributes.set(k, s);
      if (k === 'id') this.id = s;
      if (k === 'class') this._className = s;
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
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
      if (this.parentNode) {
        const rest = this.parentNode.children.filter((c) => c !== this);
        this.parentNode.children = rest;
        for (let i = 0; i < rest.length; i++) {
          rest[i].nextSibling = rest[i + 1] || null;
        }
      }
      this.parentNode = null;
      this.parentElement = null;
      this.nextSibling = null;
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (matchesSingleToken(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    querySelectorAll(selector) {
      const clauses = selector.split(',').map((s) => s.trim()).filter(Boolean);
      const all = [];
      const walk = (n) => {
        for (const c of n.children) {
          all.push(c);
          walk(c);
        }
      };
      walk(this);
      return all.filter((el) => clauses.some((cl) => matchesSelectorClause(el, cl)));
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
    focus() {}
    dispatchEvent(ev) {
      this.dispatchedEvents.push(ev.type);
      return true;
    }
  }

  class MockMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() {
      this.disconnected = true;
    }
  }

  const html = new MockEl('html');
  const head = new MockEl('head');
  const body = new MockEl('body');
  html.appendChild(head);
  html.appendChild(body);

  const allNodes = (root) => {
    const out = [root];
    for (const c of root.children) out.push(...allNodes(c));
    return out;
  };

  const document = {
    documentElement: html,
    head,
    body,
    hidden: false,
    createElement(tag) {
      return new MockEl(tag);
    },
    createElementNS(_ns, tag) {
      return new MockEl(tag);
    },
    getElementById(id) {
      return allNodes(html).find((n) => n.id === id) || null;
    },
    querySelectorAll(selector) {
      const clauses = selector.split(',').map((s) => s.trim()).filter(Boolean);
      return allNodes(html).filter((el) => clauses.some((cl) => matchesSelectorClause(el, cl)));
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
  };

  class MockEvent {
    constructor(type, opts) {
      this.type = type;
      this.bubbles = Boolean(opts?.bubbles);
    }
  }

  const sandbox = {
    window: {},
    document,
    Event: MockEvent,
    MutationObserver: MockMutationObserver,
    requestAnimationFrame: (fn) => fn(),
    setTimeout: (fn) => fn(),
    setInterval: () => {
      const id = ++seq;
      intervals.add(id);
      return id;
    },
    clearInterval: (id) => {
      intervals.delete(id);
    },
  };
  sandbox.window = sandbox;
  return { sandbox, document, body, MockEl, observers, intervals };
}

test('home runtime mounts hero and 4 prompt starter cards on empty .agy-home without auto-sending and unmounts on conversation', async () => {
  const script = buildHomeRuntimeScript({
    enabled: true,
    themeName: '星穹 · Nebula',
    backdropMode: 'gemini',
    wallpaperMode: 'video',
  });

  assert.equal(script.includes('innerHTML'), false);

  const { sandbox, document, body, MockEl, observers, intervals } = createHomeSandbox();
  const homeRoot = new MockEl('div');
  homeRoot.className = 'agy-home';
  const composer = new MockEl('div');
  composer.className = 'surface-composer';
  composer.setAttribute('data-testid', 'agent-input-box');
  const editor = new MockEl('div');
  editor.setAttribute('contenteditable', 'true');
  let sendClicked = false;
  const sendBtn = new MockEl('button');
  sendBtn.setAttribute('data-testid', 'send-button');
  sendBtn.onclick = () => {
    sendClicked = true;
  };
  composer.appendChild(editor);
  composer.appendChild(sendBtn);
  homeRoot.appendChild(composer);
  body.appendChild(homeRoot);

  vm.runInNewContext(script, sandbox);

  // Mounted around composer
  assert.equal(sandbox.__POLYPRISM_HOME__.state.mounted, true);
  const hero = homeRoot.querySelector('[data-polyprism-home-hero="true"]');
  const deck = homeRoot.querySelector('[data-polyprism-home-deck="true"]');
  assert.ok(hero);
  assert.ok(deck);
  assert.equal(homeRoot.children[0], hero);
  assert.equal(homeRoot.children[1], composer);
  assert.equal(homeRoot.children[2], deck);
  assert.equal(deck.querySelectorAll('.pp-home-card').length, 4);

  // Clicking first starter card fills editor WITHOUT sending
  deck.querySelectorAll('.pp-home-card')[0].onclick();
  assert.ok(editor.textContent.length > 5);
  assert.ok(editor.dispatchedEvents.includes('input'));
  assert.equal(sendClicked, false);

  // Live meta sync
  sandbox.__POLYPRISM_HOME__.updateMeta({ backdropMode: 'aurora', wallpaperMode: 'image' });
  assert.ok(hero.querySelector('[data-pp-home-meta="true"]').textContent.includes('aurora'));

  // Toggle off & back on
  assert.equal(sandbox.__POLYPRISM_HOME__.setEnabled(false), false);
  assert.equal(sandbox.__POLYPRISM_HOME__.state.mounted, false);
  assert.equal(sandbox.__POLYPRISM_HOME__.setEnabled(true), true);
  assert.equal(sandbox.__POLYPRISM_HOME__.state.mounted, true);

  // When an active conversation turn appears, home studio unmounts immediately
  const turn = new MockEl('div');
  turn.setAttribute('data-testid', 'conversation-navigator-turn');
  body.appendChild(turn);
  observers[0].cb([{ target: body }]);
  assert.equal(sandbox.__POLYPRISM_HOME__.state.mounted, false);
  assert.equal(document.querySelectorAll('[data-polyprism-home="true"]').length, 0);

  // Full cleanup removes timers, observer, and global controller
  assert.equal(sandbox.__POLYPRISM_HOME_CLEANUP__(), true);
  assert.equal(intervals.size, 0);
  assert.equal(observers[0].disconnected, true);
  assert.equal(sandbox.__POLYPRISM_HOME__, undefined);
});
