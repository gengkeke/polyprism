/**
 * Home & chat surface dynamic optical backdrop engine (Gemini / Aurora / Starfield / Waves / Off).
 * Keeps `[data-main-content-body="true"]` crystal-tinted without blur-washing the canvas,
 * uses pure DOM APIs (0 innerHTML), and sleeps cleanly at 0fps when `document.hidden`.
 * @module core/backdrop
 */

export const BACKDROP_MODES = Object.freeze(['off', 'gemini', 'aurora', 'starfield', 'waves']);

/**
 * Normalize a backdrop mode value (mapping legacy `'ambient'`/`'matrix'` cleanly, defaulting to `'gemini'`).
 * @param {string | undefined | null} mode
 * @returns {'off' | 'gemini' | 'aurora' | 'starfield' | 'waves'}
 */
export function normalizeBackdropMode(mode) {
  if (
    mode === 'off' ||
    mode === 'gemini' ||
    mode === 'aurora' ||
    mode === 'starfield' ||
    mode === 'waves'
  ) {
    return mode;
  }
  if (mode === 'ambient') return 'aurora';
  if (mode === 'matrix') return 'starfield';
  return 'gemini';
}

/**
 * Resolve backdrop mode from user config.
 * @param {{ backdropMode?: string }} [config]
 * @returns {'off' | 'gemini' | 'aurora' | 'starfield' | 'waves'}
 */
export function resolveConfigBackdropMode(config = {}) {
  return normalizeBackdropMode(config.backdropMode);
}

/**
 * Generate backdrop-mode CSS rules layered after `buildOpticalCss`.
 * Keeps `.agy-shell`, `.agy-sheet`, and `[data-main-content-body="true"]` crystal-transparent
 * over the fixed dynamic Canvas when any non-`'off'` mode is active.
 * @param {import('./types.mjs').ThemeSpec} _theme
 * @param {'off' | 'gemini' | 'aurora' | 'starfield' | 'waves' | string} [mode]
 * @returns {string}
 */
export function buildBackdropCss(_theme, mode = 'gemini') {
  const normalized = normalizeBackdropMode(mode);

  if (normalized === 'off') {
    return `/* Polyprism backdrop: off */
.agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.agy-inset-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-image: none !important;
}
.agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui])::before {
  display: none !important;
  opacity: 0 !important;
}
canvas[data-polyprism-backdrop="true"] {
  display: none !important;
}`;
  }

  return `/* Polyprism backdrop: ${normalized} */
canvas[data-polyprism-backdrop="true"] {
  display: block !important;
  position: fixed !important;
  inset: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  pointer-events: none !important;
  z-index: 1 !important;
}
.agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.agy-inset-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.agy-sheet:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  position: relative;
  z-index: 2;
  background-color: transparent !important;
}
[data-main-content-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-base) 24%, transparent) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: 1px solid var(--polyprism-palette-border-subtle) !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}`;
}

/**
 * Build a pure-DOM runtime controller for the animated Canvas optical backdrop.
 * Supports 4 live kinetic modes (`gemini`, `aurora`, `starfield`, `waves`), DPR capped at 1.5,
 * ~30fps frame throttling, 0fps sleep on `document.hidden`, and reduced-motion static rendering.
 *
 * @param {{
 *   appearance?: 'dark' | 'light',
 *   backdropMode?: 'off' | 'gemini' | 'aurora' | 'starfield' | 'waves' | string,
 *   accentColor?: string,
 *   baseColor?: string
 * }} [options]
 * @returns {string}
 */
export function buildBackdropRuntimeScript({
  appearance = 'dark',
  backdropMode = 'gemini',
  accentColor = '#9D7BFF',
  baseColor = '#070711',
} = {}) {
  const payload = JSON.stringify({
    appearance: appearance === 'light' ? 'light' : 'dark',
    backdropMode: normalizeBackdropMode(backdropMode),
    accentColor,
    baseColor,
  });

  return `(() => {
  const initCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const normalizeMode = (m) => {
    if (m === 'off' || m === 'gemini' || m === 'aurora' || m === 'starfield' || m === 'waves') return m;
    if (m === 'ambient') return 'aurora';
    if (m === 'matrix') return 'starfield';
    return 'gemini';
  };

  const parseHexRgb = (hex) => {
    const clean = String(hex || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ];
    }
    return null;
  };

  const resolveHarmonics = (accentHex) => {
    const rgb = parseHexRgb(accentHex) || [157, 123, 255];
    const [r, g, b] = rgb;
    // Green/botanical accents use jade/teal/sky harmonics; violet/blue accents use Gemini prism harmonics
    if (g > r + 25 && g >= b) {
      return [
        rgb,
        [45, 212, 191],
        [16, 185, 129],
        [56, 189, 248],
      ];
    }
    return [
      rgb,
      [96, 165, 250],
      [192, 132, 252],
      [244, 114, 182],
    ];
  };

  const prev = window.__POLYPRISM_BACKDROP__;
  if (prev && typeof prev.dispose === 'function') {
    try { prev.dispose(); } catch {}
  }

  // Gemini (双子座) Constellation Twin Nodes (normalized inside right/center-open skybox)
  const GEMINI_STARS = [
    { name: 'Castor',  x: 0.48, y: 0.22, r: 6.2, alpha: true,  sparkle: true },  // 0: 北河二
    { name: 'Pollux',  x: 0.66, y: 0.26, r: 6.8, alpha: true,  sparkle: true },  // 1: 北河三
    { name: 'Mebsuta', x: 0.44, y: 0.37, r: 3.4, alpha: false, sparkle: false }, // 2
    { name: 'Wasat',   x: 0.62, y: 0.43, r: 3.8, alpha: false, sparkle: true },  // 3
    { name: 'Mekbuda', x: 0.72, y: 0.48, r: 3.5, alpha: false, sparkle: false }, // 4
    { name: 'Tejat',   x: 0.41, y: 0.56, r: 3.2, alpha: false, sparkle: false }, // 5
    { name: 'Propus',  x: 0.49, y: 0.68, r: 3.5, alpha: false, sparkle: false }, // 6
    { name: 'Alhena',  x: 0.61, y: 0.66, r: 4.8, alpha: false, sparkle: true },  // 7: 井宿三
    { name: 'Alzirr',  x: 0.78, y: 0.63, r: 3.4, alpha: false, sparkle: false }, // 8
  ];

  const GEMINI_LINKS = [
    [0, 1], // Twins brow link Castor <-> Pollux
    [0, 2], [2, 5], [5, 6], // Left Twin (Castor line)
    [1, 3], [3, 7], // Right Twin core (Pollux -> Wasat -> Alhena)
    [1, 4], [4, 8], // Right Twin arm (Pollux -> Mekbuda -> Alzirr)
    [2, 3], // Cross-bridge
  ];

  const state = {
    appearance: initCfg.appearance,
    backdropMode: normalizeMode(initCfg.backdropMode),
    accentColor: initCfg.accentColor,
    baseColor: initCfg.baseColor,
    harmonics: resolveHarmonics(initCfg.accentColor),
    rafId: null,
    lastDrawMs: 0,
    width: 0,
    height: 0,
    dpr: 1,
    particles: [],
    canvas: null,
    ctx: null,
    paused: false,
  };

  const FRAME_INTERVAL_MS = 33; // ~30fps cap for silky motion with minimal GPU load

  const prefersReducedMotion = () => {
    try {
      return Boolean(
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch {
      return false;
    }
  };

  const buildParticles = (w, h) => {
    const count = Math.min(96, Math.max(44, Math.round((w * h) / 17000)));
    const items = [];
    for (let i = 0; i < count; i++) {
      const h1 = Math.sin((i + 1) * 12.9898) * 43758.5453;
      const h2 = Math.sin((i + 7) * 78.233) * 19341.1231;
      const f1 = h1 - Math.floor(h1);
      const f2 = h2 - Math.floor(h2);
      items.push({
        x: f1 * w,
        y: f2 * h,
        vx: (f1 - 0.5) * 14,
        vy: -5 - f2 * 10,
        phase: f1 * Math.PI * 2,
        size: f1 > 0.84 ? 2.0 : 1.0 + f2 * 0.8,
        bright: f1 > 0.76,
        sparkle: f1 > 0.90,
        colorIdx: i % 4,
      });
    }
    state.particles = items;
  };

  const cancelLoop = () => {
    if (state.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(state.rafId);
    }
    state.rafId = null;
  };

  const removeCanvas = () => {
    cancelLoop();
    for (const node of Array.from(document.querySelectorAll('canvas[data-polyprism-backdrop="true"]'))) {
      node.remove();
    }
    state.canvas = null;
    state.ctx = null;
  };

  const ensureCanvas = () => {
    if (state.canvas && state.canvas.parentNode) return state.canvas;
    const host = document.body || document.documentElement;
    if (!host) return null;

    const existing = document.querySelector('canvas[data-polyprism-backdrop="true"]');
    const canvas = existing || document.createElement('canvas');
    canvas.setAttribute('data-polyprism-backdrop', 'true');
    canvas.setAttribute('data-polyprism-ui', 'true');
    canvas.setAttribute('data-ag-plugin-ui', 'true');
    canvas.setAttribute('aria-hidden', 'true');
    if (!existing) {
      const wp = host.querySelector ? host.querySelector('[data-polyprism-wallpaper="true"]') : null;
      if (wp && wp.parentNode === host) {
        host.insertBefore(canvas, wp.nextSibling);
      } else if (host.firstChild) {
        host.insertBefore(canvas, host.firstChild);
      } else {
        host.appendChild(canvas);
      }
    }
    state.canvas = canvas;
    try {
      state.ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    } catch {
      state.ctx = null;
    }
    return canvas;
  };

  const resizeCanvas = () => {
    if (!state.canvas) return;
    const w = Math.max(320, Number(window.innerWidth || 1280));
    const h = Math.max(240, Number(window.innerHeight || 720));
    const dpr = Math.min(Number(window.devicePixelRatio || 1), 1.5);
    state.width = w;
    state.height = h;
    state.dpr = dpr;
    state.canvas.width = Math.round(w * dpr);
    state.canvas.height = Math.round(h * dpr);
    if (state.ctx && typeof state.ctx.setTransform === 'function') {
      state.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    buildParticles(w, h);
  };

  const rgba = (rgb, a) => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';

  const drawFourPointSparkle = (ctx, x, y, outerR, innerR, colRgb, alpha) => {
    if (typeof ctx.quadraticCurveTo !== 'function' || typeof ctx.moveTo !== 'function') {
      ctx.fillStyle = rgba(colRgb, alpha);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, outerR * 0.45), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x, y - outerR);
    ctx.quadraticCurveTo(x + innerR, y - innerR, x + outerR, y);
    ctx.quadraticCurveTo(x + innerR, y + innerR, x, y + outerR);
    ctx.quadraticCurveTo(x - innerR, y + innerR, x - outerR, y);
    ctx.quadraticCurveTo(x - innerR, y - innerR, x, y - outerR);
    ctx.closePath();
    ctx.fillStyle = rgba(colRgb, alpha);
    ctx.fill();
  };

  const drawGemini = (ctx, w, h, t) => {
    const isLight = state.appearance === 'light';
    const nebulaPeak = isLight ? 0.28 : 0.40;

    // 1. Cosmic Gemini Violet/Blue/Rose nebula clouds
    const blobs = [
      { cx: w * (0.56 + 0.08 * Math.sin(t * 0.24)), cy: h * (0.28 + 0.08 * Math.cos(t * 0.19)), r: Math.max(w, h) * 0.48, c: state.harmonics[0], a: nebulaPeak },
      { cx: w * (0.78 + 0.09 * Math.cos(t * 0.21)), cy: h * (0.48 + 0.09 * Math.sin(t * 0.26)), r: Math.max(w, h) * 0.42, c: state.harmonics[1], a: nebulaPeak * 0.85 },
      { cx: w * (0.34 + 0.08 * Math.sin(t * 0.18 + 1.2)), cy: h * (0.72 + 0.08 * Math.cos(t * 0.23)), r: Math.max(w, h) * 0.42, c: state.harmonics[2], a: nebulaPeak * 0.78 },
      { cx: w * (0.16 + 0.06 * Math.cos(t * 0.22)), cy: h * (0.22 + 0.08 * Math.sin(t * 0.25)), r: Math.max(w, h) * 0.34, c: state.harmonics[3], a: nebulaPeak * 0.60 },
    ];

    if (typeof ctx.createRadialGradient === 'function') {
      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.cx, b.cy, 0, b.cx, b.cy, b.r);
        g.addColorStop(0, rgba(b.c, b.a));
        g.addColorStop(0.55, rgba(b.c, b.a * 0.34));
        g.addColorStop(1, rgba(b.c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // 2. Ambient cosmic starfield + mini twinkling 4-point Gemini sparkles
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const px = (p.x + Math.sin(t * 0.25 + p.phase) * 10 + w * 2) % w;
      const py = (p.y + t * p.vy * 0.35 + h * 4) % h;
      const pulse = 0.45 + 0.55 * Math.sin(t * 1.6 + p.phase);
      const col = state.harmonics[p.colorIdx];

      if (p.sparkle) {
        const spR = (isLight ? 4.2 : 5.2) * (0.7 + 0.45 * pulse);
        drawFourPointSparkle(ctx, px, py, spR, spR * 0.22, col, (isLight ? 0.46 : 0.78) * pulse);
      } else {
        const a = p.bright ? (isLight ? 0.30 : 0.58) * pulse : (isLight ? 0.14 : 0.26);
        ctx.fillStyle = rgba(p.bright ? col : (isLight ? [91, 78, 138] : [233, 224, 255]), a);
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Gemini Constellation (双子座星图) positioned cleanly across center/right viewport
    const skyLeft = w > 900 ? w * 0.22 : w * 0.05;
    const skyWidth = w - skyLeft;
    const pts = GEMINI_STARS.map((star, idx) => {
      const driftX = Math.sin(t * 0.45 + idx * 0.9) * 3.5;
      const driftY = Math.cos(t * 0.38 + idx * 1.1) * 3.5;
      return {
        ...star,
        px: skyLeft + skyWidth * star.x + driftX,
        py: h * star.y + driftY,
        pulse: 0.65 + 0.35 * Math.sin(t * 1.4 + idx * 0.8),
      };
    });

    // Subtle orbital arcs circling the Twin Stars (Castor & Pollux)
    if (typeof ctx.stroke === 'function') {
      const midX = (pts[0].px + pts[1].px) * 0.5;
      const midY = (pts[0].py + pts[1].py) * 0.5;
      const span = Math.hypot(pts[1].px - pts[0].px, pts[1].py - pts[0].py);
      if (typeof ctx.save === 'function' && typeof ctx.setLineDash === 'function') {
        ctx.save();
        ctx.setLineDash([4, 8]);
        ctx.lineDashOffset = -t * 10;
        ctx.strokeStyle = rgba(state.harmonics[1], isLight ? 0.22 : 0.30);
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(midX, midY, Math.max(70, span * 0.82), 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([2, 10]);
        ctx.lineDashOffset = t * 7;
        ctx.strokeStyle = rgba(state.harmonics[2], isLight ? 0.18 : 0.24);
        ctx.beginPath();
        ctx.arc(midX, midY, Math.max(108, span * 1.26), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Luminous constellation filaments
      ctx.lineWidth = isLight ? 1.35 : 1.5;
      for (let i = 0; i < GEMINI_LINKS.length; i++) {
        const a = pts[GEMINI_LINKS[i][0]];
        const b = pts[GEMINI_LINKS[i][1]];
        if (typeof ctx.createLinearGradient === 'function') {
          const lg = ctx.createLinearGradient(a.px, a.py, b.px, b.py);
          lg.addColorStop(0, rgba(state.harmonics[0], isLight ? 0.34 : 0.52));
          lg.addColorStop(0.5, rgba(state.harmonics[1], isLight ? 0.28 : 0.44));
          lg.addColorStop(1, rgba(state.harmonics[2], isLight ? 0.34 : 0.52));
          ctx.strokeStyle = lg;
        } else {
          ctx.strokeStyle = rgba(state.harmonics[0], isLight ? 0.30 : 0.46);
        }
        ctx.beginPath();
        if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
          ctx.moveTo(a.px, a.py);
          ctx.lineTo(b.px, b.py);
          ctx.stroke();
        }
      }
    }

    // Glowing Twin Stars + Gemini 4-point sparkles
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const haloR = p.alpha ? p.r * 5.2 : p.r * 3.8;
      if (typeof ctx.createRadialGradient === 'function') {
        const hg = ctx.createRadialGradient(p.px, p.py, 0, p.px, p.py, haloR);
        const col = i === 1 ? state.harmonics[2] : state.harmonics[0];
        hg.addColorStop(0, rgba(col, (isLight ? 0.48 : 0.72) * p.pulse));
        hg.addColorStop(0.45, rgba(col, (isLight ? 0.18 : 0.28) * p.pulse));
        hg.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(p.px, p.py, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (p.sparkle) {
        const spR = (p.alpha ? 13.5 : 8.5) * (0.85 + 0.22 * p.pulse);
        const starRgb = isLight ? state.harmonics[0] : [245, 243, 255];
        drawFourPointSparkle(ctx, p.px, p.py, spR, spR * 0.20, starRgb, (isLight ? 0.78 : 0.94) * p.pulse);
      } else {
        ctx.fillStyle = rgba(isLight ? state.harmonics[0] : [233, 224, 255], (isLight ? 0.72 : 0.88) * p.pulse);
        ctx.beginPath();
        ctx.arc(p.px, p.py, p.r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Periodic gentle meteor gliding across upper right sky every 6s
    const cycle = (t % 6.0) / 6.0;
    if (cycle < 0.28 && typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function' && typeof ctx.stroke === 'function') {
      const prog = cycle / 0.28;
      const ease = 1 - (1 - prog) * (1 - prog);
      const sx = w * (0.94 - ease * 0.36);
      const sy = h * (0.06 + ease * 0.24);
      const tx = sx + 88;
      const ty = sy - 42;
      const fade = Math.sin(prog * Math.PI);
      if (typeof ctx.createLinearGradient === 'function') {
        const mg = ctx.createLinearGradient(sx, sy, tx, ty);
        mg.addColorStop(0, rgba(isLight ? state.harmonics[0] : [245, 243, 255], fade * (isLight ? 0.65 : 0.85)));
        mg.addColorStop(1, rgba(state.harmonics[1], 0));
        ctx.strokeStyle = mg;
      } else {
        ctx.strokeStyle = rgba(state.harmonics[0], fade * 0.5);
      }
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
  };

  const drawAurora = (ctx, w, h, t) => {
    const isLight = state.appearance === 'light';
    const baseOpacity = isLight ? 0.32 : 0.40;
    const blobs = [
      { cx: w * (0.24 + 0.14 * Math.sin(t * 0.28)), cy: h * (0.18 + 0.12 * Math.cos(t * 0.22)), r: Math.max(w, h) * 0.48, c: state.harmonics[0], a: baseOpacity },
      { cx: w * (0.76 + 0.14 * Math.cos(t * 0.24)), cy: h * (0.24 + 0.14 * Math.sin(t * 0.31)), r: Math.max(w, h) * 0.44, c: state.harmonics[1], a: baseOpacity * 0.85 },
      { cx: w * (0.52 + 0.18 * Math.sin(t * 0.19 + 1.4)), cy: h * (0.76 + 0.12 * Math.cos(t * 0.27)), r: Math.max(w, h) * 0.46, c: state.harmonics[2], a: baseOpacity * 0.80 },
      { cx: w * (0.82 + 0.10 * Math.sin(t * 0.33 + 2.5)), cy: h * (0.72 + 0.14 * Math.cos(t * 0.21)), r: Math.max(w, h) * 0.38, c: state.harmonics[3], a: baseOpacity * 0.68 },
    ];

    if (typeof ctx.createRadialGradient === 'function') {
      for (const b of blobs) {
        const g = ctx.createRadialGradient(b.cx, b.cy, 0, b.cx, b.cy, b.r);
        g.addColorStop(0, rgba(b.c, b.a));
        g.addColorStop(0.55, rgba(b.c, b.a * 0.34));
        g.addColorStop(1, rgba(b.c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const px = ((p.x + t * p.vx + w * 4) % w);
      const py = ((p.y + t * p.vy + h * 4) % h);
      const pulse = 0.45 + 0.55 * Math.sin(t * 1.4 + p.phase);
      const col = state.harmonics[p.colorIdx];
      const alpha = (isLight ? 0.26 : 0.44) * pulse * (p.bright ? 1.25 : 0.7);
      ctx.fillStyle = rgba(col, alpha);
      ctx.beginPath();
      ctx.arc(px, py, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const drawStarfield = (ctx, w, h, t) => {
    const isLight = state.appearance === 'light';
    if (typeof ctx.createRadialGradient === 'function') {
      const aura = ctx.createRadialGradient(w * 0.55, h * 0.22, 0, w * 0.55, h * 0.22, Math.max(w, h) * 0.58);
      aura.addColorStop(0, rgba(state.harmonics[0], isLight ? 0.20 : 0.28));
      aura.addColorStop(1, rgba(state.harmonics[0], 0));
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    }

    const brightNodes = [];
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const px = ((p.x + Math.sin(t * 0.35 + p.phase) * 18 + w * 2) % w);
      const py = ((p.y + t * p.vy * 0.65 + h * 4) % h);
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + p.phase);
      const col = p.bright ? state.harmonics[p.colorIdx] : (isLight ? [71, 85, 105] : [226, 232, 240]);
      const alpha = p.bright ? (isLight ? 0.38 : 0.64) * pulse : (isLight ? 0.16 : 0.26);
      ctx.fillStyle = rgba(col, alpha);
      ctx.beginPath();
      ctx.arc(px, py, p.bright ? p.size * 1.35 : p.size * 0.9, 0, Math.PI * 2);
      ctx.fill();
      if (p.bright) brightNodes.push([px, py, p.colorIdx]);
    }

    if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function' && typeof ctx.stroke === 'function') {
      ctx.lineWidth = 0.95;
      for (let i = 0; i < brightNodes.length; i++) {
        for (let j = i + 1; j < brightNodes.length; j++) {
          const dx = brightNodes[i][0] - brightNodes[j][0];
          const dy = brightNodes[i][1] - brightNodes[j][1];
          const dist2 = dx * dx + dy * dy;
          if (dist2 < 190 * 190) {
            const fade = (1 - Math.sqrt(dist2) / 190) * (isLight ? 0.22 : 0.30);
            ctx.strokeStyle = rgba(state.harmonics[brightNodes[i][2]], fade);
            ctx.beginPath();
            ctx.moveTo(brightNodes[i][0], brightNodes[i][1]);
            ctx.lineTo(brightNodes[j][0], brightNodes[j][1]);
            ctx.stroke();
          }
        }
      }
    }
  };

  const drawWaves = (ctx, w, h, t) => {
    const isLight = state.appearance === 'light';
    if (typeof ctx.moveTo === 'function' && typeof ctx.lineTo === 'function') {
      const ribbons = [
        { yBase: h * 0.22, amp: 48, freq: 0.0042, speed: 0.72, col: state.harmonics[0], alpha: isLight ? 0.18 : 0.26 },
        { yBase: h * 0.50, amp: 58, freq: 0.0033, speed: -0.54, col: state.harmonics[1], alpha: isLight ? 0.16 : 0.22 },
        { yBase: h * 0.78, amp: 44, freq: 0.0051, speed: 0.61, col: state.harmonics[2], alpha: isLight ? 0.15 : 0.20 },
      ];
      for (const rib of ribbons) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 28) {
          const y =
            rib.yBase +
            Math.sin(x * rib.freq + t * rib.speed) * rib.amp +
            Math.cos(x * rib.freq * 0.6 - t * rib.speed * 0.8) * (rib.amp * 0.42);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();

        if (typeof ctx.createLinearGradient === 'function') {
          const grad = ctx.createLinearGradient(0, rib.yBase - rib.amp, 0, h);
          grad.addColorStop(0, rgba(rib.col, rib.alpha));
          grad.addColorStop(0.55, rgba(rib.col, rib.alpha * 0.38));
          grad.addColorStop(1, rgba(rib.col, 0));
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = rgba(rib.col, rib.alpha);
        }
        ctx.fill();

        if (typeof ctx.stroke === 'function') {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 24) {
            const y =
              rib.yBase +
              Math.sin(x * rib.freq + t * rib.speed) * rib.amp +
              Math.cos(x * rib.freq * 0.6 - t * rib.speed * 0.8) * (rib.amp * 0.42);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgba(rib.col, isLight ? 0.34 : 0.48);
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
    }
  };

  const drawFrame = (nowMs) => {
    const ctx = state.ctx;
    if (!ctx) return;
    const w = state.width || 1280;
    const h = state.height || 720;
    ctx.clearRect(0, 0, w, h);

    const t = nowMs * 0.001;
    if (state.backdropMode === 'gemini') {
      drawGemini(ctx, w, h, t);
    } else if (state.backdropMode === 'starfield') {
      drawStarfield(ctx, w, h, t);
    } else if (state.backdropMode === 'waves') {
      drawWaves(ctx, w, h, t);
    } else if (state.backdropMode === 'aurora') {
      drawAurora(ctx, w, h, t);
    }
  };

  const step = (nowMs) => {
    state.rafId = null;
    if (state.backdropMode === 'off' || document.hidden) {
      state.paused = true;
      return;
    }
    state.paused = false;

    if (nowMs - state.lastDrawMs >= FRAME_INTERVAL_MS) {
      state.lastDrawMs = nowMs;
      drawFrame(nowMs);
    }

    if (!prefersReducedMotion() && typeof requestAnimationFrame === 'function') {
      state.rafId = requestAnimationFrame(step);
    }
  };

  const syncBackdrop = () => {
    if (state.backdropMode === 'off') {
      removeCanvas();
      return;
    }
    const canvas = ensureCanvas();
    if (!canvas) return;
    resizeCanvas();
    cancelLoop();
    state.lastDrawMs = 0;
    drawFrame(typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

    if (!document.hidden && !prefersReducedMotion() && typeof requestAnimationFrame === 'function') {
      state.paused = false;
      state.rafId = requestAnimationFrame(step);
    } else {
      state.paused = Boolean(document.hidden);
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      cancelLoop();
      state.paused = true;
    } else if (state.backdropMode !== 'off') {
      state.paused = false;
      if (!prefersReducedMotion() && typeof requestAnimationFrame === 'function') {
        cancelLoop();
        state.rafId = requestAnimationFrame(step);
      } else {
        drawFrame(typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
      }
    }
  };

  const onResize = () => {
    if (state.backdropMode !== 'off' && state.canvas) {
      resizeCanvas();
      drawFrame(typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    }
  };

  if (typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('resize', onResize);
  }

  const controller = {
    get state() {
      return {
        appearance: state.appearance,
        backdropMode: state.backdropMode,
        paused: state.paused,
        hasCanvas: Boolean(state.canvas),
      };
    },
    update(next = {}) {
      if (next.appearance === 'light' || next.appearance === 'dark') {
        state.appearance = next.appearance;
      }
      if (next.backdropMode !== undefined) {
        state.backdropMode = normalizeMode(next.backdropMode);
      }
      if (typeof next.accentColor === 'string' && next.accentColor) {
        state.accentColor = next.accentColor;
        state.harmonics = resolveHarmonics(next.accentColor);
      }
      if (typeof next.baseColor === 'string' && next.baseColor) {
        state.baseColor = next.baseColor;
      }
      syncBackdrop();
    },
    dispose() {
      removeCanvas();
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('resize', onResize);
      }
    },
  };

  window.__POLYPRISM_BACKDROP__ = controller;
  window.__POLYPRISM_BACKDROP_CLEANUP__ = () => {
    controller.dispose();
    delete window.__POLYPRISM_BACKDROP__;
    return true;
  };

  syncBackdrop();
})();`;
}
