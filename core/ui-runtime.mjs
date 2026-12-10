/**
 * Embedded Settings -> Appearance visual theme/backdrop/beam/optical/motion control panel.
 * Uses pure DOM APIs (0 innerHTML) and isolates every node with `data-polyprism-ui="true"`
 * and `data-ag-plugin-ui="true"`.
 * @module core/ui-runtime
 */

import { buildBackdropCss } from './backdrop.mjs';
import { compileTheme } from './compiler.mjs';
import { buildMotionCss } from './motion.mjs';
import { buildOpticalCss } from './optical.mjs';

/**
 * Build a compact browser-side theme catalog from validated Polyprism themes.
 * @param {{
 *   themes: Array<import('./types.mjs').ThemeSpec>,
 *   tokenMap: import('./types.mjs').HostTokenMap,
 *   patchesCss?: string
 * }} options
 */
export function buildThemeCatalog({ themes, tokenMap, patchesCss = '' }) {
  const trimmedPatches = patchesCss.trim();
  return themes.map((theme) => {
    const baseCompiled = compileTheme({
      theme,
      tokenMap,
      patchesCss: '',
      safeMode: true,
      motionLevel: 'off',
      opticalMode: 'solid',
      backdropMode: 'off',
    });

    return {
      id: theme.id,
      name: theme.name,
      appearance: theme.appearance,
      accentPrimary: theme.palette.accent.primary,
      swatches: [
        theme.palette.surface.base,
        theme.palette.surface.panel,
        theme.palette.text.primary,
        theme.palette.accent.primary,
      ],
      antiFoucBg: theme.palette.surface.base,
      baseCss: baseCompiled.mainCss.replace(buildBackdropCss(theme, 'off'), '').trim(),
      patchesCss: trimmedPatches,
      opticalPrismCss: buildOpticalCss(theme, 'prism'),
      backdropCss: {
        off: buildBackdropCss(theme, 'off'),
        gemini: buildBackdropCss(theme, 'gemini'),
        aurora: buildBackdropCss(theme, 'aurora'),
        starfield: buildBackdropCss(theme, 'starfield'),
        waves: buildBackdropCss(theme, 'waves'),
      },
      motionCss: {
        off: buildMotionCss(theme, 'off'),
        subtle: buildMotionCss(theme, 'subtle'),
        expressive: buildMotionCss(theme, 'expressive'),
      },
      shadowCss: baseCompiled.shadowCss,
    };
  });
}

/**
 * Build an idempotent browser script that mounts Polyprism's visual controls
 * strictly inside Antigravity's Settings -> Appearance panel (never in the sidebar).
 *
 * @param {{
 *   catalog: ReturnType<typeof buildThemeCatalog>,
 *   activeThemeId: string,
 *   opticalMode?: 'prism' | 'solid',
 *   backdropMode?: 'off' | 'gemini' | 'aurora' | 'starfield' | 'waves',
 *   beamMode?: 'always' | 'active' | 'off',
 *   motionLevel?: 'off' | 'subtle' | 'expressive',
 *   wallpaperMode?: 'off' | 'image' | 'video' | 'custom',
 *   wallpaperPack?: string,
 *   availablePacks?: Array<{ id: string, name: string, readyPreview?: boolean, readyLoop?: boolean, readyIntro?: boolean }>,
 *   packMedia?: Record<string, any>,
 *   wallpaperOpacity?: number,
 *   wallpaperBlur?: number,
 *   wallpaperScrim?: number,
 *   bootEnabled?: boolean,
 *   bootVolume?: number,
 *   homeEnhance?: boolean,
 *   locale?: 'zh-CN' | 'en',
 *   followSystem?: boolean,
 *   lightTheme?: string,
 *   darkTheme?: string,
 *   apiUrl?: string,
 *   studioUrl?: string,
 *   styleId?: string
 * }} options
 * @returns {string}
 */
export function buildInAppUiScript({
  catalog,
  activeThemeId,
  opticalMode = 'prism',
  backdropMode = 'gemini',
  beamMode = 'always',
  motionLevel = 'subtle',
  wallpaperMode = 'off',
  wallpaperPack = 'builtin',
  availablePacks = [],
  packMedia = {},
  wallpaperOpacity = 0.72,
  wallpaperBlur = 0,
  wallpaperScrim = 0,
  bootEnabled = false,
  bootVolume = 0.8,
  homeEnhance = true,
  locale = 'zh-CN',
  followSystem = false,
  lightTheme = 'frost',
  darkTheme = 'ink',
  apiUrl = 'http://127.0.0.1:47120',
  studioUrl = 'http://127.0.0.1:47119',
  styleId = 'polyprism-theme',
}) {
  const payload = JSON.stringify({
    catalog,
    activeThemeId,
    opticalMode,
    backdropMode,
    beamMode,
    motionLevel,
    wallpaperMode,
    wallpaperPack,
    availablePacks,
    packMedia,
    wallpaperOpacity,
    wallpaperBlur,
    wallpaperScrim: Number.isFinite(Number(wallpaperScrim)) ? Number(wallpaperScrim) : 0,
    bootEnabled: Boolean(bootEnabled),
    bootVolume: Number.isFinite(Number(bootVolume)) ? Number(bootVolume) : 0.8,
    homeEnhance: Boolean(homeEnhance),
    locale: locale === 'en' ? 'en' : 'zh-CN',
    followSystem: Boolean(followSystem),
    lightTheme: typeof lightTheme === 'string' && lightTheme ? lightTheme : 'frost',
    darkTheme: typeof darkTheme === 'string' && darkTheme ? darkTheme : 'ink',
    apiUrl: typeof apiUrl === 'string' ? apiUrl : 'http://127.0.0.1:47120',
    studioUrl,
    styleId,
  });

  return `(() => {
  const uiCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const PREFS_KEY = 'polyprism.ui.prefs';
  const uiState = (window.__POLYPRISM_UI_STATE__ = window.__POLYPRISM_UI_STATE__ || {
    themeId: uiCfg.activeThemeId,
    opticalMode: uiCfg.opticalMode,
    backdropMode: uiCfg.backdropMode,
    beamMode: uiCfg.beamMode,
    motionLevel: uiCfg.motionLevel,
    wallpaperMode: uiCfg.wallpaperMode,
    wallpaperPack: uiCfg.wallpaperPack,
    availablePacks: uiCfg.availablePacks,
    packMedia: uiCfg.packMedia,
    wallpaperOpacity: uiCfg.wallpaperOpacity,
    wallpaperBlur: uiCfg.wallpaperBlur,
    wallpaperScrim: uiCfg.wallpaperScrim,
    bootEnabled: uiCfg.bootEnabled,
    bootVolume: uiCfg.bootVolume,
    homeEnhance: uiCfg.homeEnhance,
    locale: uiCfg.locale,
    followSystem: uiCfg.followSystem,
    lightTheme: uiCfg.lightTheme,
    darkTheme: uiCfg.darkTheme,
    daemonConnected: null,
  });
  uiState.catalog = uiCfg.catalog;
  uiState.apiUrl = uiCfg.apiUrl;
  uiState.studioUrl = uiCfg.studioUrl;
  uiState.styleId = uiCfg.styleId;
  uiState.themeId = uiCfg.activeThemeId;
  uiState.opticalMode = uiCfg.opticalMode;
  uiState.backdropMode = uiCfg.backdropMode;
  uiState.beamMode = uiCfg.beamMode;
  uiState.motionLevel = uiCfg.motionLevel;
  uiState.wallpaperMode = uiCfg.wallpaperMode;
  uiState.wallpaperPack = uiCfg.wallpaperPack || 'builtin';
  uiState.availablePacks = Array.isArray(uiCfg.availablePacks) ? uiCfg.availablePacks : [];
  uiState.packMedia = uiCfg.packMedia && typeof uiCfg.packMedia === 'object' ? uiCfg.packMedia : {};
  uiState.wallpaperOpacity = uiCfg.wallpaperOpacity;
  uiState.wallpaperBlur = uiCfg.wallpaperBlur;
  uiState.wallpaperScrim = Number.isFinite(Number(uiCfg.wallpaperScrim)) ? Number(uiCfg.wallpaperScrim) : 0;
  uiState.bootEnabled = Boolean(uiCfg.bootEnabled);
  uiState.bootVolume = Number.isFinite(Number(uiCfg.bootVolume)) ? Number(uiCfg.bootVolume) : 0.8;
  uiState.homeEnhance = Boolean(uiCfg.homeEnhance);
  uiState.locale = uiCfg.locale === 'en' ? 'en' : 'zh-CN';
  uiState.followSystem = Boolean(uiCfg.followSystem);
  uiState.lightTheme = uiCfg.lightTheme || 'frost';
  uiState.darkTheme = uiCfg.darkTheme || 'ink';

  const markUi = (el) => {
    el.setAttribute('data-polyprism-ui', 'true');
    el.setAttribute('data-ag-plugin-ui', 'true');
    return el;
  };

  // Remove any legacy sidebar switcher / context vial nodes from earlier builds
  for (const legacy of Array.from(
    document.querySelectorAll('[data-polyprism-switcher], [data-polyprism-popover], [data-polyprism-vial], #polyprism-vial-styles')
  )) {
    legacy.remove();
  }

  // 1. Scoped stylesheet strictly for Polyprism Settings Appearance section
  const UI_STYLE_ID = 'polyprism-ui-styles';
  const UI_CSS = \`
    [data-polyprism-settings-card="true"] {
      border-top: 1px solid var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.18));
      padding: 14px 12px 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-family: "Inter", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
      box-sizing: border-box;
    }
    [data-polyprism-settings-card="true"] * {
      box-sizing: border-box;
    }
    .pp-set-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .pp-set-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--foreground, inherit);
    }
    .pp-daemon-pill {
      font-size: 11px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.28)) 85%, transparent);
      background: rgba(148, 163, 184, 0.12);
      color: var(--muted-foreground, inherit);
    }
    .pp-daemon-pill[data-connected="true"] {
      border-color: rgba(52, 211, 153, 0.45);
      background: rgba(16, 185, 129, 0.14);
      color: #34d399;
    }
    .pp-pair-box {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .pp-pair-lbl {
      font-size: 11.5px;
      color: var(--muted-foreground, inherit);
    }
    .pp-set-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding-top: 8px;
      border-top: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.14)) 65%, transparent);
    }
    .pp-set-row-name {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--foreground, inherit);
      flex-shrink: 0;
    }
    .pp-themes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: flex-end;
    }
    .pp-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 8px;
      border: 1px solid var(--polyprism-palette-border-default, rgba(148, 163, 184, 0.28));
      background: var(--polyprism-optical-glass-bg, rgba(148, 163, 184, 0.08));
      color: var(--foreground, inherit);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease;
    }
    .pp-chip:hover {
      border-color: var(--polyprism-palette-accent-primary, #38bdf8);
      background: color-mix(in srgb, var(--polyprism-palette-accent-primary, #38bdf8) 12%, transparent);
    }
    .pp-chip[data-active="true"] {
      border-color: var(--polyprism-palette-accent-primary, #38bdf8);
      background: color-mix(in srgb, var(--polyprism-palette-accent-primary, #38bdf8) 18%, transparent);
      box-shadow: 0 0 0 1px var(--polyprism-palette-accent-primary, #38bdf8);
      font-weight: 600;
    }
    .pp-dot {
      width: 11px;
      height: 11px;
      border-radius: 999px;
      flex-shrink: 0;
      border: 1px solid rgba(128, 128, 128, 0.35);
    }
    .pp-seg {
      display: inline-flex;
      flex-wrap: wrap;
      padding: 2px;
      border-radius: 8px;
      background: rgba(148, 163, 184, 0.12);
      border: 1px solid var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.22));
      gap: 2px;
    }
    .pp-seg-btn {
      padding: 3px 9px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--foreground, inherit);
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      opacity: 0.78;
    }
    .pp-seg-btn[data-active="true"] {
      background: var(--polyprism-palette-accent-primary, #38bdf8);
      color: var(--polyprism-palette-accent-foreground, #07131f);
      opacity: 1;
      font-weight: 600;
    }
    .pp-sliders {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .pp-slider-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--muted-foreground, inherit);
    }
    .pp-slider-item input[type="range"] {
      width: 78px;
      accent-color: var(--polyprism-palette-accent-primary, #9D7BFF);
      cursor: pointer;
    }
  \`;

  const ensureUiStyles = () => {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let el = document.getElementById ? document.getElementById(UI_STYLE_ID) : null;
    if (!el) {
      el = markUi(document.createElement('style'));
      el.id = UI_STYLE_ID;
      parent.appendChild(el);
    }
    if (el.textContent !== UI_CSS) el.textContent = UI_CSS;
  };

  const detectFontSummary = () => {
    try {
      if (document.fonts && typeof document.fonts.check === 'function') {
        const hasInter = document.fonts.check('12px "Inter"');
        const hasMono = document.fonts.check('12px "JetBrains Mono"');
        if (hasInter && hasMono) return 'Fonts: Inter + JB Mono';
        if (hasInter) return 'Fonts: Inter';
        if (hasMono) return 'Fonts: JB Mono';
      }
    } catch {}
    return 'Fonts: System UI';
  };

  // 2. Apply theme/optical/backdrop/motion/vial selection live + persist through unified daemon gateway
  const notifyStudio = (path, body) => {
    try {
      if (typeof fetch === 'function' && uiState.studioUrl) {
        fetch(uiState.studioUrl + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }).catch(() => {});
      }
    } catch {}
  };

  const persistConfig = (patch, fallbackPath, fallbackBody) => {
    try {
      if (typeof fetch === 'function' && uiState.apiUrl) {
        fetch(uiState.apiUrl + '/api/config/patch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        })
          .then((res) => {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            uiState.daemonConnected = true;
          })
          .catch(() => {
            if (fallbackPath) notifyStudio(fallbackPath, fallbackBody);
          });
        return;
      }
    } catch {}
    if (fallbackPath) notifyStudio(fallbackPath, fallbackBody);
  };

  const probeDaemonHealth = (pillEl) => {
    if (!pillEl || typeof fetch !== 'function' || !uiState.apiUrl) return;
    try {
      fetch(uiState.apiUrl + '/media/health')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const ok = Boolean(data && data.ok);
          uiState.daemonConnected = ok;
          pillEl.setAttribute('data-connected', String(ok));
          pillEl.textContent = ok ? '● 已连接' : '○ 离线预览';
        })
        .catch(() => {
          uiState.daemonConnected = false;
          pillEl.setAttribute('data-connected', 'false');
          pillEl.textContent = '○ 离线预览';
        });
    } catch {}
  };

  const detectSystemAppearance = () => {
    const root = document.documentElement;
    const cls = ((root?.className || '') + ' ' + (document.body?.className || '')).toLowerCase();
    const attr = (
      root?.getAttribute('data-theme') ||
      root?.getAttribute('data-color-scheme') ||
      document.body?.getAttribute('data-theme') ||
      document.body?.getAttribute('data-color-scheme') ||
      ''
    ).toLowerCase();
    if (/\\b(?:theme-dark|vs-dark|hc-black|dark)\\b/.test(cls) || attr.includes('dark')) return 'dark';
    if (/\\b(?:theme-light|vs|hc-light|light)\\b/.test(cls) || attr.includes('light')) return 'light';
    try {
      if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {}
    return 'light';
  };

  const resolvePairedTheme = (appearance) => (
    appearance === 'light' ? (uiState.lightTheme || 'frost') : (uiState.darkTheme || 'ink')
  );

  const applyUiSelection = ({
    themeId,
    opticalMode,
    backdropMode,
    beamMode,
    motionLevel,
    wallpaperMode,
    wallpaperPack,
    wallpaperOpacity,
    wallpaperBlur,
    wallpaperScrim,
    bootEnabled,
    bootVolume,
    homeEnhance,
    locale,
    followSystem,
    lightTheme,
    darkTheme,
    persist = true,
  }) => {
    if (themeId !== undefined) uiState.themeId = themeId;
    if (opticalMode !== undefined) uiState.opticalMode = opticalMode;
    if (backdropMode !== undefined) uiState.backdropMode = backdropMode;
    if (beamMode !== undefined) uiState.beamMode = beamMode;
    if (motionLevel !== undefined) uiState.motionLevel = motionLevel;
    if (wallpaperMode !== undefined) uiState.wallpaperMode = wallpaperMode;
    if (wallpaperPack !== undefined) uiState.wallpaperPack = wallpaperPack;
    if (wallpaperOpacity !== undefined) uiState.wallpaperOpacity = Number(wallpaperOpacity);
    if (wallpaperBlur !== undefined) uiState.wallpaperBlur = Number(wallpaperBlur);
    if (wallpaperScrim !== undefined) uiState.wallpaperScrim = Number(wallpaperScrim);
    if (bootEnabled !== undefined) uiState.bootEnabled = Boolean(bootEnabled);
    if (bootVolume !== undefined) uiState.bootVolume = Number(bootVolume);
    if (homeEnhance !== undefined) uiState.homeEnhance = Boolean(homeEnhance);
    if (locale !== undefined) uiState.locale = locale === 'en' ? 'en' : 'zh-CN';
    if (followSystem !== undefined) uiState.followSystem = Boolean(followSystem);
    if (typeof lightTheme === 'string' && lightTheme) uiState.lightTheme = lightTheme;
    if (typeof darkTheme === 'string' && darkTheme) uiState.darkTheme = darkTheme;

    if (persist) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(PREFS_KEY, JSON.stringify({
            themeId: uiState.themeId,
            opticalMode: uiState.opticalMode,
            backdropMode: uiState.backdropMode,
            beamMode: uiState.beamMode,
            motionLevel: uiState.motionLevel,
            wallpaperMode: uiState.wallpaperMode,
            wallpaperPack: uiState.wallpaperPack,
            wallpaperOpacity: uiState.wallpaperOpacity,
            wallpaperBlur: uiState.wallpaperBlur,
            wallpaperScrim: uiState.wallpaperScrim,
            bootEnabled: uiState.bootEnabled,
            bootVolume: uiState.bootVolume,
            homeEnhance: uiState.homeEnhance,
            locale: uiState.locale,
            followSystem: uiState.followSystem,
            lightTheme: uiState.lightTheme,
            darkTheme: uiState.darkTheme,
          }));
        }
      } catch {}
    }

    const root = document.documentElement;
    let styleEl = document.getElementById ? document.getElementById(uiState.styleId) : null;

    if (uiState.themeId === 'native') {
      if (styleEl) styleEl.remove();
      try {
        root.style.backgroundColor = '';
        delete root.dataset.polyprismAppearance;
      } catch {}
      if (window.__POLYPRISM_BACKDROP__ && typeof window.__POLYPRISM_BACKDROP__.update === 'function') {
        window.__POLYPRISM_BACKDROP__.update({ backdropMode: 'off' });
      }
      if (window.__POLYPRISM_BEAM__ && typeof window.__POLYPRISM_BEAM__.update === 'function') {
        window.__POLYPRISM_BEAM__.update({ beamMode: 'off' });
      }
      if (window.__POLYPRISM_WALLPAPER__ && typeof window.__POLYPRISM_WALLPAPER__.update === 'function') {
        window.__POLYPRISM_WALLPAPER__.update({ mode: 'off' });
      }
      if (window.__POLYPRISM_HOME__ && typeof window.__POLYPRISM_HOME__.setEnabled === 'function') {
        window.__POLYPRISM_HOME__.setEnabled(false);
      }
      syncAllSettingsCards();
      return;
    }

    const entry = (uiState.catalog || []).find((t) => t.id === uiState.themeId);
    if (!entry) return;

    const parts = [entry.baseCss];
    if (entry.patchesCss) parts.push(entry.patchesCss);
    if (uiState.opticalMode === 'prism' && entry.opticalPrismCss) {
      parts.push(entry.opticalPrismCss);
    }
    const backdropText = entry.backdropCss?.[uiState.backdropMode] || entry.backdropCss?.gemini || '';
    if (backdropText) parts.push(backdropText);
    const motionText = entry.motionCss?.[uiState.motionLevel] || entry.motionCss?.subtle || '';
    if (motionText) parts.push(motionText);
    const composedCss = parts.join('\\n\\n');

    if (!styleEl) {
      styleEl = markUi(document.createElement('style'));
      styleEl.id = uiState.styleId;
      styleEl.setAttribute('data-polyprism-id', uiState.styleId);
      (document.head || root).appendChild(styleEl);
    }
    styleEl.setAttribute('data-polyprism-theme', entry.id);
    styleEl.setAttribute('data-polyprism-safe-mode', 'false');
    styleEl.textContent = composedCss;

    try {
      root.style.backgroundColor = entry.antiFoucBg;
      root.dataset.polyprismAppearance = entry.appearance;
      delete root.dataset.polyprismYielded;
    } catch {}

    if (window.__POLYPRISM_BACKDROP__ && typeof window.__POLYPRISM_BACKDROP__.update === 'function') {
      window.__POLYPRISM_BACKDROP__.update({
        appearance: entry.appearance,
        backdropMode: uiState.backdropMode,
        accentColor: entry.accentPrimary,
        baseColor: entry.antiFoucBg,
      });
    }
    if (window.__POLYPRISM_BEAM__ && typeof window.__POLYPRISM_BEAM__.update === 'function') {
      window.__POLYPRISM_BEAM__.update({
        beamMode: uiState.beamMode,
        appearance: entry.appearance,
        themeId: entry.id,
        accentColor: entry.accentPrimary,
      });
    }
    if (window.__POLYPRISM_WALLPAPER__ && typeof window.__POLYPRISM_WALLPAPER__.update === 'function') {
      window.__POLYPRISM_WALLPAPER__.update({
        mode: uiState.wallpaperMode,
        pack: uiState.wallpaperPack,
        opacity: uiState.wallpaperOpacity,
        blur: uiState.wallpaperBlur,
        scrim: uiState.wallpaperScrim,
        appearance: entry.appearance,
      });
    }
    if (window.__POLYPRISM_BOOT__ && typeof window.__POLYPRISM_BOOT__.update === 'function') {
      const packMeta = (uiState.packMedia && uiState.packMedia[uiState.wallpaperPack]) || {};
      window.__POLYPRISM_BOOT__.update({
        enabled: uiState.bootEnabled,
        packId: uiState.wallpaperPack,
        introUrl: packMeta.introUrl || null,
        volume: uiState.bootVolume,
        fadeStartSeconds: packMeta.fadeStartSeconds,
        fadeDurationSeconds: packMeta.fadeDurationSeconds,
      });
    }
    if (window.__POLYPRISM_I18N__ && typeof window.__POLYPRISM_I18N__.setLocale === 'function') {
      window.__POLYPRISM_I18N__.setLocale(uiState.locale);
    }
    if (window.__POLYPRISM_HOME__) {
      if (typeof window.__POLYPRISM_HOME__.setEnabled === 'function') {
        window.__POLYPRISM_HOME__.setEnabled(uiState.homeEnhance);
      }
      if (typeof window.__POLYPRISM_HOME__.updateMeta === 'function') {
        window.__POLYPRISM_HOME__.updateMeta({
          themeName: entry.name,
          backdropMode: uiState.backdropMode,
          wallpaperMode: uiState.wallpaperMode,
        });
      }
    }

    if (window.__POLYPRISM_STATE__?.latestCfg) {
      window.__POLYPRISM_STATE__.latestCfg.themeId = entry.id;
      window.__POLYPRISM_STATE__.latestCfg.antiFoucBg = entry.antiFoucBg;
      window.__POLYPRISM_STATE__.latestCfg.mainCss = composedCss;
      window.__POLYPRISM_STATE__.latestCfg.shadowCss = entry.shadowCss;
      window.__POLYPRISM_STATE__.latestCfg.appearance = entry.appearance;
      window.__POLYPRISM_STATE__.yielded = false;
    }

    syncAllSettingsCards();
  };

  // 3. Pure DOM builder for Settings -> Appearance rows (clean Chinese, zero innerHTML)
  const THEME_ZH = {
    native: '原版',
    ink: '玄紫',
    youlin: '幽林',
    caomo: '草墨',
    frost: '冰霜',
  };

  const populateSettingsCard = (container) => {
    const nodes = [];

    const header = document.createElement('div');
    header.className = 'pp-set-header';
    const title = document.createElement('span');
    title.className = 'pp-set-title';
    title.textContent = '多棱镜外观';
    const daemonPill = markUi(document.createElement('span'));
    daemonPill.className = 'pp-daemon-pill';
    daemonPill.setAttribute('data-pp-daemon-status', 'true');
    daemonPill.setAttribute('data-connected', String(Boolean(uiState.daemonConnected)));
    daemonPill.textContent = uiState.daemonConnected ? '● 已连接' : '○ 检测中';
    header.appendChild(title);
    header.appendChild(daemonPill);
    nodes.push(header);
    probeDaemonHealth(daemonPill);

    // 第 1 行：主题配色
    const themeRow = document.createElement('div');
    themeRow.className = 'pp-set-row';
    const themeName = document.createElement('span');
    themeName.className = 'pp-set-row-name';
    themeName.textContent = '主题配色';

    const grid = document.createElement('div');
    grid.className = 'pp-themes';

    const makeThemeChip = (id, label, swatchColor) => {
      const btn = markUi(document.createElement('button'));
      btn.type = 'button';
      btn.className = 'pp-chip';
      btn.setAttribute('data-pp-theme-id', id);
      btn.setAttribute('data-active', String(uiState.themeId === id));
      const dot = document.createElement('span');
      dot.className = 'pp-dot';
      dot.style.background = swatchColor;
      const txt = document.createElement('span');
      txt.textContent = label;
      btn.appendChild(dot);
      btn.appendChild(txt);
      btn.onclick = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (id === 'native') {
          applyUiSelection({ themeId: 'native', followSystem: false });
          persistConfig({ followSystem: false });
          return;
        }
        const entry = (uiState.catalog || []).find((t) => t.id === id);
        if (uiState.followSystem && entry) {
          const curApp = detectSystemAppearance();
          if (entry.appearance === curApp) {
            const pairPatch = entry.appearance === 'light' ? { lightTheme: id } : { darkTheme: id };
            applyUiSelection({ themeId: id, ...pairPatch });
            persistConfig({ activeTheme: id, ...pairPatch }, '/api/theme/use', { themeId: id });
            return;
          }
          applyUiSelection({ themeId: id, followSystem: false });
          persistConfig({ activeTheme: id, followSystem: false }, '/api/theme/use', { themeId: id });
          return;
        }
        applyUiSelection({ themeId: id });
        persistConfig({ activeTheme: id }, '/api/theme/use', { themeId: id });
      };
      return btn;
    };

    grid.appendChild(makeThemeChip('native', THEME_ZH.native, 'linear-gradient(135deg, #ffffff 50%, #1e293b 50%)'));
    for (const item of uiState.catalog || []) {
      const grad = 'linear-gradient(135deg, ' + item.swatches[0] + ' 55%, ' + item.swatches[3] + ' 55%)';
      grid.appendChild(makeThemeChip(item.id, THEME_ZH[item.id] || item.name, grad));
    }
    themeRow.appendChild(themeName);
    themeRow.appendChild(grid);
    nodes.push(themeRow);

    const makeSegmentedRow = (titleText, attrName, options, currentVal, onSelect) => {
      const row = document.createElement('div');
      row.className = 'pp-set-row';
      const nm = document.createElement('span');
      nm.className = 'pp-set-row-name';
      nm.textContent = titleText;

      const seg = document.createElement('div');
      seg.className = 'pp-seg';
      for (const opt of options) {
        const b = markUi(document.createElement('button'));
        b.type = 'button';
        b.className = 'pp-seg-btn';
        b.setAttribute(attrName, opt.value);
        b.setAttribute('data-active', String(currentVal === opt.value));
        b.textContent = opt.label;
        if (opt.title) b.title = opt.title;
        if (opt.disabled) {
          b.disabled = true;
          b.style.opacity = '0.38';
          b.style.cursor = 'not-allowed';
        } else {
          b.onclick = (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            onSelect(opt.value);
          };
        }
        seg.appendChild(b);
      }
      row.appendChild(nm);
      row.appendChild(seg);
      return row;
    };

    // 第 1b 行：跟随系统日夜自动配对
    nodes.push(
      makeSegmentedRow(
        '跟随系统',
        'data-pp-follow-system',
        [
          { value: 'off', label: '关闭' },
          { value: 'on', label: '开启' },
        ],
        uiState.followSystem ? 'on' : 'off',
        (val) => {
          const enabled = val === 'on';
          if (enabled) {
            const curApp = detectSystemAppearance();
            const paired = resolvePairedTheme(curApp);
            applyUiSelection({ followSystem: true, themeId: paired });
            persistConfig(
              { followSystem: true, lightTheme: uiState.lightTheme, darkTheme: uiState.darkTheme, activeTheme: paired },
              '/api/theme/system',
              { followSystem: true, lightTheme: uiState.lightTheme, darkTheme: uiState.darkTheme }
            );
          } else {
            applyUiSelection({ followSystem: false });
            persistConfig({ followSystem: false }, '/api/theme/system', { followSystem: false });
          }
        }
      )
    );

    if (uiState.followSystem) {
      const pairRow = document.createElement('div');
      pairRow.className = 'pp-set-row';
      const pairName = document.createElement('span');
      pairName.className = 'pp-set-row-name';
      pairName.textContent = '日夜配对';

      const pairBox = document.createElement('div');
      pairBox.className = 'pp-pair-box';

      const buildPairGroup = (lblText, attrName, polarity, currentId) => {
        const lbl = document.createElement('span');
        lbl.className = 'pp-pair-lbl';
        lbl.textContent = lblText;
        const seg = document.createElement('div');
        seg.className = 'pp-seg';
        for (const item of (uiState.catalog || []).filter((t) => t.appearance === polarity)) {
          const b = markUi(document.createElement('button'));
          b.type = 'button';
          b.className = 'pp-seg-btn';
          b.setAttribute(attrName, item.id);
          b.setAttribute('data-active', String(currentId === item.id));
          b.textContent = THEME_ZH[item.id] || item.name;
          b.onclick = (e) => {
            if (e && e.stopPropagation) e.stopPropagation();
            const curApp = detectSystemAppearance();
            const nextPatch = polarity === 'light' ? { lightTheme: item.id } : { darkTheme: item.id };
            if (curApp === polarity) nextPatch.themeId = item.id;
            applyUiSelection(nextPatch);
            const saveBody = polarity === 'light'
              ? { lightTheme: item.id, ...(curApp === 'light' ? { activeTheme: item.id } : {}) }
              : { darkTheme: item.id, ...(curApp === 'dark' ? { activeTheme: item.id } : {}) };
            persistConfig(saveBody, '/api/theme/system', {
              followSystem: true,
              lightTheme: uiState.lightTheme,
              darkTheme: uiState.darkTheme,
            });
          };
          seg.appendChild(b);
        }
        pairBox.appendChild(lbl);
        pairBox.appendChild(seg);
      };

      buildPairGroup('日间', 'data-pp-light-theme', 'light', uiState.lightTheme);
      buildPairGroup('夜间', 'data-pp-dark-theme', 'dark', uiState.darkTheme);
      pairRow.appendChild(pairName);
      pairRow.appendChild(pairBox);
      nodes.push(pairRow);
    }

    // 第 2 行：背景动效
    nodes.push(
      makeSegmentedRow(
        '背景动效',
        'data-pp-backdrop',
        [
          { value: 'off', label: '关闭' },
          { value: 'gemini', label: '双子座' },
          { value: 'aurora', label: '极光' },
          { value: 'starfield', label: '星轨' },
          { value: 'waves', label: '光波' },
        ],
        uiState.backdropMode,
        (mode) => {
          applyUiSelection({ backdropMode: mode });
          persistConfig({ backdropMode: mode }, '/api/theme/backdrop', { mode });
        }
      )
    );

    // 第 3 行：背景壁纸
    const wpRow = makeSegmentedRow(
      '背景壁纸',
      'data-pp-wallpaper',
      [
        { value: 'off', label: '关闭' },
        { value: 'image', label: '静图' },
        { value: 'video', label: '动态视频' },
      ],
      uiState.wallpaperMode,
      (mode) => {
        applyUiSelection({ wallpaperMode: mode });
        persistConfig(
          { wallpaperMode: mode, wallpaperPack: uiState.wallpaperPack },
          '/api/theme/wallpaper',
          { mode, pack: uiState.wallpaperPack }
        );
      }
    );
    const wpSeg = wpRow.querySelector('.pp-seg');
    if (wpSeg) {
      const localBtn = markUi(document.createElement('button'));
      localBtn.type = 'button';
      localBtn.className = 'pp-seg-btn';
      localBtn.setAttribute('data-pp-wallpaper', 'custom');
      localBtn.setAttribute('data-active', String(uiState.wallpaperMode === 'custom'));
      localBtn.textContent = '本地文件';
      const fileInput = markUi(document.createElement('input'));
      fileInput.type = 'file';
      fileInput.accept = 'image/*,video/mp4,video/webm';
      fileInput.style.display = 'none';
      fileInput.onchange = () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        if (window.__POLYPRISM_WALLPAPER__ && typeof window.__POLYPRISM_WALLPAPER__.setCustomFile === 'function') {
          window.__POLYPRISM_WALLPAPER__.setCustomFile(file);
        }
        applyUiSelection({ wallpaperMode: 'custom' });
      };
      localBtn.onclick = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (typeof fileInput.click === 'function') fileInput.click();
      };
      wpSeg.appendChild(localBtn);
      wpSeg.appendChild(fileInput);
    }
    nodes.push(wpRow);

    if (uiState.wallpaperMode !== 'off') {
      const packOptions = [
        { id: 'gemini', label: '双子少女' },
        { id: 'deepseek', label: '深海弓手' },
        { id: 'claude', label: '月下持剑' },
        { id: 'codex', label: '星空塔罗' },
        { id: 'builtin', label: '内置星空' },
      ];
      const hasPackInventory = Array.isArray(uiState.availablePacks) && uiState.availablePacks.length > 0;
      const packReadyMap = {};
      for (const p of uiState.availablePacks || []) {
        packReadyMap[p.id] = uiState.wallpaperMode === 'video'
          ? Boolean(p.readyLoop)
          : uiState.wallpaperMode === 'image'
            ? Boolean(p.readyPreview)
            : Boolean(p.readyPreview || p.readyLoop || p.readyIntro);
      }
      nodes.push(
        makeSegmentedRow(
          '壁纸素材',
          'data-pp-pack',
          packOptions.map((p) => {
            const ready = !hasPackInventory || Boolean(packReadyMap[p.id]);
            return {
              value: p.id,
              label: p.label,
              disabled: !ready,
              title: ready ? p.label : '未下载，请运行: node install.mjs media fetch ' + p.id,
            };
          }),
          uiState.wallpaperPack,
          (packId) => {
            applyUiSelection({ wallpaperPack: packId });
            persistConfig(
              { wallpaperPack: packId, wallpaperMode: uiState.wallpaperMode },
              '/api/theme/wallpaper',
              { pack: packId, mode: uiState.wallpaperMode }
            );
          }
        )
      );

      const tuneRow = document.createElement('div');
      tuneRow.className = 'pp-set-row';
      const tuneName = document.createElement('span');
      tuneName.className = 'pp-set-row-name';
      tuneName.textContent = '画面调节';

      const sliders = document.createElement('div');
      sliders.className = 'pp-sliders';

      const opWrap = document.createElement('label');
      opWrap.className = 'pp-slider-item';
      const opTxt = document.createElement('span');
      opTxt.textContent = '透明度 ' + Math.round(uiState.wallpaperOpacity * 100) + '%';
      const opInput = markUi(document.createElement('input'));
      opInput.type = 'range';
      opInput.min = '0.10';
      opInput.max = '1';
      opInput.step = '0.05';
      opInput.value = String(uiState.wallpaperOpacity);
      opInput.setAttribute('data-pp-wp-opacity', 'true');
      opInput.oninput = () => {
        const val = Number(opInput.value);
        uiState.wallpaperOpacity = val;
        opTxt.textContent = '透明度 ' + Math.round(val * 100) + '%';
        if (window.__POLYPRISM_WALLPAPER__ && typeof window.__POLYPRISM_WALLPAPER__.update === 'function') {
          window.__POLYPRISM_WALLPAPER__.update({ opacity: val });
        }
      };
      opInput.onchange = () => {
        persistConfig(
          { wallpaperMode: uiState.wallpaperMode, wallpaperOpacity: Number(opInput.value), wallpaperBlur: uiState.wallpaperBlur, wallpaperScrim: uiState.wallpaperScrim },
          '/api/theme/wallpaper',
          { mode: uiState.wallpaperMode, opacity: Number(opInput.value), blur: uiState.wallpaperBlur, scrim: uiState.wallpaperScrim }
        );
      };
      opWrap.appendChild(opTxt);
      opWrap.appendChild(opInput);

      const blurWrap = document.createElement('label');
      blurWrap.className = 'pp-slider-item';
      const blurTxt = document.createElement('span');
      blurTxt.textContent = '模糊 ' + uiState.wallpaperBlur + 'px';
      const blurInput = markUi(document.createElement('input'));
      blurInput.type = 'range';
      blurInput.min = '0';
      blurInput.max = '16';
      blurInput.step = '1';
      blurInput.value = String(uiState.wallpaperBlur);
      blurInput.setAttribute('data-pp-wp-blur', 'true');
      blurInput.oninput = () => {
        const val = Number(blurInput.value);
        uiState.wallpaperBlur = val;
        blurTxt.textContent = '模糊 ' + val + 'px';
        if (window.__POLYPRISM_WALLPAPER__ && typeof window.__POLYPRISM_WALLPAPER__.update === 'function') {
          window.__POLYPRISM_WALLPAPER__.update({ blur: val });
        }
      };
      blurInput.onchange = () => {
        persistConfig(
          { wallpaperMode: uiState.wallpaperMode, wallpaperOpacity: uiState.wallpaperOpacity, wallpaperBlur: Number(blurInput.value), wallpaperScrim: uiState.wallpaperScrim },
          '/api/theme/wallpaper',
          { mode: uiState.wallpaperMode, opacity: uiState.wallpaperOpacity, blur: Number(blurInput.value), scrim: uiState.wallpaperScrim }
        );
      };
      blurWrap.appendChild(blurTxt);
      blurWrap.appendChild(blurInput);

      const scrimWrap = document.createElement('label');
      scrimWrap.className = 'pp-slider-item';
      const scrimTxt = document.createElement('span');
      scrimTxt.textContent = '底罩 ' + Math.round((uiState.wallpaperScrim || 0) * 100) + '%';
      const scrimInput = markUi(document.createElement('input'));
      scrimInput.type = 'range';
      scrimInput.min = '0';
      scrimInput.max = '0.85';
      scrimInput.step = '0.05';
      scrimInput.value = String(uiState.wallpaperScrim || 0);
      scrimInput.setAttribute('data-pp-wp-scrim', 'true');
      scrimInput.oninput = () => {
        const val = Number(scrimInput.value);
        uiState.wallpaperScrim = val;
        scrimTxt.textContent = '底罩 ' + Math.round(val * 100) + '%';
        if (window.__POLYPRISM_WALLPAPER__ && typeof window.__POLYPRISM_WALLPAPER__.update === 'function') {
          window.__POLYPRISM_WALLPAPER__.update({ scrim: val });
        }
      };
      scrimInput.onchange = () => {
        persistConfig(
          { wallpaperMode: uiState.wallpaperMode, wallpaperOpacity: uiState.wallpaperOpacity, wallpaperBlur: uiState.wallpaperBlur, wallpaperScrim: Number(scrimInput.value) },
          '/api/theme/wallpaper',
          { mode: uiState.wallpaperMode, opacity: uiState.wallpaperOpacity, blur: uiState.wallpaperBlur, scrim: Number(scrimInput.value) }
        );
      };
      scrimWrap.appendChild(scrimTxt);
      scrimWrap.appendChild(scrimInput);

      sliders.appendChild(opWrap);
      sliders.appendChild(blurWrap);
      sliders.appendChild(scrimWrap);
      tuneRow.appendChild(tuneName);
      tuneRow.appendChild(sliders);
      nodes.push(tuneRow);
    }

    // 第 4 行：开屏动画
    const bootRow = makeSegmentedRow(
      '开屏动画',
      'data-pp-boot',
      [
        { value: 'on', label: '开启' },
        { value: 'off', label: '关闭' },
      ],
      uiState.bootEnabled ? 'on' : 'off',
      (val) => {
        const enabled = val === 'on';
        applyUiSelection({ bootEnabled: enabled });
        persistConfig(
          { bootEnabled: enabled, wallpaperPack: uiState.wallpaperPack },
          '/api/theme/boot',
          { enabled, pack: uiState.wallpaperPack }
        );
      }
    );
    const bootSeg = bootRow.querySelector('.pp-seg');
    if (bootSeg) {
      const replayBtn = markUi(document.createElement('button'));
      replayBtn.type = 'button';
      replayBtn.className = 'pp-seg-btn';
      replayBtn.setAttribute('data-pp-boot-replay', 'true');
      replayBtn.textContent = '重播';
      replayBtn.onclick = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (window.__POLYPRISM_BOOT__ && typeof window.__POLYPRISM_BOOT__.replay === 'function') {
          window.__POLYPRISM_BOOT__.replay();
        }
        notifyStudio('/api/theme/boot', { replay: true, pack: uiState.wallpaperPack });
      };
      bootSeg.appendChild(replayBtn);
    }
    nodes.push(bootRow);

    // 第 5 行：界面语言
    nodes.push(
      makeSegmentedRow(
        '界面语言',
        'data-pp-locale',
        [
          { value: 'zh-CN', label: '中文' },
          { value: 'en', label: 'English' },
        ],
        uiState.locale,
        (loc) => {
          applyUiSelection({ locale: loc });
          persistConfig({ locale: loc }, '/api/theme/locale', { locale: loc });
        }
      )
    );

    if (typeof container.replaceChildren === 'function') {
      container.replaceChildren(...nodes);
    } else {
      while (container.firstChild) container.removeChild(container.firstChild);
      for (const n of nodes) container.appendChild(n);
    }
  };

  const syncAllSettingsCards = () => {
    for (const card of Array.from(document.querySelectorAll('[data-polyprism-settings-card="true"]'))) {
      populateSettingsCard(card);
    }
  };

  // 4. Identify Antigravity native System/Light/Dark toggle group inside Appearance
  const isNativeThemeToggleGroup = (group) => {
    if (!group || group.nodeType !== 1) return false;
    const btns = Array.from(group.children || []).filter(
      (ch) => ch && ch.tagName === 'BUTTON' && ch.getAttribute('data-polyprism-ui') !== 'true'
    );
    if (btns.length !== 3) return false;
    const classify = (btn) => {
      const aria = String(btn.getAttribute('aria-label') || '').trim().toLowerCase();
      const pathEl = btn.querySelector ? btn.querySelector('svg path') : null;
      const d = pathEl ? String(pathEl.getAttribute('d') || '') : '';
      if (d.startsWith('M263.85-140') || /^(system|跟随系统|原版配色|original theme)$/.test(aria)) return 'system';
      if (d.startsWith('M565-395') || /^(light|浅色|浅色主题)$/.test(aria)) return 'light';
      if (d.startsWith('M481.15-140') || /^(dark|深色|深色主题)$/.test(aria)) return 'dark';
      return null;
    };
    return classify(btns[0]) === 'system' && classify(btns[1]) === 'light' && classify(btns[2]) === 'dark';
  };

  // 5. Mount Polyprism controls strictly inside Settings -> Appearance
  const mountSettingsCard = () => {
    const groups = Array.from(document.querySelectorAll('[data-slot="toggle-group"]'));
    for (const group of groups) {
      if (group.closest && group.closest('[data-polyprism-ui="true"]')) continue;
      if (!isNativeThemeToggleGroup(group)) continue;

      const hostCard =
        (group.closest && group.closest('.agy-card')) ||
        group.parentElement?.parentElement?.parentElement ||
        group.parentElement?.parentElement;
      if (!hostCard) continue;
      if (hostCard.querySelector('[data-polyprism-settings-card="true"]')) continue;

      const section = markUi(document.createElement('div'));
      section.setAttribute('data-polyprism-settings-card', 'true');
      populateSettingsCard(section);
      hostCard.appendChild(section);
    }

    const modals = Array.from(document.querySelectorAll('.settings-modal-container, [role="dialog"]'));
    for (const modal of modals) {
      if (modal.getAttribute('data-polyprism-ui') === 'true') continue;
      if (modal.querySelector('[data-polyprism-settings-card="true"]')) continue;

      const headings = Array.from(modal.querySelectorAll('h1, h2, h3, h4, span, div, label'));
      const anchor = headings.find((el) => {
        if (el.closest && el.closest('[data-polyprism-ui="true"]')) return false;
        const txt = (el.textContent || '').trim();
        return /^(Appearance|外观|外观设置)$/i.test(txt);
      });

      if (anchor) {
        const section = markUi(document.createElement('div'));
        section.setAttribute('data-polyprism-settings-card', 'true');
        populateSettingsCard(section);
        const targetContainer = anchor.parentElement || modal;
        targetContainer.insertBefore(section, anchor.nextSibling);
      }
    }
  };

  window.__POLYPRISM_ON_NATIVE_APPEARANCE__ = (appearance) => {
    if (!uiState.followSystem || uiState.themeId === 'native') return false;
    const nextTheme = resolvePairedTheme(appearance);
    applyUiSelection({ themeId: nextTheme, persist: true });
    persistConfig(
      { activeTheme: nextTheme, followSystem: true, lightTheme: uiState.lightTheme, darkTheme: uiState.darkTheme },
      '/api/theme/use',
      { themeId: nextTheme }
    );
    return true;
  };

  if (typeof window.__POLYPRISM_MQL_CLEANUP__ === 'function') {
    try { window.__POLYPRISM_MQL_CLEANUP__(); } catch {}
    window.__POLYPRISM_MQL_CLEANUP__ = null;
  }
  try {
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      if (mql && typeof mql.addEventListener === 'function') {
        const onMqlChange = (ev) => {
          if (typeof window.__POLYPRISM_ON_NATIVE_APPEARANCE__ === 'function') {
            window.__POLYPRISM_ON_NATIVE_APPEARANCE__(ev.matches ? 'dark' : 'light');
          }
        };
        mql.addEventListener('change', onMqlChange);
        window.__POLYPRISM_MQL_CLEANUP__ = () => mql.removeEventListener('change', onMqlChange);
      }
    }
  } catch {}

  ensureUiStyles();
  mountSettingsCard();

  let scanQueued = false;
  const scheduleScan = () => {
    if (scanQueued) return;
    scanQueued = true;
    const run = () => {
      scanQueued = false;
      mountSettingsCard();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  };

  if (window.__POLYPRISM_UI_OBSERVER__) {
    try { window.__POLYPRISM_UI_OBSERVER__.disconnect(); } catch {}
    window.__POLYPRISM_UI_OBSERVER__ = null;
  }

  if (typeof MutationObserver !== 'undefined') {
    const uiObs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.target && m.target.closest && m.target.closest('[data-polyprism-ui="true"]')) continue;
        scheduleScan();
        break;
      }
    });
    const observeTarget = document.body || document.documentElement;
    if (observeTarget) {
      uiObs.observe(observeTarget, { childList: true, subtree: true });
    }
    window.__POLYPRISM_UI_OBSERVER__ = uiObs;
  }

  window.__POLYPRISM_UI_CLEANUP__ = () => {
    if (window.__POLYPRISM_UI_OBSERVER__) {
      try { window.__POLYPRISM_UI_OBSERVER__.disconnect(); } catch {}
      window.__POLYPRISM_UI_OBSERVER__ = null;
    }
    if (typeof window.__POLYPRISM_MQL_CLEANUP__ === 'function') {
      try { window.__POLYPRISM_MQL_CLEANUP__(); } catch {}
      window.__POLYPRISM_MQL_CLEANUP__ = null;
    }
    delete window.__POLYPRISM_ON_NATIVE_APPEARANCE__;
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
    let removed = 0;
    for (const node of Array.from(document.querySelectorAll('[data-polyprism-ui="true"]'))) {
      node.remove();
      removed++;
    }
    delete window.__POLYPRISM_UI_STATE__;
    return removed;
  };
})();`;
}
