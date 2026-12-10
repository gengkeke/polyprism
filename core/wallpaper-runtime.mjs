/**
 * Static image & dynamic video wallpaper engine for Antigravity.
 * Supports bundled MIT GitHub wallpapers (`image` / `video`) plus local `custom` files,
 * pauses video automatically when `document.hidden`, and uses pure DOM APIs (0 innerHTML).
 * @module core/wallpaper-runtime
 */

import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeMediaPack } from './media-packs.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_CUSTOM_MEDIA_BYTES = 12 * 1024 * 1024; // 12 MB ceiling for safe CDP/data transfer

export const WALLPAPER_MODES = Object.freeze(['off', 'image', 'video', 'custom']);

const EXT_TO_MIME = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
});

/**
 * Normalize wallpaper mode, defaulting to `'off'`.
 * @param {string | undefined | null} mode
 * @returns {'off' | 'image' | 'video' | 'custom'}
 */
export function normalizeWallpaperMode(mode) {
  if (mode === 'off' || mode === 'image' || mode === 'video' || mode === 'custom') {
    return mode;
  }
  return 'off';
}

/**
 * Clamp wallpaper opacity between `0.10` and `1.0`.
 * @param {unknown} val
 * @returns {number}
 */
export function clampWallpaperOpacity(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0.72;
  return Number(Math.min(1, Math.max(0.10, num)).toFixed(2));
}

/**
 * Clamp wallpaper blur radius in pixels (`0..24`).
 * @param {unknown} val
 * @returns {number}
 */
export function clampWallpaperBlur(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(Math.min(24, Math.max(0, num)));
}

/**
 * Clamp independent conversation scrim opacity (`0..0.85`).
 * @param {unknown} val
 * @returns {number}
 */
export function clampWallpaperScrim(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Number(Math.min(0.85, Math.max(0, num)).toFixed(2));
}

/**
 * Resolve wallpaper settings from user config.
 * @param {Record<string, any>} [config]
 */
export function resolveConfigWallpaper(config = {}) {
  return {
    mode: normalizeWallpaperMode(config.wallpaperMode),
    pack: normalizeMediaPack(config.wallpaperPack),
    customPath: typeof config.wallpaperCustomPath === 'string' && config.wallpaperCustomPath.trim()
      ? config.wallpaperCustomPath.trim()
      : null,
    opacity: clampWallpaperOpacity(config.wallpaperOpacity ?? 0.72),
    blur: clampWallpaperBlur(config.wallpaperBlur ?? 0),
    scrim: clampWallpaperScrim(config.wallpaperScrim ?? 0),
  };
}

/**
 * Detect MIME type & media kind from a file path.
 * @param {string} filePath
 * @returns {{ kind: 'image' | 'video', mime: string } | null}
 */
export function detectMediaMime(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  const ext = extname(filePath.trim()).toLowerCase();
  const mime = EXT_TO_MIME[ext];
  if (!mime) return null;
  return {
    kind: mime.startsWith('video/') ? 'video' : 'image',
    mime,
  };
}

async function readEncodedMedia(filePath, name) {
  const info = detectMediaMime(filePath);
  if (!info) return null;
  try {
    const st = await stat(filePath);
    if (!st.isFile() || st.size <= 0 || st.size > MAX_CUSTOM_MEDIA_BYTES) {
      return null;
    }
    const buf = await readFile(filePath);
    return {
      kind: info.kind,
      mime: info.mime,
      base64: buf.toString('base64'),
      name,
    };
  } catch {
    return null;
  }
}

/**
 * Load bundled MIT wallpaper payloads (and optional user custom media file) for CDP runtime injection.
 * @param {{
 *   mode?: string,
 *   customPath?: string | null,
 *   rootDir?: string
 * }} [options]
 */
export async function loadWallpaperMediaPayload({
  customPath = null,
  rootDir = DEFAULT_ROOT_DIR,
} = {}) {
  const resolvedRoot = resolve(rootDir);
  const [builtInImage, builtInVideo, customMedia] = await Promise.all([
    readEncodedMedia(join(resolvedRoot, 'assets', 'wallpapers', 'starry-purple.jpg'), 'starry-purple.jpg'),
    readEncodedMedia(join(resolvedRoot, 'assets', 'wallpapers', 'forest-rain.mp4'), 'forest-rain.mp4'),
    customPath ? readEncodedMedia(resolve(customPath), customPath) : Promise.resolve(null),
  ]);
  return {
    builtInImage,
    builtInVideo,
    customMedia,
  };
}

/**
 * Build an idempotent browser runtime script managing static image & dynamic video wallpapers.
 *
 * @param {{
 *   mode?: 'off' | 'image' | 'video' | 'custom',
 *   pack?: 'builtin' | 'gemini' | 'deepseek' | 'claude' | 'codex',
 *   opacity?: number,
 *   blur?: number,
 *   appearance?: 'dark' | 'light',
 *   packMedia?: Record<string, { previewUrl?: string | null, loopUrl?: string | null }>,
 *   customMediaUrl?: string | null,
 *   builtInImage?: { kind: 'image', mime: string, base64: string, name: string } | null,
 *   builtInVideo?: { kind: 'video', mime: string, base64: string, name: string } | null,
 *   customMedia?: { kind: 'image' | 'video', mime: string, base64: string, name: string } | null
 * }} [options]
 * @returns {string}
 */
export function buildWallpaperRuntimeScript({
  mode = 'off',
  pack = 'builtin',
  opacity = 0.72,
  blur = 0,
  scrim = 0,
  appearance = 'dark',
  packMedia = {},
  customMediaUrl = null,
  builtInImage = null,
  builtInVideo = null,
  customMedia = null,
} = {}) {
  const payload = JSON.stringify({
    mode: normalizeWallpaperMode(mode),
    pack: normalizeMediaPack(pack),
    opacity: clampWallpaperOpacity(opacity),
    blur: clampWallpaperBlur(blur),
    scrim: clampWallpaperScrim(scrim),
    appearance: appearance === 'light' ? 'light' : 'dark',
    packMedia: packMedia && typeof packMedia === 'object' ? packMedia : {},
    customMediaUrl: typeof customMediaUrl === 'string' && customMediaUrl ? customMediaUrl : null,
    builtInImage,
    builtInVideo,
    customMedia,
  });

  return `(() => {
  const initCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const WP_STYLE_ID = 'polyprism-wallpaper-styles';
  const WP_ATTR = 'data-polyprism-wallpaper';
  const SCRIM_ATTR = 'data-polyprism-wallpaper-scrim';

  const normalizeMode = (m) => (m === 'off' || m === 'image' || m === 'video' || m === 'custom' ? m : 'off');
  const normalizePack = (p) => (
    p === 'gemini' || p === 'deepseek' || p === 'claude' || p === 'codex' || p === 'builtin' ? p : 'builtin'
  );
  const clampOpacity = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0.10, n)) : 0.72;
  };
  const clampBlur = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(Math.min(24, Math.max(0, n))) : 0;
  };
  const clampScrim = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Number(Math.min(0.85, Math.max(0, n)).toFixed(2)) : 0;
  };

  const markUi = (el) => {
    el.setAttribute('data-polyprism-ui', 'true');
    el.setAttribute('data-ag-plugin-ui', 'true');
    return el;
  };

  const prev = window.__POLYPRISM_WALLPAPER__;
  if (prev && typeof prev.dispose === 'function') {
    try { prev.dispose(); } catch {}
  }

  const state = {
    mode: normalizeMode(initCfg.mode),
    pack: normalizePack(initCfg.pack),
    opacity: clampOpacity(initCfg.opacity),
    blur: clampBlur(initCfg.blur),
    scrim: clampScrim(initCfg.scrim),
    appearance: initCfg.appearance === 'light' ? 'light' : 'dark',
    packMedia: initCfg.packMedia || {},
    customMediaUrl: initCfg.customMediaUrl || null,
    builtInImage: initCfg.builtInImage,
    builtInVideo: initCfg.builtInVideo,
    customMedia: initCfg.customMedia,
    customFileBlobUrl: null,
    customFileKind: null,
    cachedBlobs: {},
    container: null,
    mediaEl: null,
    scrimEl: null,
    videoPlaying: false,
  };

  const buildWpCss = () => {
    const op = clampOpacity(state.opacity);
    const userScrimPct = Math.round(clampScrim(state.scrim) * 100);
    const autoVeilPct = op >= 0.80 ? 0 : Math.round(((0.80 - op) / 0.70) * 14);
    const contentVeilPct = userScrimPct > 0 ? userScrimPct : autoVeilPct;
    const sidebarVeilPct = op >= 0.90 ? 0 : Math.round(((0.90 - op) / 0.80) * 36);
    const sidebarBlurPx = op >= 0.90 ? 0 : Math.round(((0.90 - op) / 0.80) * 14);
    const sidebarBorderPct = op >= 0.90 ? 22 : 45;
    const backdropOpacity = Number(Math.max(0.10, 0.55 - op * 0.45).toFixed(2));
    const sidebarBlurCss = sidebarBlurPx > 0 ? 'blur(' + sidebarBlurPx + 'px) saturate(135%)' : 'none';
    const composerOuterPct = Math.round(52 - op * 22);
    const composerInnerPct = Math.round(64 - op * 20);
    const proseShadow = contentVeilPct < 20 && op >= 0.65
      ? (state.appearance === 'light' ? '0 1px 2px rgba(255, 255, 255, 0.72)' : '0 1px 2px rgba(0, 0, 0, 0.55)')
      : 'none';

    return \`
    [data-polyprism-wallpaper="true"] {
      position: fixed !important;
      inset: 0 !important;
      width: 100vw !important;
      height: 100vh !important;
      pointer-events: none !important;
      z-index: 0 !important;
      overflow: hidden !important;
    }
    [data-polyprism-wallpaper="true"] .pp-wp-media {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transform: none;
      transition: opacity 260ms ease, filter 260ms ease;
    }
    [data-polyprism-wallpaper-scrim="true"] {
      position: absolute;
      inset: 0;
      pointer-events: none;
      transition: background 240ms ease;
    }
    .agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    .agy-inset-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    .agy-sheet:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      position: relative;
      z-index: 2;
      background-color: transparent !important;
    }
    html[data-polyprism-wallpaper="active"] .agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] .agy-inset-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-image: none !important;
    }
    html[data-polyprism-wallpaper="active"] .agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui])::before {
      opacity: 0 !important;
    }
    html[data-polyprism-wallpaper="active"] canvas[data-polyprism-backdrop="true"] {
      opacity: \${backdropOpacity} !important;
    }
    html[data-polyprism-wallpaper="active"] [data-main-content-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-side-panel-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: color-mix(in srgb, var(--polyprism-palette-surface-base) \${contentVeilPct}%, transparent) !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      border: none !important;
      border-radius: 0 !important;
      box-shadow: none !important;
      margin: 0 !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="sidebar-split"] > :first-child:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: color-mix(in srgb, var(--polyprism-palette-surface-panel) \${sidebarVeilPct}%, transparent) !important;
      backdrop-filter: \${sidebarBlurCss} !important;
      -webkit-backdrop-filter: \${sidebarBlurCss} !important;
      border-right: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) \${sidebarBorderPct}%, transparent) !important;
      box-shadow: none !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="sidebar-split"] > :first-child [role="navigation"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="sidebar-split"] > :first-child .bg-sidebar:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="sidebar-split"] > :first-child [data-testid="project-header"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: transparent !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="pane-titlebar-toolbar"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="window-controls-reserve"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="custom-window-controls"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [class*="bg-[var(--shell-canvas)]"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: transparent !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      border: none !important;
      box-shadow: none !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="changed-files-card"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: transparent !important;
      background-image: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
      border: none !important;
      box-shadow: none !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="changed-files-card"] [data-testid="changed-files-card-review"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 24%, transparent) !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] div.pointer-events-none.absolute.bottom-0:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] div.pointer-events-none[style*="linear-gradient"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background: transparent !important;
      background-image: none !important;
    }
    html[data-polyprism-wallpaper="active"] .surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background: color-mix(in srgb, var(--polyprism-palette-surface-panel) \${composerOuterPct}%, transparent) !important;
      backdrop-filter: blur(22px) saturate(185%) !important;
      -webkit-backdrop-filter: blur(22px) saturate(185%) !important;
    }
    html[data-polyprism-wallpaper="active"] .surface-composer-card:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="agent-input-box"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) .surface-composer-card {
      background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) \${composerInnerPct}%, transparent) !important;
      backdrop-filter: blur(22px) saturate(185%) !important;
      -webkit-backdrop-filter: blur(22px) saturate(185%) !important;
      box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge-strong) !important;
    }
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] p:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] li:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] h1:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] h2:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] h3:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] h4:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] dt:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
    html[data-polyprism-wallpaper="active"] [data-testid="conversation-view"] dd:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      text-shadow: \${proseShadow};
    }
  \`;
  };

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

  const ensureStyles = () => {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let el = document.getElementById ? document.getElementById(WP_STYLE_ID) : null;
    if (!el) {
      el = markUi(document.createElement('style'));
      el.id = WP_STYLE_ID;
      parent.appendChild(el);
    }
    const cssText = buildWpCss();
    if (el.textContent !== cssText) el.textContent = cssText;
  };

  const cleanupMediaElement = () => {
    if (state.mediaEl && state.mediaEl.tagName === 'VIDEO') {
      try {
        if (typeof state.mediaEl.pause === 'function') state.mediaEl.pause();
        state.mediaEl.removeAttribute('src');
        if (typeof state.mediaEl.load === 'function') state.mediaEl.load();
      } catch {}
    }
    state.mediaEl = null;
    state.videoPlaying = false;
  };

  const removeWallpaperDom = () => {
    cleanupMediaElement();
    if (document.documentElement && typeof document.documentElement.removeAttribute === 'function') {
      document.documentElement.removeAttribute(WP_ATTR);
    }
    for (const node of Array.from(document.querySelectorAll('[' + WP_ATTR + '="true"]'))) {
      node.remove();
    }
    const styleEl = document.getElementById ? document.getElementById(WP_STYLE_ID) : null;
    if (styleEl) styleEl.remove();
    state.container = null;
    state.scrimEl = null;
  };

  const revokeAllBlobs = () => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const u of Object.values(state.cachedBlobs)) {
        try { URL.revokeObjectURL(u); } catch {}
      }
      if (state.customFileBlobUrl) {
        try { URL.revokeObjectURL(state.customFileBlobUrl); } catch {}
      }
    }
    state.cachedBlobs = {};
    state.customFileBlobUrl = null;
    state.customFileKind = null;
  };

  const resolveSrcForMedia = (key, mediaObj) => {
    if (!mediaObj || !mediaObj.base64) return null;
    if (mediaObj.kind === 'video' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      if (!state.cachedBlobs[key]) {
        const bin = typeof atob === 'function' ? atob(mediaObj.base64) : '';
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        state.cachedBlobs[key] = URL.createObjectURL(new Blob([arr], { type: mediaObj.mime || 'video/mp4' }));
      }
      return state.cachedBlobs[key];
    }
    return 'data:' + mediaObj.mime + ';base64,' + mediaObj.base64;
  };

  const resolveActiveMedia = () => {
    if (state.mode === 'image') {
      const packEntry = state.packMedia && state.packMedia[state.pack];
      if (state.pack !== 'builtin' && packEntry && packEntry.previewUrl) {
        return { kind: 'image', src: packEntry.previewUrl };
      }
      if (state.packMedia?.builtin?.previewUrl) {
        return { kind: 'image', src: state.packMedia.builtin.previewUrl };
      }
      if (state.builtInImage) {
        return { kind: 'image', src: resolveSrcForMedia('builtInImage', state.builtInImage) };
      }
    }
    if (state.mode === 'video') {
      const packEntry = state.packMedia && state.packMedia[state.pack];
      if (state.pack !== 'builtin' && packEntry && packEntry.loopUrl) {
        return { kind: 'video', src: packEntry.loopUrl };
      }
      if (state.packMedia?.builtin?.loopUrl) {
        return { kind: 'video', src: state.packMedia.builtin.loopUrl };
      }
      if (state.builtInVideo) {
        return { kind: 'video', src: resolveSrcForMedia('builtInVideo', state.builtInVideo) };
      }
    }
    if (state.mode === 'custom') {
      if (state.customFileBlobUrl && state.customFileKind) {
        return { kind: state.customFileKind, src: state.customFileBlobUrl };
      }
      if (state.customMediaUrl) {
        const kind = state.customMedia?.kind || 'image';
        return { kind, src: state.customMediaUrl };
      }
      if (state.customMedia) {
        return { kind: state.customMedia.kind, src: resolveSrcForMedia('customMedia', state.customMedia) };
      }
    }
    return null;
  };

  const syncVideoPlayback = () => {
    const el = state.mediaEl;
    if (!el || el.tagName !== 'VIDEO') {
      state.videoPlaying = false;
      return;
    }
    if (document.hidden || prefersReducedMotion()) {
      try {
        if (typeof el.pause === 'function') el.pause();
      } catch {}
      state.videoPlaying = false;
      return;
    }
    try {
      if (typeof el.play === 'function') {
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => { state.videoPlaying = !el.paused; }).catch(() => { state.videoPlaying = false; });
        } else {
          state.videoPlaying = true;
        }
      }
    } catch {
      state.videoPlaying = false;
    }
  };

  const syncWallpaper = () => {
    if (state.mode === 'off') {
      removeWallpaperDom();
      return;
    }

    const active = resolveActiveMedia();
    if (!active || !active.src) {
      removeWallpaperDom();
      return;
    }

    ensureStyles();
    if (document.documentElement && typeof document.documentElement.setAttribute === 'function') {
      document.documentElement.setAttribute(WP_ATTR, 'active');
    }

    const host = document.body || document.documentElement;
    if (!host) return;

    let container = state.container && state.container.parentNode
      ? state.container
      : document.querySelector('[' + WP_ATTR + '="true"]');
    if (!container) {
      container = markUi(document.createElement('div'));
      container.setAttribute(WP_ATTR, 'true');
      container.setAttribute('aria-hidden', 'true');
      if (host.firstChild) host.insertBefore(container, host.firstChild);
      else host.appendChild(container);
    }
    state.container = container;

    const wantTag = active.kind === 'video' ? 'VIDEO' : 'IMG';
    let mediaEl = state.mediaEl;
    if (!mediaEl || mediaEl.tagName !== wantTag || mediaEl.parentNode !== container) {
      cleanupMediaElement();
      while (container.firstChild) container.removeChild(container.firstChild);
      mediaEl = markUi(document.createElement(wantTag.toLowerCase()));
      mediaEl.className = 'pp-wp-media';
      if (wantTag === 'VIDEO') {
        mediaEl.muted = true;
        mediaEl.loop = true;
        mediaEl.playsInline = true;
        mediaEl.autoplay = true;
        mediaEl.preload = 'auto';
        mediaEl.setAttribute('muted', '');
        mediaEl.setAttribute('loop', '');
        mediaEl.setAttribute('playsinline', '');
      }
      container.appendChild(mediaEl);

      const scrim = markUi(document.createElement('div'));
      scrim.setAttribute(SCRIM_ATTR, 'true');
      container.appendChild(scrim);
      state.mediaEl = mediaEl;
      state.scrimEl = scrim;
    }

    const srcChanged = mediaEl.getAttribute('src') !== active.src && mediaEl.src !== active.src;
    const failedImg = mediaEl.tagName === 'IMG' && mediaEl.complete === true && mediaEl.naturalWidth === 0;
    const failedVideo = mediaEl.tagName === 'VIDEO' && Boolean(mediaEl.error);
    if (srcChanged || failedImg || failedVideo) {
      if (!srcChanged && (failedImg || failedVideo)) {
        mediaEl.removeAttribute('src');
      }
      mediaEl.src = active.src;
      if (mediaEl.tagName === 'VIDEO' && typeof mediaEl.load === 'function') {
        mediaEl.load();
      }
    }
    mediaEl.style.opacity = String(state.opacity);
    mediaEl.style.filter = state.blur > 0 ? 'blur(' + state.blur + 'px)' : 'none';
    mediaEl.style.transform = state.blur > 0 ? 'scale(1.03)' : 'none';

    if (state.scrimEl) {
      const scrimAlpha = state.opacity >= 0.85 ? 0 : Number(((0.85 - state.opacity) * 0.22).toFixed(3));
      if (scrimAlpha <= 0) {
        state.scrimEl.style.background = 'transparent';
      } else {
        state.scrimEl.style.background =
          state.appearance === 'light'
            ? 'rgba(244, 243, 252, ' + scrimAlpha + ')'
            : 'rgba(7, 7, 17, ' + scrimAlpha + ')';
      }
    }

    syncVideoPlayback();
  };

  const onVisibilityChange = () => {
    if (state.mode !== 'off') {
      syncVideoPlayback();
    }
  };

  if (typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  const controller = {
    get state() {
      return {
        mode: state.mode,
        pack: state.pack,
        opacity: state.opacity,
        blur: state.blur,
        scrim: state.scrim,
        appearance: state.appearance,
        hasMedia: Boolean(resolveActiveMedia()),
        hasCustomMedia: Boolean(state.customFileBlobUrl || state.customMedia || state.customMediaUrl),
        videoPlaying: state.videoPlaying,
      };
    },
    update(next = {}) {
      if (next.mode !== undefined) state.mode = normalizeMode(next.mode);
      if (next.pack !== undefined) state.pack = normalizePack(next.pack);
      if (next.opacity !== undefined) state.opacity = clampOpacity(next.opacity);
      if (next.blur !== undefined) state.blur = clampWallpaperBlurSafe(next.blur);
      if (next.scrim !== undefined) state.scrim = clampScrim(next.scrim);
      if (next.appearance === 'light' || next.appearance === 'dark') {
        state.appearance = next.appearance;
      }
      syncWallpaper();
    },
    setCustomFile(file) {
      if (!file || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
      const mime = String(file.type || '').toLowerCase();
      const name = String(file.name || '').toLowerCase();
      const isVideo = mime.startsWith('video/') || /\.(mp4|webm)$/i.test(name);
      if (state.customFileBlobUrl && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(state.customFileBlobUrl); } catch {}
      }
      state.customFileBlobUrl = URL.createObjectURL(file);
      state.customFileKind = isVideo ? 'video' : 'image';
      state.mode = 'custom';
      syncWallpaper();
      return true;
    },
    dispose() {
      removeWallpaperDom();
      revokeAllBlobs();
      if (typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    },
  };

  function clampWallpaperBlurSafe(v) {
    return clampBlur(v);
  }

  window.__POLYPRISM_WALLPAPER__ = controller;
  window.__POLYPRISM_WALLPAPER_CLEANUP__ = () => {
    controller.dispose();
    delete window.__POLYPRISM_WALLPAPER__;
    return true;
  };

  syncWallpaper();
})();`;
}
