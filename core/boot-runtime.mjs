/**
 * Independent MIT full-viewport boot intro runtime inspired by `wynneceles/ai-boot-animations`.
 * Plays an optional intro animation on launch (guarded per session so hot-reloads don't loop),
 * supports on-demand Replay, unmuted autoplay with automatic muted+Unmute HUD fallback, Skip / Esc,
 * timed crossfade into Antigravity UI / wallpaper loop, and complete GPU resource cleanup.
 * Uses pure DOM APIs (0 innerHTML).
 * @module core/boot-runtime
 */

/**
 * Clamp boot intro audio volume between `0` and `1`.
 * @param {unknown} val
 * @returns {number}
 */
export function clampBootVolume(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.8;
  return Number(Math.min(1, Math.max(0, n)).toFixed(2));
}

/**
 * Build an idempotent browser runtime script controlling the boot animation overlay.
 * @param {{
 *   enabled?: boolean,
 *   packId?: string,
 *   introUrl?: string | null,
 *   volume?: number,
 *   fadeStartSeconds?: number,
 *   fadeDurationSeconds?: number,
 *   autoPlay?: boolean
 * }} [options]
 * @returns {string}
 */
export function buildBootRuntimeScript({
  enabled = false,
  packId = 'gemini',
  introUrl = null,
  volume = 0.8,
  fadeStartSeconds = 12.93,
  fadeDurationSeconds = 1.2,
  autoPlay = true,
} = {}) {
  const payload = JSON.stringify({
    enabled: Boolean(enabled),
    packId: String(packId || 'gemini'),
    introUrl: typeof introUrl === 'string' && introUrl ? introUrl : null,
    volume: clampBootVolume(volume),
    fadeStartSeconds: Number.isFinite(Number(fadeStartSeconds)) ? Math.max(0.1, Number(fadeStartSeconds)) : 12.93,
    fadeDurationSeconds: Number.isFinite(Number(fadeDurationSeconds))
      ? Math.max(0.2, Math.min(4, Number(fadeDurationSeconds)))
      : 1.2,
    autoPlay: Boolean(autoPlay),
  });

  return `(() => {
  const initCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const BOOT_STYLE_ID = 'polyprism-boot-styles';
  const BOOT_ATTR = 'data-polyprism-boot';
  const SESSION_KEY = 'polyprism:bootPlayed';

  const clampVol = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.8;
  };

  const markUi = (el) => {
    el.setAttribute('data-polyprism-ui', 'true');
    el.setAttribute('data-ag-plugin-ui', 'true');
    return el;
  };

  const prev = window.__POLYPRISM_BOOT__;
  if (prev && typeof prev.dispose === 'function') {
    try { prev.dispose(); } catch {}
  }

  const state = {
    enabled: initCfg.enabled,
    packId: initCfg.packId,
    introUrl: initCfg.introUrl,
    volume: initCfg.volume,
    fadeStartSeconds: initCfg.fadeStartSeconds,
    fadeDurationSeconds: initCfg.fadeDurationSeconds,
    playing: false,
    fading: false,
    mutedFallback: false,
    overlay: null,
    videoEl: null,
    unmuteBtn: null,
    fadeTimer: null,
    keyHandler: null,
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

  const readSessionPlayed = () => {
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage && typeof sessionStorage.getItem === 'function') {
        return sessionStorage.getItem(SESSION_KEY) === state.packId;
      }
    } catch {}
    return false;
  };

  const writeSessionPlayed = () => {
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage && typeof sessionStorage.setItem === 'function') {
        sessionStorage.setItem(SESSION_KEY, state.packId);
      }
    } catch {}
  };

  const BOOT_CSS = \`
    [\${BOOT_ATTR}="true"] {
      position: fixed;
      inset: 0;
      z-index: 2147483000;
      background: #05050a;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      opacity: 1;
      pointer-events: auto;
    }
    [\${BOOT_ATTR}="true"] .pp-boot-video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    [\${BOOT_ATTR}="true"] .pp-boot-hud {
      position: fixed;
      top: 16px;
      right: 18px;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px;
      border-radius: 999px;
      background: rgba(10, 10, 22, 0.58);
      border: 1px solid rgba(255, 255, 255, 0.16);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
    }
    [\${BOOT_ATTR}="true"] .pp-boot-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.08);
      color: #f8fafc;
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      padding: 6px 12px;
      border-radius: 999px;
      cursor: pointer;
    }
    [\${BOOT_ATTR}="true"] .pp-boot-btn:hover {
      background: rgba(157, 123, 255, 0.35);
      border-color: rgba(192, 132, 252, 0.65);
    }
  \`;

  const ensureStyles = () => {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let el = document.getElementById ? document.getElementById(BOOT_STYLE_ID) : null;
    if (!el) {
      el = markUi(document.createElement('style'));
      el.id = BOOT_STYLE_ID;
      parent.appendChild(el);
    }
    if (el.textContent !== BOOT_CSS) el.textContent = BOOT_CSS;
  };

  const cleanupOverlay = () => {
    if (state.fadeTimer) {
      clearTimeout(state.fadeTimer);
      state.fadeTimer = null;
    }
    if (state.keyHandler && typeof document.removeEventListener === 'function') {
      document.removeEventListener('keydown', state.keyHandler);
      state.keyHandler = null;
    }
    if (state.videoEl) {
      try {
        if (typeof state.videoEl.pause === 'function') state.videoEl.pause();
        state.videoEl.removeAttribute('src');
        if (typeof state.videoEl.load === 'function') state.videoEl.load();
      } catch {}
    }
    for (const node of Array.from(document.querySelectorAll('[' + BOOT_ATTR + '="true"]'))) {
      node.remove();
    }
    const styleEl = document.getElementById ? document.getElementById(BOOT_STYLE_ID) : null;
    if (styleEl) styleEl.remove();

    state.overlay = null;
    state.videoEl = null;
    state.unmuteBtn = null;
    state.playing = false;
    state.fading = false;
    state.mutedFallback = false;
  };

  const beginCrossfade = () => {
    if (!state.overlay || state.fading) return;
    state.fading = true;
    state.overlay.style.pointerEvents = 'none';
    state.overlay.style.transition = 'opacity ' + state.fadeDurationSeconds + 's cubic-bezier(0.22, 1, 0.36, 1)';
    state.overlay.style.opacity = '0';

    if (typeof setTimeout === 'function') {
      state.fadeTimer = setTimeout(() => {
        cleanupOverlay();
      }, Math.round(state.fadeDurationSeconds * 1000) + 80);
    } else {
      cleanupOverlay();
    }
  };

  const playIntro = (forceReplay) => {
    if (!state.introUrl) return false;
    if (!forceReplay && (!state.enabled || prefersReducedMotion() || readSessionPlayed())) {
      return false;
    }

    cleanupOverlay();
    ensureStyles();

    const host = document.body || document.documentElement;
    if (!host) return false;

    const overlay = markUi(document.createElement('div'));
    overlay.setAttribute(BOOT_ATTR, 'true');

    const video = markUi(document.createElement('video'));
    video.className = 'pp-boot-video';
    video.playsInline = true;
    video.autoplay = true;
    video.preload = 'auto';
    video.volume = state.volume;
    video.muted = state.volume <= 0;
    video.setAttribute('playsinline', '');
    if (video.muted) video.setAttribute('muted', '');

    const hud = markUi(document.createElement('div'));
    hud.className = 'pp-boot-hud';
    hud.setAttribute('data-pp-boot-hud', 'true');

    const unmuteBtn = markUi(document.createElement('button'));
    unmuteBtn.type = 'button';
    unmuteBtn.className = 'pp-boot-btn';
    unmuteBtn.setAttribute('data-pp-boot-unmute', 'true');
    unmuteBtn.textContent = '🔊 Unmute 取消静音';
    unmuteBtn.style.display = 'none';
    unmuteBtn.onclick = () => {
      try {
        video.muted = false;
        video.removeAttribute('muted');
        video.volume = state.volume > 0 ? state.volume : 0.8;
        unmuteBtn.style.display = 'none';
        state.mutedFallback = false;
      } catch {}
    };

    const skipBtn = markUi(document.createElement('button'));
    skipBtn.type = 'button';
    skipBtn.className = 'pp-boot-btn';
    skipBtn.setAttribute('data-pp-boot-skip', 'true');
    skipBtn.textContent = '⏭ Skip 跳过';
    skipBtn.onclick = () => beginCrossfade();

    hud.appendChild(unmuteBtn);
    hud.appendChild(skipBtn);
    overlay.appendChild(video);
    overlay.appendChild(hud);
    host.appendChild(overlay);

    state.overlay = overlay;
    state.videoEl = video;
    state.unmuteBtn = unmuteBtn;
    state.playing = true;
    state.fading = false;
    writeSessionPlayed();

    const onTimeUpdate = () => {
      if (!state.fading && Number(video.currentTime) >= state.fadeStartSeconds) {
        beginCrossfade();
      }
    };
    const onEnded = () => beginCrossfade();
    const onError = () => cleanupOverlay();

    if (typeof video.addEventListener === 'function') {
      video.addEventListener('timeupdate', onTimeUpdate);
      video.addEventListener('ended', onEnded);
      video.addEventListener('error', onError);
    } else {
      video.ontimeupdate = onTimeUpdate;
      video.onended = onEnded;
      video.onerror = onError;
    }

    state.keyHandler = (e) => {
      if (e && e.key === 'Escape') beginCrossfade();
    };
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', state.keyHandler);
    }

    video.src = state.introUrl;

    try {
      if (typeof video.play === 'function') {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            try {
              video.muted = true;
              video.setAttribute('muted', '');
              state.mutedFallback = true;
              unmuteBtn.style.display = '';
              const p2 = video.play();
              if (p2 && typeof p2.catch === 'function') p2.catch(() => beginCrossfade());
            } catch {
              beginCrossfade();
            }
          });
        }
      }
    } catch {
      cleanupOverlay();
      return false;
    }

    return true;
  };

  const controller = {
    get state() {
      return {
        enabled: state.enabled,
        packId: state.packId,
        hasIntro: Boolean(state.introUrl),
        volume: state.volume,
        playing: state.playing,
        fading: state.fading,
        mutedFallback: state.mutedFallback,
      };
    },
    replay() {
      return playIntro(true);
    },
    skip() {
      if (!state.overlay) return false;
      beginCrossfade();
      return true;
    },
    update(next = {}) {
      if (next.enabled !== undefined) state.enabled = Boolean(next.enabled);
      if (typeof next.packId === 'string' && next.packId) state.packId = next.packId;
      if (next.introUrl !== undefined) state.introUrl = next.introUrl || null;
      if (next.volume !== undefined) {
        state.volume = clampVol(next.volume);
        if (state.videoEl) state.videoEl.volume = state.volume;
      }
      if (next.fadeStartSeconds !== undefined && Number.isFinite(Number(next.fadeStartSeconds))) {
        state.fadeStartSeconds = Math.max(0.1, Number(next.fadeStartSeconds));
      }
      if (next.fadeDurationSeconds !== undefined && Number.isFinite(Number(next.fadeDurationSeconds))) {
        state.fadeDurationSeconds = Math.max(0.2, Math.min(4, Number(next.fadeDurationSeconds)));
      }
      if (!state.enabled && state.overlay) {
        cleanupOverlay();
      }
    },
    dispose() {
      cleanupOverlay();
    },
  };

  window.__POLYPRISM_BOOT__ = controller;
  window.__POLYPRISM_BOOT_CLEANUP__ = () => {
    controller.dispose();
    delete window.__POLYPRISM_BOOT__;
    return true;
  };

  if (initCfg.autoPlay && state.enabled && state.introUrl) {
    playIntro(false);
  }
})();`;
}
