/**
 * Anti-FOUC bootstrap script builder, Shadow DOM piercing, native appearance auto-yield,
 * persistent CDP injection, session verification, and clean removal.
 * @module core/injector
 */

/**
 * Build an idempotent browser-side bootstrap script for `Page.addScriptToEvaluateOnNewDocument`
 * and `Runtime.evaluate`.
 *
 * @param {{
 *   styleId?: string,
 *   themeId?: string,
 *   antiFoucBg: string,
 *   mainCss: string,
 *   shadowCss: string,
 *   appearance: 'dark' | 'light',
 *   yieldOnNativeAppearanceChange?: boolean,
 *   safeMode?: boolean,
 *   inAppUiScript?: string,
 *   backdropScript?: string,
 *   beamScript?: string,
 *   wallpaperScript?: string,
 *   homeScript?: string,
 *   bootScript?: string,
 *   i18nScript?: string
 * }} options
 * @returns {string}
 */
export function buildAntiFoucBootstrapScript({
  styleId = 'polyprism-theme',
  themeId = 'custom',
  antiFoucBg,
  mainCss,
  shadowCss,
  appearance,
  yieldOnNativeAppearanceChange = true,
  safeMode = false,
  inAppUiScript = '',
  backdropScript = '',
  beamScript = '',
  wallpaperScript = '',
  homeScript = '',
  bootScript = '',
  i18nScript = '',
}) {
  const payload = JSON.stringify({
    styleId,
    themeId,
    antiFoucBg,
    mainCss,
    shadowCss,
    appearance,
    yieldOnNativeAppearanceChange,
    safeMode,
  });
  const encodedUiScript = JSON.stringify(inAppUiScript || '');
  const encodedBackdropScript = JSON.stringify(backdropScript || '');
  const encodedBeamScript = JSON.stringify(beamScript || '');
  const encodedWallpaperScript = JSON.stringify(wallpaperScript || '');
  const encodedHomeScript = JSON.stringify(homeScript || '');
  const encodedBootScript = JSON.stringify(bootScript || '');
  const encodedI18nScript = JSON.stringify(i18nScript || '');

  return `(() => {
  const cfg = ${payload};
  const root = document.documentElement;
  if (!root) return { ok: false, reason: 'no_document_element' };

  // 1. Immediate anti-FOUC surface color before head/body exist
  try {
    root.style.backgroundColor = cfg.antiFoucBg;
    root.dataset.polyprismAppearance = cfg.appearance;
    delete root.dataset.polyprismYielded;
  } catch {}

  const upsertStyle = (doc, id, cssText, extraAttrs) => {
    if (!doc) return null;
    const targetParent = doc.head || doc.documentElement || doc;
    if (!targetParent) return null;
    let el = doc.getElementById ? doc.getElementById(id) : null;
    if (!el && doc.querySelector) {
      el = doc.querySelector('style[data-polyprism-id="' + id + '"]');
    }
    if (!el) {
      const ownerDoc = doc.ownerDocument || (doc.createElement ? doc : document);
      el = ownerDoc.createElement('style');
      if (id && !(typeof ShadowRoot !== 'undefined' && doc instanceof ShadowRoot)) {
        el.id = id;
      }
      el.setAttribute('data-polyprism-id', id);
      el.setAttribute('data-polyprism-ui', 'true');
      el.setAttribute('data-ag-plugin-ui', 'true');
      targetParent.appendChild(el);
    } else if (doc.head && el.parentNode !== doc.head) {
      doc.head.appendChild(el);
    }
    if (extraAttrs) {
      for (const [k, v] of Object.entries(extraAttrs)) {
        el.setAttribute(k, v);
      }
    }
    if (el.textContent !== cssText) {
      el.textContent = cssText;
    }
    return el;
  };

  const mainAttrs = {
    'data-polyprism-theme': cfg.themeId,
    'data-polyprism-safe-mode': String(Boolean(cfg.safeMode)),
  };
  const shadowAttrs = {
    'data-polyprism-theme': cfg.themeId,
    'data-polyprism-safe-mode': String(Boolean(cfg.safeMode)),
    'data-polyprism-shadow': 'true',
  };

  // 2. Main document style injection
  upsertStyle(document, cfg.styleId, cfg.mainCss, mainAttrs);

  if (!document.head && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', () => {
      if (!window.__POLYPRISM_STATE__?.yielded) {
        upsertStyle(document, cfg.styleId, cfg.mainCss, mainAttrs);
      }
    }, { once: true });
  }

  // 3. Deep Shadow DOM & same-origin iframe piercing
  const state = (window.__POLYPRISM_STATE__ = window.__POLYPRISM_STATE__ || {
    shadowCount: 0,
    iframeCount: 0,
    nativeAppearance: null,
    initialNativeAppearance: null,
    yielded: false,
  });
  state.latestCfg = cfg;
  state.yielded = false;

  const injectIntoShadow = (shadowRoot) => {
    if (!shadowRoot) return;
    upsertStyle(shadowRoot, cfg.styleId + '-shadow', cfg.shadowCss, shadowAttrs);
    walkTree(shadowRoot);
  };

  const walkTree = (container) => {
    if (!container || !container.querySelectorAll) return;
    const all = container.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const node = all[i];
      if (node.shadowRoot) {
        state.shadowCount++;
        injectIntoShadow(node.shadowRoot);
      }
      if (node.tagName === 'IFRAME') {
        try {
          const childDoc = node.contentDocument;
          if (childDoc && childDoc.documentElement) {
            state.iframeCount++;
            upsertStyle(childDoc, cfg.styleId, cfg.mainCss, mainAttrs);
            walkTree(childDoc);
          }
        } catch {
          // Cross-origin iframe
        }
      }
    }
  };

  if (!window.__POLYPRISM_SHADOW_HOOKED__ && typeof Element !== 'undefined' && Element.prototype.attachShadow) {
    const origAttachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) {
      const sr = origAttachShadow.call(this, init);
      if (init && init.mode === 'open') {
        queueMicrotask(() => {
          const st = window.__POLYPRISM_STATE__;
          const latest = st?.latestCfg;
          if (latest && !st?.yielded) {
            upsertStyle(sr, latest.styleId + '-shadow', latest.shadowCss, {
              'data-polyprism-theme': latest.themeId,
              'data-polyprism-safe-mode': String(Boolean(latest.safeMode)),
              'data-polyprism-shadow': 'true',
            });
          }
        });
      }
      return sr;
    };
    window.__POLYPRISM_SHADOW_HOOKED__ = true;
  }

  state.shadowCount = 0;
  state.iframeCount = 0;
  walkTree(document);

  // 4. Native appearance detection (ignores font-size/zoom style mutations)
  const detectNativeAppearance = () => {
    const cls = ((root.className || '') + ' ' + (document.body?.className || '')).toLowerCase();
    const attr = (
      root.getAttribute('data-theme') ||
      root.getAttribute('data-color-scheme') ||
      document.body?.getAttribute('data-theme') ||
      document.body?.getAttribute('data-color-scheme') ||
      ''
    ).toLowerCase();
    if (/\\b(?:theme-dark|vs-dark|hc-black|dark)\\b/.test(cls) || attr.includes('dark')) return 'dark';
    if (/\\b(?:theme-light|vs|hc-light|light)\\b/.test(cls) || attr.includes('light')) return 'light';
    return null;
  };

  const removeInjectedStyles = ({ markYielded = false } = {}) => {
    let removedCount = 0;
    const removeFromContainer = (container) => {
      if (!container || !container.querySelectorAll) return;
      for (const el of Array.from(container.querySelectorAll('style[data-polyprism-id], style[data-polyprism-shadow="true"]'))) {
        el.remove();
        removedCount++;
      }
      for (const node of Array.from(container.querySelectorAll('*'))) {
        if (node.shadowRoot) removeFromContainer(node.shadowRoot);
        if (node.tagName === 'IFRAME') {
          try {
            if (node.contentDocument) removeFromContainer(node.contentDocument);
          } catch {}
        }
      }
    };
    removeFromContainer(document);
    try {
      root.style.backgroundColor = '';
      delete root.dataset.polyprismAppearance;
      if (markYielded) {
        root.dataset.polyprismYielded = 'true';
      } else {
        delete root.dataset.polyprismYielded;
      }
    } catch {}
    return removedCount;
  };

  // Proactively remove any legacy context vial nodes from earlier builds
  const purgeLegacyVial = () => {
    try {
      if (window.__POLYPRISM_VIAL_OBSERVER__) {
        try { window.__POLYPRISM_VIAL_OBSERVER__.disconnect(); } catch {}
        window.__POLYPRISM_VIAL_OBSERVER__ = null;
      }
      if (typeof window.__POLYPRISM_VIAL_CLEANUP__ === 'function') {
        try { window.__POLYPRISM_VIAL_CLEANUP__(); } catch {}
      }
      for (const n of Array.from(document.querySelectorAll('[data-polyprism-vial], #polyprism-vial-styles'))) {
        n.remove();
      }
    } catch {}
  };
  purgeLegacyVial();

  window.__POLYPRISM_REMOVE__ = () => {
    let removedCount = removeInjectedStyles({ markYielded: false });
    purgeLegacyVial();
    if (typeof window.__POLYPRISM_I18N_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_I18N_CLEANUP__(); } catch {}
    }
    if (typeof window.__POLYPRISM_BOOT_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_BOOT_CLEANUP__(); } catch {}
    }
    if (typeof window.__POLYPRISM_HOME_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_HOME_CLEANUP__(); } catch {}
    }
    if (typeof window.__POLYPRISM_WALLPAPER_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_WALLPAPER_CLEANUP__(); } catch {}
    }
    if (typeof window.__POLYPRISM_BACKDROP_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_BACKDROP_CLEANUP__(); } catch {}
    }
    if (typeof window.__POLYPRISM_BEAM_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_BEAM_CLEANUP__(); } catch {}
    }
    if (typeof window.__POLYPRISM_UI_CLEANUP__ === 'function') {
      try {
        removedCount += Number(window.__POLYPRISM_UI_CLEANUP__() || 0);
      } catch {}
    }
    if (window.__POLYPRISM_APPEARANCE_OBSERVER__) {
      try { window.__POLYPRISM_APPEARANCE_OBSERVER__.disconnect(); } catch {}
      window.__POLYPRISM_APPEARANCE_OBSERVER__ = null;
    }
    state.yielded = false;
    return { ok: true, removedCount };
  };

  const yieldOverlay = () => {
    removeInjectedStyles({ markYielded: true });
    state.yielded = true;
  };

  const currentNative = detectNativeAppearance();
  state.nativeAppearance = currentNative;
  state.initialNativeAppearance = currentNative;

  if (!window.__POLYPRISM_APPEARANCE_OBSERVER__ && typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (
          m.type === 'attributes' &&
          (m.attributeName === 'class' || m.attributeName === 'data-theme' || m.attributeName === 'data-color-scheme')
        ) {
          const next = detectNativeAppearance();
          if (next && state.initialNativeAppearance && next !== state.initialNativeAppearance) {
            state.nativeAppearance = next;
            let handled = false;
            if (typeof window.__POLYPRISM_ON_NATIVE_APPEARANCE__ === 'function') {
              try {
                handled = Boolean(window.__POLYPRISM_ON_NATIVE_APPEARANCE__(next));
              } catch {}
            }
            if (handled) {
              state.initialNativeAppearance = next;
            } else if (state.latestCfg?.yieldOnNativeAppearanceChange && !state.yielded) {
              yieldOverlay();
            }
          } else if (next) {
            state.nativeAppearance = next;
          }
        }
      }
    });
    const observeOpts = { attributes: true, attributeFilter: ['class', 'data-theme', 'data-color-scheme'] };
    obs.observe(root, observeOpts);
    if (document.body) {
      obs.observe(document.body, observeOpts);
    } else if (document.addEventListener) {
      document.addEventListener('DOMContentLoaded', () => {
        if (document.body && window.__POLYPRISM_APPEARANCE_OBSERVER__ === obs) {
          obs.observe(document.body, observeOpts);
        }
      }, { once: true });
    }
    window.__POLYPRISM_APPEARANCE_OBSERVER__ = obs;
  }

  // 5. Optional runtime modules (wallpaper, backdrop canvas, composer beam, home studio, boot intro, i18n, and Settings Appearance card)
  const wallpaperCode = ${encodedWallpaperScript};
  const backdropCode = ${encodedBackdropScript};
  const beamCode = ${encodedBeamScript};
  const homeCode = ${encodedHomeScript};
  const bootCode = ${encodedBootScript};
  const i18nCode = ${encodedI18nScript};
  const uiScript = ${encodedUiScript};
  if (wallpaperCode || backdropCode || beamCode || homeCode || bootCode || i18nCode || uiScript) {
    const runExtras = () => {
      purgeLegacyVial();
      for (const code of [wallpaperCode, backdropCode, beamCode, homeCode, bootCode, i18nCode, uiScript]) {
        if (!code) continue;
        try {
          (0, eval)(code);
        } catch {}
      }
    };
    if (document.body) {
      runExtras();
    } else if (document.addEventListener) {
      document.addEventListener('DOMContentLoaded', runExtras, { once: true });
    }
  }

  return {
    ok: true,
    themeId: cfg.themeId,
    appearance: cfg.appearance,
    safeMode: Boolean(cfg.safeMode),
    nativeAppearance: state.nativeAppearance,
    shadowCount: state.shadowCount,
    iframeCount: state.iframeCount,
  };
})();`;
}

/**
 * Inject compiled theme into a live CDP page session with anti-FOUC persistence on reload.
 * @param {import('./cdp.mjs').CdpSession} session
 * @param {import('./types.mjs').CompileResult} compiled
 * @param {{ styleId?: string, yieldOnNativeAppearanceChange?: boolean, inAppUiScript?: string, backdropScript?: string, beamScript?: string, wallpaperScript?: string, homeScript?: string, bootScript?: string, i18nScript?: string }} [options]
 * @returns {Promise<{ ok: boolean, scriptIdentifier: string | null, evaluation: any }>}
 */
export async function injectThemeToSession(session, compiled, options = {}) {
  const source = buildAntiFoucBootstrapScript({
    styleId: options.styleId ?? 'polyprism-theme',
    themeId: compiled.themeId,
    antiFoucBg: compiled.antiFoucBg,
    mainCss: compiled.mainCss,
    shadowCss: compiled.shadowCss,
    appearance: compiled.appearance,
    yieldOnNativeAppearanceChange: options.yieldOnNativeAppearanceChange ?? true,
    safeMode: compiled.stats.safeMode,
    inAppUiScript: options.inAppUiScript ?? '',
    backdropScript: options.backdropScript ?? '',
    beamScript: options.beamScript ?? '',
    wallpaperScript: options.wallpaperScript ?? '',
    homeScript: options.homeScript ?? '',
    bootScript: options.bootScript ?? '',
    i18nScript: options.i18nScript ?? '',
  });

  await session.send('Page.enable');
  const added = await session.send('Page.addScriptToEvaluateOnNewDocument', { source });
  const evaluation = await session.evaluate(source, { timeoutMs: 8000 });

  return {
    ok: Boolean(evaluation?.ok),
    scriptIdentifier: added?.identifier ?? null,
    evaluation,
  };
}

/**
 * Verify injected Polyprism runtime state in a live CDP session (read-only).
 * @param {import('./cdp.mjs').CdpSession} session
 * @param {{ styleId?: string }} [options]
 * @returns {Promise<{
 *   present: boolean,
 *   themeId: string | null,
 *   safeMode: boolean,
 *   yielded: boolean,
 *   nativeAppearance: string | null,
 *   computedBaseVar: string,
 *   rootColorScheme: string,
 *   shadowCount: number,
 *   iframeCount: number,
 *   siblingStyleIds: string[]
 * }>}
 */
export async function verifySession(session, { styleId = 'polyprism-theme' } = {}) {
  const argId = JSON.stringify(styleId);
  return session.evaluate(`(() => {
    const id = ${argId};
    const el = document.getElementById(id);
    const root = document.documentElement;
    const computed = root ? getComputedStyle(root) : null;
    const st = window.__POLYPRISM_STATE__ || {};
    const siblingStyleIds = Array.from(document.querySelectorAll('style[id], link[id]'))
      .filter((n) => n.getAttribute('data-polyprism-ui') !== 'true')
      .map((n) => n.id)
      .filter((sid) => sid && sid !== id);

    return {
      present: Boolean(el),
      themeId: el?.getAttribute('data-polyprism-theme') ?? null,
      safeMode: el?.getAttribute('data-polyprism-safe-mode') === 'true',
      yielded: Boolean(st.yielded || root?.dataset?.polyprismYielded === 'true'),
      nativeAppearance: st.nativeAppearance ?? null,
      computedBaseVar: computed ? computed.getPropertyValue('--polyprism-palette-surface-base').trim() : '',
      rootColorScheme: computed ? computed.colorScheme : '',
      shadowCount: Number(st.shadowCount ?? 0),
      iframeCount: Number(st.iframeCount ?? 0),
      siblingStyleIds,
    };
  })()`);
}

/**
 * Remove Polyprism styles, observers, and optional persistent document script from a live CDP session.
 * @param {import('./cdp.mjs').CdpSession} session
 * @param {{ styleId?: string, scriptIdentifier?: string | null }} [options]
 * @returns {Promise<{ ok: boolean, removedCount: number, remainingCount: number }>}
 */
export async function removeFromSession(session, { styleId = 'polyprism-theme', scriptIdentifier = null } = {}) {
  if (scriptIdentifier) {
    try {
      await session.send('Page.removeScriptToEvaluateOnNewDocument', {
        identifier: scriptIdentifier,
      });
    } catch {
      // ignore if Page domain or identifier is unavailable
    }
  }

  const argId = JSON.stringify(styleId);
  return session.evaluate(`(() => {
    const id = ${argId};
    let removedCount = 0;
    if (typeof window.__POLYPRISM_REMOVE__ === 'function') {
      const res = window.__POLYPRISM_REMOVE__();
      removedCount = Number(res?.removedCount ?? 0);
    } else {
      const el = document.getElementById(id);
      if (el) { el.remove(); removedCount++; }
      for (const node of Array.from(document.querySelectorAll('style[data-polyprism-id], style[data-polyprism-shadow="true"]'))) {
        node.remove();
        removedCount++;
      }
      if (document.documentElement) {
        document.documentElement.style.backgroundColor = '';
        delete document.documentElement.dataset.polyprismAppearance;
        delete document.documentElement.dataset.polyprismYielded;
      }
    }
    const remainingCount = document.querySelectorAll('[data-polyprism-ui="true"], style[data-polyprism-id], #' + CSS.escape(id)).length;
    return {
      ok: remainingCount === 0,
      removedCount,
      remainingCount,
    };
  })()`);
}

/**
 * Inject an inert, zero-visual-impact `<style>` tag over CDP, verify its presence,
 * and immediately remove it leaving zero DOM residue.
 * @param {import('./cdp.mjs').CdpSession} session
 * @returns {Promise<{ ok: boolean, verified: boolean, cleanedUp: boolean, attachShadowInspectable: boolean }>}
 */
export async function runSmokeTest(session) {
  const result = await session.evaluate(`(() => {
    const id = 'polyprism-smoke-test';
    const existing = document.getElementById(id);
    if (existing) existing.remove();

    const style = document.createElement('style');
    style.id = id;
    style.setAttribute('data-polyprism-ui', 'true');
    style.setAttribute('data-ag-plugin-ui', 'true');
    style.textContent = '/* polyprism cdp smoke test */';
    (document.head || document.documentElement).appendChild(style);

    const found = document.getElementById(id);
    const verified = Boolean(found && found.textContent.includes('polyprism cdp smoke test'));
    const attachShadowInspectable = typeof Element !== 'undefined' && typeof Element.prototype.attachShadow === 'function';

    if (found) found.remove();
    const cleanedUp = !document.getElementById(id);

    return {
      ok: verified && cleanedUp,
      verified,
      cleanedUp,
      attachShadowInspectable,
    };
  })()`);

  return result;
}
