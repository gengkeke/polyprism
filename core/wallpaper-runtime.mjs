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

  const WP_CSS = \`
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
      transform: scale(1.03);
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
    [data-main-content-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
      background-color: color-mix(in srgb, var(--polyprism-palette-surface-base) 22%, transparent) !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
  \`;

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
    if (el.textContent !== WP_CSS) el.textContent = WP_CSS;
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

    if (mediaEl.getAttribute('src') !== active.src && mediaEl.src !== active.src) {
      mediaEl.src = active.src;
      if (mediaEl.tagName === 'VIDEO' && typeof mediaEl.load === 'function') {
        mediaEl.load();
      }
    }
    mediaEl.style.opacity = String(state.opacity);
    mediaEl.style.filter = state.blur > 0 ? 'blur(' + state.blur + 'px)' : 'none';

    if (state.scrimEl) {
      state.scrimEl.style.background =
        state.appearance === 'light'
          ? 'rgba(244, 243, 252, 0.32)'
          : 'rgba(7, 7, 17, 0.28)';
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
