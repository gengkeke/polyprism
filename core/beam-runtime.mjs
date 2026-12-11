/**
 * Sleek flush 1px optical hairline glint overlay for `.surface-composer` frames.
 * Independently implemented (MIT) using pure DOM + SVG `pathLength="100"` geometry (0 innerHTML),
 * refractive specular gradients, and reduced-motion respect.
 * @module core/beam-runtime
 */

export const BEAM_MODES = Object.freeze(['always', 'active', 'off']);

/**
 * Normalize composer beam mode, defaulting to `'always'`.
 * @param {string | undefined | null} mode
 * @returns {'always' | 'active' | 'off'}
 */
export function normalizeBeamMode(mode) {
  if (mode === 'always' || mode === 'active' || mode === 'off') return mode;
  return 'always';
}

/**
 * Resolve beam mode from user config.
 * @param {{ beamMode?: string }} [config]
 * @returns {'always' | 'active' | 'off'}
 */
export function resolveConfigBeamMode(config = {}) {
  return normalizeBeamMode(config.beamMode);
}

/**
 * Build an idempotent browser script that mounts a flush 1px optical hairline beam
 * dead-center on every `.surface-composer` bezel.
 *
 * @param {{
 *   beamMode?: 'always' | 'active' | 'off',
 *   appearance?: 'dark' | 'light',
 *   themeId?: string,
 *   accentColor?: string
 * }} [options]
 * @returns {string}
 */
export function buildBeamRuntimeScript({
  beamMode = 'always',
  appearance = 'dark',
  themeId = 'nebula',
  accentColor = '#9D7BFF',
} = {}) {
  const payload = JSON.stringify({
    beamMode: normalizeBeamMode(beamMode),
    appearance: appearance === 'light' ? 'light' : 'dark',
    themeId: String(themeId || 'nebula'),
    accentColor: String(accentColor || '#9D7BFF'),
  });

  return `(() => {
  const initCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const BEAM_STYLE_ID = 'polyprism-beam-styles';
  const BEAM_ATTR = 'data-polyprism-beam';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const normalizeMode = (m) => (m === 'always' || m === 'active' || m === 'off' ? m : 'always');

  const markUi = (el) => {
    el.setAttribute('data-polyprism-ui', 'true');
    el.setAttribute('data-ag-plugin-ui', 'true');
    return el;
  };

  const resolveGradientStops = (themeId, accentColor) => {
    const id = String(themeId || '').toLowerCase();
    if (id.includes('aurora')) {
      return [
        { color: '#2DD4BF', opacity: '0' },
        { color: '#34D399', opacity: '0.65' },
        { color: '#D1FAE5', opacity: '1' },
        { color: '#2DD4BF', opacity: '0.65' },
        { color: '#38BDF8', opacity: '0' },
      ];
    }
    if (id.includes('glade')) {
      return [
        { color: '#52A675', opacity: '0' },
        { color: '#2F6B48', opacity: '0.65' },
        { color: '#84CC16', opacity: '0.95' },
        { color: '#2F6B48', opacity: '0.65' },
        { color: '#52A675', opacity: '0' },
      ];
    }
    if (id.includes('mist')) {
      return [
        { color: '#818CF8', opacity: '0' },
        { color: '#6D28D9', opacity: '0.68' },
        { color: '#8B5CF6', opacity: '1' },
        { color: '#6D28D9', opacity: '0.68' },
        { color: '#60A5FA', opacity: '0' },
      ];
    }
    if (id.includes('nebula')) {
      return [
        { color: '#60A5FA', opacity: '0' },
        { color: '#9D7BFF', opacity: '0.70' },
        { color: '#EDE9FE', opacity: '1' },
        { color: '#9D7BFF', opacity: '0.70' },
        { color: '#60A5FA', opacity: '0' },
      ];
    }
    return [
      { color: '#60A5FA', opacity: '0' },
      { color: accentColor || '#9D7BFF', opacity: '0.68' },
      { color: '#EDE9FE', opacity: '1' },
      { color: accentColor || '#9D7BFF', opacity: '0.68' },
      { color: '#C084FC', opacity: '0' },
    ];
  };

  if (window.__POLYPRISM_BEAM_OBSERVER__) {
    try { window.__POLYPRISM_BEAM_OBSERVER__.disconnect(); } catch {}
    window.__POLYPRISM_BEAM_OBSERVER__ = null;
  }

  const prevController = window.__POLYPRISM_BEAM__;
  if (prevController && typeof prevController.dispose === 'function') {
    try { prevController.dispose(); } catch {}
  }

  const state = {
    beamMode: normalizeMode(initCfg.beamMode),
    appearance: initCfg.appearance,
    themeId: initCfg.themeId,
    accentColor: initCfg.accentColor,
    resizeObservers: new Map(),
    rescanTimer: null,
  };

  const BEAM_CSS = \`
    @keyframes pp-beam-dash {
      from { stroke-dashoffset: 0; }
      to { stroke-dashoffset: -100; }
    }
    .surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      position: relative !important;
      overflow: visible !important;
    }
    .pp-beam-svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      overflow: visible;
      z-index: 4;
      opacity: 0;
      transition: opacity 260ms ease;
    }
    .pp-beam-svg[data-mode="always"] {
      opacity: 0.92;
    }
    .surface-composer:focus-within .pp-beam-svg[data-mode="always"],
    .surface-composer:focus-within .pp-beam-svg[data-mode="active"],
    .surface-composer:has([data-testid="input-cancel-button"]) .pp-beam-svg[data-mode="always"],
    .surface-composer:has([data-testid="input-cancel-button"]) .pp-beam-svg[data-mode="active"] {
      opacity: 1;
    }
    .pp-beam-glow {
      fill: none;
      stroke-width: 2.2;
      stroke-linecap: round;
      stroke-dasharray: 16 84;
      opacity: 0.22;
      filter: blur(1.6px);
    }
    .pp-beam-core {
      fill: none;
      stroke-width: 1.15;
      stroke-linecap: round;
      stroke-dasharray: 16 84;
      opacity: 0.78;
    }
    @media (prefers-reduced-motion: no-preference) {
      .pp-beam-glow,
      .pp-beam-core {
        animation: pp-beam-dash 6.8s linear infinite;
      }
      .surface-composer:focus-within .pp-beam-glow,
      .surface-composer:focus-within .pp-beam-core,
      .surface-composer:has([data-testid="input-cancel-button"]) .pp-beam-glow,
      .surface-composer:has([data-testid="input-cancel-button"]) .pp-beam-core {
        animation-duration: 3.2s;
      }
    }
    .surface-composer:focus-within .pp-beam-glow,
    .surface-composer:has([data-testid="input-cancel-button"]) .pp-beam-glow {
      opacity: 0.36;
    }
    .surface-composer:focus-within .pp-beam-core,
    .surface-composer:has([data-testid="input-cancel-button"]) .pp-beam-core {
      opacity: 0.95;
    }
  \`;

  const removeAllBeams = () => {
    for (const ro of state.resizeObservers.values()) {
      try { ro.disconnect(); } catch {}
    }
    state.resizeObservers.clear();
    for (const node of Array.from(document.querySelectorAll('[' + BEAM_ATTR + '="true"]'))) {
      node.remove();
    }
    const styleEl = document.getElementById ? document.getElementById(BEAM_STYLE_ID) : null;
    if (styleEl) styleEl.remove();
  };

  const ensureStyles = () => {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let el = document.getElementById ? document.getElementById(BEAM_STYLE_ID) : null;
    if (!el) {
      el = markUi(document.createElement('style'));
      el.id = BEAM_STYLE_ID;
      parent.appendChild(el);
    }
    if (el.textContent !== BEAM_CSS) el.textContent = BEAM_CSS;
  };

  const buildRoundedRectPath = (w, h, r) => {
    const left = 0.5;
    const top = 0.5;
    const right = w - 0.5;
    const bottom = h - 0.5;
    const rr = Math.max(4, Math.min(r - 0.5, (w - 1) / 2, (h - 1) / 2));
    return (
      'M ' + (left + rr) + ' ' + top +
      ' H ' + (right - rr) +
      ' A ' + rr + ' ' + rr + ' 0 0 1 ' + right + ' ' + (top + rr) +
      ' V ' + (bottom - rr) +
      ' A ' + rr + ' ' + rr + ' 0 0 1 ' + (right - rr) + ' ' + bottom +
      ' H ' + (left + rr) +
      ' A ' + rr + ' ' + rr + ' 0 0 1 ' + left + ' ' + (bottom - rr) +
      ' V ' + (top + rr) +
      ' A ' + rr + ' ' + rr + ' 0 0 1 ' + (left + rr) + ' ' + top +
      ' Z'
    );
  };

  const updateSvgGeometry = (composer, svg, idx) => {
    const rect = typeof composer.getBoundingClientRect === 'function'
      ? composer.getBoundingClientRect()
      : { width: 760, height: 82 };
    const w = Math.max(120, Math.round(rect.width || 760));
    const h = Math.max(40, Math.round(rect.height || 82));
    let radius = 21;
    try {
      if (typeof getComputedStyle === 'function') {
        const parsed = parseFloat(getComputedStyle(composer).borderRadius || '21');
        if (Number.isFinite(parsed) && parsed > 0) radius = parsed;
      }
    } catch {}

    const d = buildRoundedRectPath(w, h, radius);
    const gradId = 'pp-beam-grad-' + idx;

    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('data-mode', state.beamMode);
    svg.setAttribute('data-theme', state.themeId);

    const stops = resolveGradientStops(state.themeId, state.accentColor);
    const grad = svg.querySelector('#' + gradId);
    if (grad) {
      while (grad.firstChild) grad.removeChild(grad.firstChild);
      for (let s = 0; s < stops.length; s++) {
        const stop = document.createElementNS(SVG_NS, 'stop');
        const offset = Math.round((s / Math.max(1, stops.length - 1)) * 100);
        stop.setAttribute('offset', offset + '%');
        stop.setAttribute('stop-color', stops[s].color);
        stop.setAttribute('stop-opacity', stops[s].opacity);
        grad.appendChild(stop);
      }
    }

    for (const p of Array.from(svg.querySelectorAll('path'))) {
      p.setAttribute('d', d);
    }
  };

  const createBeamSvg = (idx) => {
    if (typeof document.createElementNS !== 'function') return null;
    const gradId = 'pp-beam-grad-' + idx;
    const svg = markUi(document.createElementNS(SVG_NS, 'svg'));
    svg.setAttribute(BEAM_ATTR, 'true');
    svg.setAttribute('class', 'pp-beam-svg');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const defs = document.createElementNS(SVG_NS, 'defs');
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', gradId);
    grad.setAttribute('x1', '0%');
    grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%');
    grad.setAttribute('y2', '100%');
    defs.appendChild(grad);
    svg.appendChild(defs);

    for (const cls of ['pp-beam-glow', 'pp-beam-core']) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('class', cls);
      p.setAttribute('pathLength', '100');
      p.setAttribute('stroke', 'url(#' + gradId + ')');
      svg.appendChild(p);
    }

    return svg;
  };

  let seq = 0;
  const syncBeams = () => {
    if (state.beamMode === 'off') {
      removeAllBeams();
      return;
    }

    ensureStyles();
    const composers = Array.from(
      document.querySelectorAll('.surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui])')
    );

    for (const composer of composers) {
      let svg = composer.querySelector('[' + BEAM_ATTR + '="true"]');
      if (!svg) {
        const idx = ++seq;
        svg = createBeamSvg(idx);
        if (!svg) continue;
        svg.setAttribute('data-pp-seq', String(idx));
        composer.appendChild(svg);
      }
      const idx = svg.getAttribute('data-pp-seq') || '1';
      updateSvgGeometry(composer, svg, idx);

      if (typeof ResizeObserver !== 'undefined' && !state.resizeObservers.has(composer)) {
        const ro = new ResizeObserver(() => {
          updateSvgGeometry(composer, svg, idx);
        });
        ro.observe(composer);
        state.resizeObservers.set(composer, ro);
      }
    }
  };

  const scheduleSync = () => {
    if (state.beamMode === 'off' || state.rescanTimer) return;
    state.rescanTimer = setTimeout(() => {
      state.rescanTimer = null;
      syncBeams();
    }, 60);
  };

  if (typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.target && m.target.closest && m.target.closest('[data-polyprism-ui="true"]')) continue;
        scheduleSync();
        break;
      }
    });
    const target = document.body || document.documentElement;
    if (target) obs.observe(target, { childList: true, subtree: true });
    window.__POLYPRISM_BEAM_OBSERVER__ = obs;
  }

  const controller = {
    get state() {
      return {
        beamMode: state.beamMode,
        themeId: state.themeId,
        appearance: state.appearance,
      };
    },
    update(next = {}) {
      if (next.beamMode !== undefined) state.beamMode = normalizeMode(next.beamMode);
      if (next.appearance === 'light' || next.appearance === 'dark') state.appearance = next.appearance;
      if (typeof next.themeId === 'string' && next.themeId) state.themeId = next.themeId;
      if (typeof next.accentColor === 'string' && next.accentColor) state.accentColor = next.accentColor;
      syncBeams();
    },
    dispose() {
      if (state.rescanTimer) {
        clearTimeout(state.rescanTimer);
        state.rescanTimer = null;
      }
      if (window.__POLYPRISM_BEAM_OBSERVER__) {
        try { window.__POLYPRISM_BEAM_OBSERVER__.disconnect(); } catch {}
        window.__POLYPRISM_BEAM_OBSERVER__ = null;
      }
      removeAllBeams();
    },
  };

  window.__POLYPRISM_BEAM__ = controller;
  window.__POLYPRISM_BEAM_CLEANUP__ = () => {
    controller.dispose();
    delete window.__POLYPRISM_BEAM__;
    return true;
  };

  syncBeams();
})();`;
}
