/**
 * Lossless DOM Chinese localization engine for Antigravity (`zh-CN` <-> `en`).
 * Uses pure DOM TreeWalker + WeakMap original-text storage + MutationObserver (0 innerHTML),
 * supports `user/i18n.override.json`, and strictly isolates user chats, code blocks,
 * file URIs, and Polyprism UI elements.
 * @module core/i18n-runtime
 */

import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { getUserPaths } from './state.mjs';

export const LOCALE_MODES = Object.freeze(['zh-CN', 'en']);

/**
 * Normalize a locale string into `'zh-CN'` or `'en'`.
 * @param {string | undefined | null} val
 * @returns {'zh-CN' | 'en'}
 */
export function normalizeLocale(val) {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'en' || s === 'en-us' || s === 'off' || s === 'english') {
    return 'en';
  }
  return 'zh-CN';
}

async function readJsonSafe(filePath) {
  try {
    const raw = await readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Load host `i18n/zh-CN.json` merged with optional `user/i18n.override.json`.
 * Keys set to `""` or `null` in `user/i18n.override.json` remove built-in translations.
 * @param {{ hostDir?: string, userDir?: string }} [options]
 * @returns {Promise<Record<string, string>>}
 */
export async function loadHostI18nDictionary({ hostDir, userDir } = {}) {
  const baseDict = hostDir ? await readJsonSafe(join(resolve(hostDir), 'i18n', 'zh-CN.json')) : {};
  const resolvedUserDir = getUserPaths(userDir).userDir;
  const overrideDict = await readJsonSafe(join(resolvedUserDir, 'i18n.override.json'));

  /** @type {Record<string, string>} */
  const merged = {};
  for (const [k, v] of Object.entries(baseDict)) {
    if (typeof v === 'string' && v.trim()) {
      merged[k] = v;
    }
  }
  for (const [k, v] of Object.entries(overrideDict)) {
    if (v === null || v === '') {
      delete merged[k];
    } else if (typeof v === 'string') {
      merged[k] = v;
    }
  }
  return merged;
}

/**
 * Build an idempotent browser runtime script applying lossless `zh-CN` / `en` localization.
 * @param {{
 *   locale?: 'zh-CN' | 'en',
 *   dict?: Record<string, string>
 * }} [options]
 * @returns {string}
 */
export function buildI18nRuntimeScript({
  locale = 'zh-CN',
  dict = {},
} = {}) {
  const payload = JSON.stringify({
    locale: normalizeLocale(locale),
    dict: dict && typeof dict === 'object' ? dict : {},
  });

  return `(() => {
  const initCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const prev = window.__POLYPRISM_I18N__;
  if (prev && typeof prev.dispose === 'function') {
    try { prev.dispose(); } catch {}
  }

  const normalizeLoc = (v) => {
    const s = String(v ?? '').trim().toLowerCase();
    return (s === 'en' || s === 'en-us' || s === 'off' || s === 'english') ? 'en' : 'zh-CN';
  };

  const DICT = Object.assign(Object.create(null), initCfg.dict || {});
  const RE_CURLY_APOS = /[\\u2018\\u2019]/g;
  const DICT_APOS = new Map();
  const DICT_CI = new Map();
  for (const k in DICT) {
    const v = DICT[k];
    if (typeof v !== 'string') continue;
    const kNorm = (k.indexOf('\\u2019') !== -1 || k.indexOf('\\u2018') !== -1)
      ? k.replace(RE_CURLY_APOS, "'")
      : k;
    if (kNorm !== k && !(kNorm in DICT) && !DICT_APOS.has(kNorm)) {
      DICT_APOS.set(kNorm, v);
    }
    const lk = kNorm.toLowerCase();
    if (!DICT_CI.has(lk)) DICT_CI.set(lk, v);
  }

  const CONTAINER_EXCLUDE = [
    'code',
    'pre',
    'kbd',
    'samp',
    'style',
    'script',
    'noscript',
    'svg',
    '[data-polyprism-ui]',
    '[data-ag-plugin-ui]',
    '[data-ag-no-i18n]',
    '[data-ag-sb-ui]',
    '[data-ag-token-ui]',
    '[data-ag-quota-ui]',
    '[data-markdown-root]',
    '[data-testid="user-message-content"]',
    '.agy-user-bubble',
    '[data-testid="agent-response"]',
    '[data-testid="conversation-navigator-turn"]',
    '.monaco-editor',
    '.monaco-diff-editor',
    '.view-lines',
    '.xterm',
    '[data-uri^="file:"]',
    '[data-uri^="vscode-"]',
    '[data-testid="project-header"]',
    '[data-testid="conversation-row-sidebar"]',
  ].join(', ');

  const TEXT_EXCLUDE = 'textarea, input, [contenteditable="true"], ' + CONTAINER_EXCLUDE;
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  const UNIT_REL = {
    s: '秒', sec: '秒', secs: '秒',
    m: '分钟', min: '分钟', mins: '分钟',
    h: '小时', hr: '小时', hrs: '小时',
    d: '天', w: '周', mo: '个月', y: '年', yr: '年', yrs: '年',
  };

  const origTextMap = new WeakMap();
  const translatedTexts = new Set();
  const origAttrMap = new WeakMap();
  const translatedAttrEls = new Set();

  const state = {
    locale: normalizeLoc(initCfg.locale),
    observer: null,
    flushTimer: null,
    pendingRoots: new Set(),
    translatedCount: 0,
  };

  const formatDurationTokens = (raw) => {
    return String(raw)
      .replace(/(\\d+(?:\\.\\d+)?)\\s*ms\\b/gi, '$1 毫秒')
      .replace(/(\\d+(?:\\.\\d+)?)\\s*s\\b/gi, '$1 秒')
      .replace(/(\\d+(?:\\.\\d+)?)\\s*m\\b/gi, '$1 分')
      .replace(/(\\d+(?:\\.\\d+)?)\\s*h\\b/gi, '$1 小时')
      .replace(/(\\d+(?:\\.\\d+)?)\\s*d\\b/gi, '$1 天');
  };

  const translateDynamic = (s) => {
    let m;
    if ((m = s.match(/^Thought for\\s+(.+?)\\s*$/i))) {
      return '思考了 ' + formatDurationTokens(m[1]);
    }
    if ((m = s.match(/^Worked for\\s+(.+?)\\s*$/i))) {
      return '已工作 ' + formatDurationTokens(m[1]);
    }
    if ((m = s.match(/^(\\d+)\\s+files?\\s+changed$/i))) {
      return m[1] + ' 个文件变更';
    }
    if ((m = s.match(/^(\\d+)\\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|w|mo|y|yr|yrs)\\s+ago$/i))) {
      const unit = UNIT_REL[m[2].toLowerCase()] || m[2];
      return m[1] + ' ' + unit + '前';
    }
    if ((m = s.match(/^(\\d+(?:\\.\\d+)?)%\\s+left$/i))) {
      return '剩余 ' + m[1] + '%';
    }
    if ((m = s.match(/^(\\d+(?:\\.\\d+)?)%\\s+used$/i))) {
      return '已用 ' + m[1] + '%';
    }
    if ((m = s.match(/^Resets in\\s+(\\d+)\\s*d\\s+(\\d+)\\s*h$/i))) {
      return m[1] + ' 天 ' + m[2] + ' 小时后重置';
    }
    if ((m = s.match(/^Resets in\\s+(\\d+)\\s*h\\s+(\\d+)\\s*m$/i))) {
      return m[1] + ' 小时 ' + m[2] + ' 分钟后重置';
    }
    if ((m = s.match(/^Resets in\\s+(\\d+)\\s*m$/i))) {
      return m[1] + ' 分钟后重置';
    }
    if ((m = s.match(/^Hey\\s+(.+?),\\s+what should we build today\\?$/i))) {
      return '你好 ' + m[1] + '，今天想一起构建什么？';
    }
    return undefined;
  };

  const dictLookupCore = (s) => {
    const exact = DICT[s];
    if (typeof exact === 'string') return exact;
    const sNorm = (s.indexOf('\\u2019') !== -1 || s.indexOf('\\u2018') !== -1)
      ? s.replace(RE_CURLY_APOS, "'")
      : s;
    if (sNorm !== s) {
      const exactNorm = DICT[sNorm];
      if (typeof exactNorm === 'string') return exactNorm;
    }
    const apos = DICT_APOS.get(sNorm);
    if (typeof apos === 'string') return apos;
    const c0 = sNorm.charCodeAt(0);
    if (c0 >= 65 && c0 <= 90) {
      return DICT_CI.get(sNorm.toLowerCase());
    }
    return undefined;
  };

  const lookupString = (s) => {
    if (!s || s.length > 320) return undefined;
    if (!/[A-Za-z]/.test(s)) return undefined;
    if (/^(https?:\\/\\/|file:|vscode:)/i.test(s)) return undefined;
    if (/^([a-zA-Z]:[\\\\/]|\\/[\\w.-]+\\/)/.test(s)) return undefined;

    const hit = dictLookupCore(s);
    if (typeof hit === 'string') return hit;

    if (s.endsWith('\\u2026')) {
      const swap = dictLookupCore(s.slice(0, -1) + '...');
      if (typeof swap === 'string') return swap;
      const bare = dictLookupCore(s.slice(0, -1));
      if (typeof bare === 'string') {
        return bare.endsWith('\\u2026') || bare.endsWith('...') ? bare : bare + '\\u2026';
      }
    } else if (s.endsWith('...')) {
      const swap = dictLookupCore(s.slice(0, -3) + '\\u2026');
      if (typeof swap === 'string') return swap;
      const bare = dictLookupCore(s.slice(0, -3));
      if (typeof bare === 'string') {
        return bare.endsWith('...') || bare.endsWith('\\u2026') ? bare : bare + '...';
      }
    } else if (s.length > 2 && s.endsWith(':')) {
      const bare = dictLookupCore(s.slice(0, -1));
      if (typeof bare === 'string') {
        return bare.endsWith('：') || bare.endsWith(':') ? bare : bare + '：';
      }
    }
    return translateDynamic(s);
  };

  const isExcluded = (el, sel) => {
    if (!el || el.nodeType !== 1) return false;
    if (typeof el.closest === 'function') {
      try { return Boolean(el.closest(sel)); } catch {}
    }
    return false;
  };

  const translateTextNode = (node) => {
    if (!node || node.nodeType !== 3) return;
    const val = node.nodeValue;
    if (!val || !/[A-Za-z]/.test(val)) return;

    const prevRec = origTextMap.get(node);
    if (prevRec && val === prevRec.zh) return;

    const parent = node.parentElement || node.parentNode;
    if (parent && isExcluded(parent, TEXT_EXCLUDE)) return;

    const lead = val.match(/^\\s*/)[0];
    const trail = val.match(/\\s*$/)[0];
    const core = val.slice(lead.length, val.length - trail.length);
    if (!core) return;

    const zhCore = lookupString(core);
    if (!zhCore) return;
    const zhFull = lead + zhCore + trail;
    if (zhFull === val) return;

    origTextMap.set(node, { orig: val, zh: zhFull });
    translatedTexts.add(node);
    node.nodeValue = zhFull;
    state.translatedCount++;
  };

  const translateElementAttrs = (el) => {
    if (!el || el.nodeType !== 1) return;
    if (isExcluded(el, CONTAINER_EXCLUDE)) return;

    for (const attr of ATTRS) {
      if (typeof el.getAttribute !== 'function') continue;
      const val = el.getAttribute(attr);
      if (!val || !/[A-Za-z]/.test(val)) continue;

      let elMap = origAttrMap.get(el);
      const prevRec = elMap ? elMap.get(attr) : null;
      if (prevRec && val === prevRec.zh) continue;

      const trimmed = val.trim();
      const zh = lookupString(trimmed);
      if (!zh || zh === trimmed) continue;

      if (!elMap) {
        elMap = new Map();
        origAttrMap.set(el, elMap);
      }
      elMap.set(attr, { orig: val, zh });
      translatedAttrEls.add(el);
      el.setAttribute(attr, zh);
      state.translatedCount++;
    }
  };

  const scanRoot = (root) => {
    if (state.locale !== 'zh-CN' || !root) return;

    if (root.nodeType === 3) {
      translateTextNode(root);
      return;
    }

    if (root.nodeType === 1) {
      if (isExcluded(root, CONTAINER_EXCLUDE)) return;
      translateElementAttrs(root);
    }

    if (typeof document.createTreeWalker === 'function') {
      const tw = document.createTreeWalker(root, 5 /* SHOW_ELEMENT | SHOW_TEXT */);
      let cur = tw.nextNode();
      while (cur) {
        if (cur.nodeType === 1) {
          if (!isExcluded(cur, CONTAINER_EXCLUDE)) {
            translateElementAttrs(cur);
          }
        } else if (cur.nodeType === 3) {
          translateTextNode(cur);
        }
        cur = tw.nextNode();
      }
      return;
    }

    // Minimal fallback walk if a test DOM omits createTreeWalker
    const walkFallback = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        translateTextNode(node);
        return;
      }
      if (node.nodeType === 1) {
        if (isExcluded(node, CONTAINER_EXCLUDE)) return;
        translateElementAttrs(node);
      }
      const chs = node.childNodes || node.children || [];
      for (let i = 0; i < chs.length; i++) walkFallback(chs[i]);
    };
    walkFallback(root);
  };

  const restoreAll = () => {
    for (const node of Array.from(translatedTexts)) {
      const rec = origTextMap.get(node);
      if (rec && node.nodeValue === rec.zh) {
        node.nodeValue = rec.orig;
      }
      origTextMap.delete(node);
    }
    translatedTexts.clear();

    for (const el of Array.from(translatedAttrEls)) {
      const elMap = origAttrMap.get(el);
      if (elMap) {
        for (const [attr, rec] of elMap.entries()) {
          if (typeof el.getAttribute === 'function' && el.getAttribute(attr) === rec.zh) {
            el.setAttribute(attr, rec.orig);
          }
        }
      }
      origAttrMap.delete(el);
    }
    translatedAttrEls.clear();
    state.translatedCount = 0;
  };

  const stopObserver = () => {
    if (state.flushTimer) {
      clearTimeout(state.flushTimer);
      state.flushTimer = null;
    }
    state.pendingRoots.clear();
    if (state.observer) {
      try { state.observer.disconnect(); } catch {}
      state.observer = null;
    }
  };

  const flushPending = () => {
    state.flushTimer = null;
    if (state.locale !== 'zh-CN') {
      state.pendingRoots.clear();
      return;
    }
    const batch = Array.from(state.pendingRoots);
    state.pendingRoots.clear();
    for (const node of batch) {
      scanRoot(node);
    }
  };

  const enqueueRoot = (node) => {
    if (!node || state.locale !== 'zh-CN') return;
    state.pendingRoots.add(node);
    if (!state.flushTimer && typeof setTimeout === 'function') {
      state.flushTimer = setTimeout(flushPending, 24);
    }
  };

  const startObserver = () => {
    if (state.observer || typeof MutationObserver === 'undefined') return;
    const target = document.body || document.documentElement;
    if (!target) return;
    const obs = new MutationObserver((mutations) => {
      if (state.locale !== 'zh-CN') return;
      for (const m of mutations) {
        if (m.type === 'characterData') {
          enqueueRoot(m.target);
        } else if (m.type === 'attributes') {
          enqueueRoot(m.target);
        } else if (m.type === 'childList' && m.addedNodes) {
          for (let i = 0; i < m.addedNodes.length; i++) {
            enqueueRoot(m.addedNodes[i]);
          }
        }
      }
    });
    obs.observe(target, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
    state.observer = obs;
  };

  const applyLocale = () => {
    if (state.locale === 'zh-CN') {
      scanRoot(document.body || document.documentElement);
      startObserver();
    } else {
      stopObserver();
      restoreAll();
    }
  };

  const controller = {
    get state() {
      return {
        locale: state.locale,
        dictSize: DICT_CI.size,
        translatedCount: state.translatedCount,
        observing: Boolean(state.observer),
      };
    },
    setLocale(next) {
      const normalized = normalizeLoc(next);
      state.locale = normalized;
      applyLocale();
      return normalized;
    },
    rescan() {
      if (state.locale === 'zh-CN') {
        scanRoot(document.body || document.documentElement);
      }
    },
    dispose() {
      stopObserver();
      restoreAll();
    },
  };

  window.__POLYPRISM_I18N__ = controller;
  window.__POLYPRISM_I18N_CLEANUP__ = () => {
    controller.dispose();
    delete window.__POLYPRISM_I18N__;
    return true;
  };

  applyLocale();
})();`;
}
