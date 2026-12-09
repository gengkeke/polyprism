import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  LOCALE_MODES,
  buildI18nRuntimeScript,
  loadHostI18nDictionary,
  normalizeLocale,
} from '../core/i18n-runtime.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOST_DIR = join(ROOT_DIR, 'hosts', 'antigravity');

function createI18nMockDom() {
  const observers = [];

  const matchesSingle = (node, raw) => {
    const s = raw.trim();
    if (!s || node.nodeType !== 1) return false;
    if (s.startsWith('.')) return node._className.split(/\s+/).includes(s.slice(1));
    const prefixAttr = s.match(/^\[([^=\]]+)\^="([^"]+)"\]$/);
    if (prefixAttr) {
      const val = node.getAttribute(prefixAttr[1]);
      return typeof val === 'string' && val.startsWith(prefixAttr[2]);
    }
    const attrMatch = s.match(/^([a-z0-9_-]+)?\[([^=\]]+)(?:="([^"]+)")?\]$/i);
    if (attrMatch) {
      const [, tag, attr, val] = attrMatch;
      if (tag && node.tagName.toLowerCase() !== tag.toLowerCase()) return false;
      return val !== undefined ? node.getAttribute(attr) === val : node.hasAttribute(attr);
    }
    return node.tagName.toLowerCase() === s.toLowerCase();
  };

  class MockText {
    constructor(val) {
      this.nodeType = 3;
      this.nodeValue = String(val);
      this.parentNode = null;
      this.parentElement = null;
    }
  }

  class MockEl {
    constructor(tag) {
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this._className = '';
      this.attributes = new Map();
      this.childNodes = [];
      this.parentNode = null;
      this.parentElement = null;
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
      this.childNodes.push(child);
      return child;
    }
    closest(selector) {
      const sels = selector.split(',').map((s) => s.trim()).filter(Boolean);
      let cur = this;
      while (cur) {
        if (sels.some((s) => matchesSingle(cur, s))) return cur;
        cur = cur.parentElement;
      }
      return null;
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
  const body = new MockEl('body');
  html.appendChild(body);

  const createTreeWalker = (root) => {
    const flat = [];
    const walk = (n) => {
      for (const ch of n.childNodes || []) {
        flat.push(ch);
        if (ch.nodeType === 1) walk(ch);
      }
    };
    walk(root);
    let idx = -1;
    return {
      nextNode() {
        idx += 1;
        return idx < flat.length ? flat[idx] : null;
      },
    };
  };

  const sandbox = {
    window: {},
    document: {
      documentElement: html,
      body,
      createTreeWalker,
    },
    MutationObserver: MockMutationObserver,
    setTimeout,
    clearTimeout,
  };
  sandbox.window = sandbox;

  const text = (str) => new MockText(str);
  const el = (tag, attrs = {}, children = []) => {
    const node = new MockEl(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    for (const ch of children) node.appendChild(typeof ch === 'string' ? text(ch) : ch);
    return node;
  };

  return { sandbox, body, el, text, observers };
}

test('normalizeLocale and loadHostI18nDictionary support base zh-CN + user override & suppression', async () => {
  assert.deepEqual(LOCALE_MODES, ['zh-CN', 'en']);
  assert.equal(normalizeLocale(undefined), 'zh-CN');
  assert.equal(normalizeLocale('cn'), 'zh-CN');
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('off'), 'en');

  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-i18n-'));
  try {
    await writeFile(
      join(userDir, 'i18n.override.json'),
      JSON.stringify({
        General: '自定义常规',
        Plugins: '',
        Open: null,
      }),
      'utf8'
    );

    const dict = await loadHostI18nDictionary({ hostDir: HOST_DIR, userDir });
    assert.ok(Object.keys(dict).length >= 2400);
    assert.equal(dict.General, '自定义常规');
    assert.equal('Plugins' in dict, false);
    assert.equal('Open' in dict, false);
    assert.equal(dict['Context Window'], '上下文窗口');
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});

test('i18n runtime translates UI, attributes & dynamic patterns while isolating code/chat/Polyprism UI and toggling losslessly', async () => {
  const dict = await loadHostI18nDictionary({ hostDir: HOST_DIR });
  const script = buildI18nRuntimeScript({ locale: 'zh-CN', dict });
  assert.equal(script.includes('innerHTML'), false);

  const { sandbox, body, el, observers } = createI18nMockDom();

  const navGeneral = el('span', {}, ['  General  ']);
  const navSettings = el('button', { title: 'Settings', 'aria-label': 'Settings' }, ['Appearance']);
  const searchInput = el('input', { placeholder: 'Search settings' }, []);
  const thoughtLbl = el('span', {}, ['Thought for 14s']);
  const workedLbl = el('span', {}, ['Worked for 2m']);
  const filesLbl = el('span', {}, ['5 files changed']);
  const agoLbl = el('span', {}, ['3h ago']);
  const leftLbl = el('span', {}, ['92% left']);
  const resetLbl = el('span', {}, ['Resets in 1d 5h']);
  const greetLbl = el('h1', {}, ['Hey G, what should we build today?']);

  // Isolated subtrees that MUST NEVER be translated
  const codeNode = el('code', {}, ['General']);
  const preNode = el('pre', {}, ['Appearance']);
  const userBubble = el('div', { class: 'agy-user-bubble' }, ['Settings and General']);
  const mdRoot = el('div', { 'data-markdown-root': 'true' }, ['Files Changed']);
  const polyprismUi = el('div', { 'data-polyprism-ui': 'true' }, ['Settings']);
  const projectHdr = el('div', { 'data-testid': 'project-header' }, ['Plugins']);

  for (const node of [
    navGeneral,
    navSettings,
    searchInput,
    thoughtLbl,
    workedLbl,
    filesLbl,
    agoLbl,
    leftLbl,
    resetLbl,
    greetLbl,
    codeNode,
    preNode,
    userBubble,
    mdRoot,
    polyprismUi,
    projectHdr,
  ]) {
    body.appendChild(node);
  }

  vm.runInNewContext(script, sandbox);

  assert.equal(navGeneral.childNodes[0].nodeValue, '  常规  ');
  assert.equal(navSettings.childNodes[0].nodeValue, '外观');
  assert.equal(navSettings.getAttribute('title'), '系统设置');
  assert.equal(navSettings.getAttribute('aria-label'), '系统设置');
  assert.equal(searchInput.getAttribute('placeholder'), '搜索设置');
  assert.equal(thoughtLbl.childNodes[0].nodeValue, '思考了 14 秒');
  assert.equal(workedLbl.childNodes[0].nodeValue, '已工作 2 分');
  assert.equal(filesLbl.childNodes[0].nodeValue, '5 个文件变更');
  assert.equal(agoLbl.childNodes[0].nodeValue, '3 小时前');
  assert.equal(leftLbl.childNodes[0].nodeValue, '剩余 92%');
  assert.equal(resetLbl.childNodes[0].nodeValue, '1 天 5 小时后重置');
  assert.equal(greetLbl.childNodes[0].nodeValue, '你好 G，今天想一起构建什么？');

  // Strict isolation verified
  assert.equal(codeNode.childNodes[0].nodeValue, 'General');
  assert.equal(preNode.childNodes[0].nodeValue, 'Appearance');
  assert.equal(userBubble.childNodes[0].nodeValue, 'Settings and General');
  assert.equal(mdRoot.childNodes[0].nodeValue, 'Files Changed');
  assert.equal(polyprismUi.childNodes[0].nodeValue, 'Settings');
  assert.equal(projectHdr.childNodes[0].nodeValue, 'Plugins');

  // Toggle EN restores exact originals & disconnects observer
  assert.equal(sandbox.__POLYPRISM_I18N__.setLocale('en'), 'en');
  assert.equal(navGeneral.childNodes[0].nodeValue, '  General  ');
  assert.equal(navSettings.childNodes[0].nodeValue, 'Appearance');
  assert.equal(navSettings.getAttribute('title'), 'Settings');
  assert.equal(searchInput.getAttribute('placeholder'), 'Search settings');
  assert.equal(thoughtLbl.childNodes[0].nodeValue, 'Thought for 14s');
  assert.equal(sandbox.__POLYPRISM_I18N__.state.observing, false);

  // Toggle back to zh-CN re-applies cleanly
  assert.equal(sandbox.__POLYPRISM_I18N__.setLocale('zh-CN'), 'zh-CN');
  assert.equal(navGeneral.childNodes[0].nodeValue, '  常规  ');
  assert.equal(navSettings.childNodes[0].nodeValue, '外观');
  assert.equal(sandbox.__POLYPRISM_I18N__.state.observing, true);

  // Cleanup restores original English, disconnects observer, deletes controller
  assert.equal(sandbox.__POLYPRISM_I18N_CLEANUP__(), true);
  assert.equal(navGeneral.childNodes[0].nodeValue, '  General  ');
  assert.equal(navSettings.getAttribute('title'), 'Settings');
  assert.equal(observers.every((o) => o.disconnected), true);
  assert.equal(sandbox.__POLYPRISM_I18N__, undefined);
});
