/**
 * Full lifecycle orchestrator: install, theme use/motion/optical/import, verify, relaunch, upgrade, rollback, uninstall.
 * @module cli/lifecycle
 */

import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  BACKDROP_MODES,
  buildBackdropRuntimeScript,
  normalizeBackdropMode,
  resolveConfigBackdropMode,
} from '../core/backdrop.mjs';
import {
  BEAM_MODES,
  buildBeamRuntimeScript,
  normalizeBeamMode,
  resolveConfigBeamMode,
} from '../core/beam-runtime.mjs';
import { buildBootRuntimeScript, clampBootVolume } from '../core/boot-runtime.mjs';
import { CdpSession, listTargets } from '../core/cdp.mjs';
import { compileTheme } from '../core/compiler.mjs';
import { stopDaemon } from '../core/daemon.mjs';
import { buildHomeRuntimeScript } from '../core/home-runtime.mjs';
import {
  buildI18nRuntimeScript,
  loadHostI18nDictionary,
  normalizeLocale,
} from '../core/i18n-runtime.mjs';
import {
  inspectHostPlugin,
  removeHostPlugin,
  resolveHostPluginsDir,
  syncHostPlugin,
} from '../core/host-plugin.mjs';
import { injectThemeToSession, removeFromSession, verifySession } from '../core/injector.mjs';
import { MARKER_END, MARKER_START } from '../core/markers.mjs';
import {
  MEDIA_PACK_IDS,
  buildPackMediaUrls,
  listMediaPacks,
  normalizeMediaPack,
} from '../core/media-packs.mjs';
import { ensureMediaServerRunning, getMediaServerStatus, stopMediaServer } from '../core/media-server.mjs';
import { MOTION_LEVELS, normalizeMotionLevel, resolveConfigMotionLevel } from '../core/motion.mjs';
import { OPTICAL_MODES, normalizeOpticalMode, resolveConfigOpticalMode } from '../core/optical.mjs';
import { auditThemeContrast, validateTheme } from '../core/schema.mjs';
import {
  clearCustomCss,
  createSnapshot,
  ensureUserDirs,
  getUserPaths,
  listSnapshots,
  loadConfig,
  purgeUserState,
  restoreSnapshot,
  saveConfig,
  syncCustomCss,
} from '../core/state.mjs';
import { loadAllThemes, loadThemeById } from '../core/themes.mjs';
import { buildInAppUiScript, buildThemeCatalog } from '../core/ui-runtime.mjs';
import {
  WALLPAPER_MODES,
  buildWallpaperRuntimeScript,
  clampWallpaperBlur,
  clampWallpaperOpacity,
  clampWallpaperScrim,
  loadWallpaperMediaPayload,
  normalizeWallpaperMode,
  resolveConfigWallpaper,
} from '../core/wallpaper-runtime.mjs';
import { antigravityAdapter } from '../hosts/antigravity/adapter.mjs';
import {
  patchHostLaunchers,
  restoreHostLaunchers,
  verifyHostLauncherBackups,
} from '../hosts/antigravity/launcher.mjs';

const execFileAsync = promisify(execFile);
const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Load, validate (schema + WCAG AA), and compile a theme for the target host adapter.
 * @param {{
 *   themeId: string,
 *   safeMode?: boolean,
 *   motionLevel?: 'off' | 'subtle' | 'expressive',
 *   opticalMode?: 'prism' | 'solid',
 *   rootDir?: string,
 *   userDir?: string,
 *   adapter?: import('../core/types.mjs').HostAdapter
 * }} options
 */
async function compileValidatedTheme({
  themeId,
  safeMode = false,
  motionLevel = 'subtle',
  opticalMode = 'prism',
  backdropMode = 'gemini',
  rootDir = DEFAULT_ROOT_DIR,
  userDir,
  adapter = antigravityAdapter,
}) {
  const { theme } = await loadThemeById(themeId, { rootDir, userDir });
  const schemaRes = validateTheme(theme);
  if (!schemaRes.ok) {
    throw new Error(`Invalid theme "${themeId}": ${schemaRes.errors.join(' ')}`);
  }
  const wcag = auditThemeContrast(theme);
  if (!wcag.ok) {
    const failed = wcag.checks
      .filter((c) => !c.pass)
      .map((c) => `${c.pair} (${c.ratio}:1 < ${c.threshold}:1)`)
      .join(', ');
    throw new Error(`Theme "${themeId}" failed WCAG 2.1 AA contrast: ${failed}`);
  }

  const tokenMap = await adapter.loadTokenMap();
  const patchesCss = await adapter.loadPatchesCss();
  const compiled = compileTheme({
    theme,
    tokenMap,
    patchesCss,
    safeMode,
    motionLevel,
    opticalMode,
    backdropMode,
  });
  return { theme, wcag, compiled, tokenMap, patchesCss };
}

/**
 * Build runtime extras (Settings Appearance card, dynamic Backdrop canvas, Composer Beam, Wallpaper & Home Studio).
 */
async function buildRuntimeExtras({
  theme,
  opticalMode,
  backdropMode,
  beamMode,
  motionLevel,
  wallpaper,
  bootEnabled = false,
  bootVolume = 0.8,
  allowMediaServer = true,
  homeEnhance = true,
  locale = 'zh-CN',
  followSystem = false,
  lightTheme = 'mist',
  darkTheme = 'nebula',
  safeMode = false,
  rootDir = DEFAULT_ROOT_DIR,
  userDir,
  adapter = antigravityAdapter,
}) {
  if (safeMode) {
    return {
      inAppUiScript: '',
      backdropScript: '',
      beamScript: '',
      wallpaperScript: '',
      homeScript: '',
      bootScript: '',
      i18nScript: '',
    };
  }

  const normalizedLocale = normalizeLocale(locale);

  const wp = wallpaper ?? { mode: 'off', pack: 'starwind', customPath: null, opacity: 0.72, blur: 0, scrim: 0 };
  const packs = await listMediaPacks({ userDir, rootDir });
  const needsMediaServer =
    allowMediaServer &&
    ((wp.mode !== 'off' && (wp.pack !== 'starwind' || wp.mode === 'video' || wp.mode === 'custom')) ||
      Boolean(bootEnabled));

  let mediaBaseUrl = null;
  if (allowMediaServer) {
    const existingMedia = await getMediaServerStatus(userDir, { fallbackStudio: false });
    if (existingMedia.running && existingMedia.url) {
      mediaBaseUrl = existingMedia.url;
    } else if (needsMediaServer) {
      const srv = await ensureMediaServerRunning({ userDir, rootDir });
      if (srv.running && srv.url) {
        mediaBaseUrl = srv.url;
      }
    }
  }
  const packMedia = buildPackMediaUrls(packs, mediaBaseUrl);
  const activePackMeta = packMedia[wp.pack] || {};

  let inAppUiScript = '';
  const items = await loadAllThemes({ rootDir, userDir });
  const validThemes = items
    .map((i) => i.theme)
    .filter((t) => validateTheme(t).ok && auditThemeContrast(t).ok);
  if (validThemes.length > 0) {
    const [tokenMap, patchesCss] = await Promise.all([
      adapter.loadTokenMap(),
      adapter.loadPatchesCss(),
    ]);
    const catalog = buildThemeCatalog({ themes: validThemes, tokenMap, patchesCss });
    inAppUiScript = buildInAppUiScript({
      catalog,
      activeThemeId: theme.id,
      opticalMode,
      backdropMode,
      beamMode,
      motionLevel,
      wallpaperMode: wp.mode,
      wallpaperPack: wp.pack,
      availablePacks: packs.map((p) => ({
        id: p.id,
        name: p.name,
        readyPreview: p.readyPreview,
        readyLoop: p.readyLoop,
        readyIntro: p.readyIntro,
      })),
      packMedia,
      wallpaperOpacity: wp.opacity,
      wallpaperBlur: wp.blur,
      wallpaperScrim: wp.scrim,
      bootEnabled: Boolean(bootEnabled),
      bootVolume: clampBootVolume(bootVolume),
      homeEnhance,
      locale: normalizedLocale,
      followSystem: Boolean(followSystem),
      lightTheme: typeof lightTheme === 'string' && lightTheme ? lightTheme : 'mist',
      darkTheme: typeof darkTheme === 'string' && darkTheme ? darkTheme : 'nebula',
      apiUrl: mediaBaseUrl || undefined,
    });
  }

  const backdropScript = buildBackdropRuntimeScript({
    appearance: theme.appearance,
    backdropMode,
    accentColor: theme.palette.accent.primary,
    baseColor: theme.palette.surface.base,
  });

  const beamScript = buildBeamRuntimeScript({
    beamMode,
    appearance: theme.appearance,
    themeId: theme.id,
    accentColor: theme.palette.accent.primary,
  });

  const mediaPayload = mediaBaseUrl
    ? { builtInImage: null, builtInVideo: null, customMedia: null }
    : await loadWallpaperMediaPayload({
        mode: wp.mode,
        customPath: wp.customPath,
        rootDir,
      });
  const wallpaperScript = buildWallpaperRuntimeScript({
    mode: wp.mode,
    pack: wp.pack,
    opacity: wp.opacity,
    blur: wp.blur,
    scrim: wp.scrim,
    appearance: theme.appearance,
    packMedia,
    customMediaUrl: mediaBaseUrl && wp.customPath ? `${mediaBaseUrl}/media/custom` : null,
    ...mediaPayload,
  });

  const homeScript = buildHomeRuntimeScript({
    enabled: homeEnhance,
    themeName: theme.name,
    backdropMode,
    wallpaperMode: wp.mode,
  });

  const bootScript = buildBootRuntimeScript({
    enabled: Boolean(bootEnabled),
    packId: wp.pack,
    introUrl: activePackMeta.introUrl || null,
    volume: clampBootVolume(bootVolume),
    fadeStartSeconds: activePackMeta.fadeStartSeconds,
    fadeDurationSeconds: activePackMeta.fadeDurationSeconds,
    autoPlay: true,
  });

  const dict = await loadHostI18nDictionary({
    hostDir: join(resolve(rootDir), 'hosts', adapter.id),
    userDir,
  });
  const i18nScript = buildI18nRuntimeScript({ locale: normalizedLocale, dict });

  return { inAppUiScript, backdropScript, beamScript, wallpaperScript, homeScript, bootScript, i18nScript };
}

/**
 * Inject compiled theme and runtime extras to all matching live CDP sessions.
 */
async function injectCompiledLive({
  theme,
  compiled,
  beamMode = 'always',
  wallpaper,
  bootEnabled,
  bootVolume,
  homeEnhance,
  locale,
  followSystem,
  lightTheme,
  darkTheme,
  safeMode = false,
  yieldOnNativeAppearanceChange = true,
  rootDir = DEFAULT_ROOT_DIR,
  userDir,
  adapter = antigravityAdapter,
}) {
  let effectiveWp = wallpaper;
  let effectiveHome = homeEnhance;
  let effectiveBoot = bootEnabled;
  let effectiveBootVol = bootVolume;
  let effectiveLocale = locale;
  let effectiveFollowSystem = followSystem;
  let effectiveLightTheme = lightTheme;
  let effectiveDarkTheme = darkTheme;
  if (
    effectiveWp === undefined ||
    effectiveHome === undefined ||
    effectiveBoot === undefined ||
    effectiveBootVol === undefined ||
    effectiveLocale === undefined ||
    effectiveFollowSystem === undefined ||
    effectiveLightTheme === undefined ||
    effectiveDarkTheme === undefined
  ) {
    const { config: cur } = await loadConfig(userDir);
    if (effectiveWp === undefined) effectiveWp = resolveConfigWallpaper(cur);
    if (effectiveHome === undefined) effectiveHome = cur.homeEnhance !== false;
    if (effectiveBoot === undefined) effectiveBoot = Boolean(cur.bootEnabled);
    if (effectiveBootVol === undefined) effectiveBootVol = clampBootVolume(cur.bootVolume ?? 0.8);
    if (effectiveLocale === undefined) effectiveLocale = normalizeLocale(cur.locale);
    if (effectiveFollowSystem === undefined) effectiveFollowSystem = Boolean(cur.followSystem);
    if (effectiveLightTheme === undefined) effectiveLightTheme = cur.lightTheme || 'mist';
    if (effectiveDarkTheme === undefined) effectiveDarkTheme = cur.darkTheme || 'nebula';
  }

  const extras = await buildRuntimeExtras({
    theme,
    opticalMode: compiled.stats.opticalMode,
    backdropMode: compiled.stats.backdropMode,
    beamMode,
    motionLevel: compiled.stats.motionLevel,
    wallpaper: effectiveWp,
    bootEnabled: effectiveBoot,
    bootVolume: effectiveBootVol,
    allowMediaServer: true,
    homeEnhance: effectiveHome,
    locale: effectiveLocale,
    followSystem: effectiveFollowSystem,
    lightTheme: effectiveLightTheme,
    darkTheme: effectiveDarkTheme,
    safeMode,
    rootDir,
    userDir,
    adapter,
  });
  return withLiveSessions(adapter, (session) =>
    injectThemeToSession(session, compiled, {
      yieldOnNativeAppearanceChange,
      ...extras,
    })
  );
}

/**
 * Execute an operation across all live CDP page targets matched by `adapter`.
 * @template T
 * @param {import('../core/types.mjs').HostAdapter} adapter
 * @param {(session: CdpSession, target: import('../core/types.mjs').CdpTarget) => Promise<T>} fn
 */
async function withLiveSessions(adapter, fn) {
  const env = await adapter.detectEnvironment();
  if (!env.cdpEndpoint.ok || !env.cdpEndpoint.port) {
    return {
      available: false,
      reason: env.cdpEndpoint.reason ?? 'missing_opt_in_flag',
      targets: [],
    };
  }

  let allTargets;
  try {
    allTargets = await listTargets(env.cdpEndpoint.port);
  } catch (err) {
    return {
      available: false,
      reason: err instanceof Error ? err.message : String(err),
      targets: [],
    };
  }

  const pageTargets = adapter.filterTargets(allTargets);
  if (pageTargets.length === 0) {
    return {
      available: false,
      reason: 'no_matching_page_targets',
      targets: [],
    };
  }

  const results = [];
  for (const target of pageTargets) {
    const session = new CdpSession(/** @type {string} */ (target.webSocketDebuggerUrl));
    try {
      await session.connect({ timeoutMs: 5000 });
      const result = await fn(session, target);
      results.push({
        targetId: target.id,
        title: target.title,
        url: target.url,
        ok: true,
        result,
      });
    } catch (err) {
      results.push({
        targetId: target.id,
        title: target.title,
        url: target.url,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      await session.close();
    }
  }

  return {
    available: true,
    reason: 'ok',
    targets: results,
  };
}

/**
 * Resolve target plugins directory while isolating test runs that override `userDir`.
 * @param {{ pluginsRoot?: string | null, userDir?: string, noPlugin?: boolean }} opts
 * @returns {string | null}
 */
function resolveEffectivePluginsRoot({ pluginsRoot, userDir, noPlugin = false }) {
  if (noPlugin) return null;
  if (pluginsRoot !== undefined) return pluginsRoot;
  return userDir ? null : resolveHostPluginsDir();
}

/**
 * Install Polyprism: validate/compile theme, write user config & custom.css,
 * deploy Antigravity workbench plugin bundle, optionally configure host launchers, and live-inject over CDP if reachable.
 */
export async function runInstall({
  themeId = 'nebula',
  safeMode = false,
  motionLevel = 'subtle',
  opticalMode = 'prism',
  backdropMode = 'gemini',
  beamMode = 'always',
  wallpaperMode = 'off',
  wallpaperPack = 'starwind',
  wallpaperCustomPath = null,
  wallpaperOpacity = 0.72,
  wallpaperBlur = 0,
  wallpaperScrim = 0,
  bootEnabled = false,
  bootVolume = 0.8,
  homeEnhance = true,
  locale = 'zh-CN',
  noLauncher = false,
  includeIde = false,
  noPlugin = false,
  noInject = false,
  dryRun = false,
  pluginsRoot,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const paths = getUserPaths(resolvedUserDir);
  const normalizedMotion = normalizeMotionLevel(motionLevel);
  const normalizedOptical = normalizeOpticalMode(opticalMode);
  const normalizedBackdrop = normalizeBackdropMode(backdropMode);
  const normalizedBeam = normalizeBeamMode(beamMode);
  const normalizedWpMode = normalizeWallpaperMode(wallpaperMode);
  const normalizedWpPack = normalizeMediaPack(wallpaperPack);
  const clampedOpacity = clampWallpaperOpacity(wallpaperOpacity);
  const clampedBlur = clampWallpaperBlur(wallpaperBlur);
  const clampedScrim = clampWallpaperScrim(wallpaperScrim);
  const effectiveBoot = Boolean(bootEnabled);
  const clampedBootVol = clampBootVolume(bootVolume);
  const effectiveHome = Boolean(homeEnhance);
  const normalizedLocale = normalizeLocale(locale);

  const { theme, compiled, wcag } = await compileValidatedTheme({
    themeId,
    safeMode,
    motionLevel: normalizedMotion,
    opticalMode: normalizedOptical,
    backdropMode: normalizedBackdrop,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  let configResult = null;
  let cssResult = null;
  if (!dryRun) {
    await ensureUserDirs(resolvedUserDir);
    configResult = await saveConfig(resolvedUserDir, {
      host: adapter.id,
      activeTheme: compiled.themeId,
      safeMode,
      motionEnabled: normalizedMotion !== 'off',
      motionLevel: normalizedMotion,
      opticalMode: normalizedOptical,
      backdropMode: normalizedBackdrop,
      beamMode: normalizedBeam,
      wallpaperMode: normalizedWpMode,
      wallpaperPack: normalizedWpPack,
      wallpaperCustomPath: wallpaperCustomPath || null,
      wallpaperOpacity: clampedOpacity,
      wallpaperBlur: clampedBlur,
      wallpaperScrim: clampedScrim,
      bootEnabled: effectiveBoot,
      bootVolume: clampedBootVol,
      homeEnhance: effectiveHome,
      locale: normalizedLocale,
    });
    cssResult = await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let launcherReport = { skipped: true, results: [] };
  if (!noLauncher) {
    const env = await adapter.detectEnvironment();
    const patched = await patchHostLaunchers({
      env,
      backupDir: paths.shortcutsBackupDir,
      includeIde,
      dryRun,
    });
    launcherReport = { skipped: false, ...patched };
  }

  const effectivePluginsRoot = resolveEffectivePluginsRoot({ pluginsRoot, userDir, noPlugin });
  const hostPlugin = effectivePluginsRoot
    ? await syncHostPlugin({
        rootDir,
        userDir: resolvedUserDir,
        pluginsRoot: effectivePluginsRoot,
        dryRun,
      })
    : { skipped: true };

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'pending_relaunch';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode: normalizedBeam,
      wallpaper: {
        mode: normalizedWpMode,
        pack: normalizedWpPack,
        customPath: wallpaperCustomPath || null,
        opacity: clampedOpacity,
        blur: clampedBlur,
        scrim: clampedScrim,
      },
      bootEnabled: effectiveBoot,
      bootVolume: clampedBootVol,
      homeEnhance: effectiveHome,
      safeMode,
      yieldOnNativeAppearanceChange: true,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    } else if (cdpRes.available) {
      injectionStatus = 'injection_failed';
    }
  }

  return {
    ok: true,
    dryRun,
    themeId: compiled.themeId,
    appearance: compiled.appearance,
    safeMode,
    motionLevel: compiled.stats.motionLevel,
    opticalMode: compiled.stats.opticalMode,
    backdropMode: compiled.stats.backdropMode,
    beamMode: normalizedBeam,
    wallpaperMode: normalizedWpMode,
    wallpaperOpacity: clampedOpacity,
    wallpaperBlur: clampedBlur,
    homeEnhance: effectiveHome,
    wcagPass: wcag.ok,
    configPath: configResult?.configPath ?? paths.configPath,
    customCssPath: cssResult?.customCssPath ?? paths.customCssPath,
    launcher: launcherReport,
    hostPlugin,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Switch the active theme (`theme use <id>`), updating config, `custom.css`, and live CDP sessions.
 */
export async function runThemeUse({
  themeId,
  safeMode,
  opticalMode,
  backdropMode,
  beamMode,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  if (!themeId) {
    throw new Error('Theme ID is required.');
  }
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const nextSafeMode = typeof safeMode === 'boolean' ? safeMode : Boolean(current.safeMode);
  const motionLevel = resolveConfigMotionLevel(current);
  const nextOpticalMode = opticalMode
    ? normalizeOpticalMode(opticalMode)
    : resolveConfigOpticalMode(current);
  const nextBackdropMode = backdropMode
    ? normalizeBackdropMode(backdropMode)
    : resolveConfigBackdropMode(current);
  const nextBeamMode = beamMode
    ? normalizeBeamMode(beamMode)
    : resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId,
    safeMode: nextSafeMode,
    motionLevel,
    opticalMode: nextOpticalMode,
    backdropMode: nextBackdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, {
      activeTheme: compiled.themeId,
      safeMode: nextSafeMode,
      opticalMode: nextOpticalMode,
      backdropMode: nextBackdropMode,
      beamMode: nextBeamMode,
    });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode: nextBeamMode,
      safeMode: nextSafeMode,
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    appearance: compiled.appearance,
    safeMode: nextSafeMode,
    motionLevel: compiled.stats.motionLevel,
    opticalMode: compiled.stats.opticalMode,
    backdropMode: compiled.stats.backdropMode,
    beamMode: nextBeamMode,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Update motion intensity (`off` | `subtle` | `expressive`), recompile active theme, and hot-reload CDP.
 */
export async function runThemeMotion({
  level,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  if (!MOTION_LEVELS.includes(/** @type {any} */ (level))) {
    throw new Error(`Invalid motion level "${level}". Expected one of: ${MOTION_LEVELS.join(', ')}`);
  }
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const activeTheme = current.activeTheme || 'nebula';
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel: /** @type {'off' | 'subtle' | 'expressive'} */ (level),
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, {
      motionLevel: level,
      motionEnabled: level !== 'off',
    });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    motionLevel: compiled.stats.motionLevel,
    opticalMode: compiled.stats.opticalMode,
    backdropMode: compiled.stats.backdropMode,
    beamMode,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Update optical material mode (`prism` | `solid`), recompile active theme, and hot-reload CDP.
 */
export async function runThemeOptical({
  mode,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  if (!OPTICAL_MODES.includes(/** @type {any} */ (mode))) {
    throw new Error(`Invalid optical mode "${mode}". Expected one of: ${OPTICAL_MODES.join(', ')}`);
  }
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode: /** @type {'prism' | 'solid'} */ (mode),
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, { opticalMode: mode });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    opticalMode: compiled.stats.opticalMode,
    backdropMode: compiled.stats.backdropMode,
    motionLevel: compiled.stats.motionLevel,
    beamMode,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Update backdrop mode (`off` | `aurora` | `starfield` | `waves`), recompile active theme, and hot-reload CDP.
 */
export async function runThemeBackdrop({
  mode,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  const normalized = BACKDROP_MODES.includes(/** @type {any} */ (mode)) ? mode : null;
  if (!normalized) {
    throw new Error(`Invalid backdrop mode "${mode}". Expected one of: ${BACKDROP_MODES.join(', ')}`);
  }
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode: /** @type {'off' | 'aurora' | 'starfield' | 'waves'} */ (normalized),
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, { backdropMode: normalized });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    backdropMode: compiled.stats.backdropMode,
    opticalMode: compiled.stats.opticalMode,
    motionLevel: compiled.stats.motionLevel,
    beamMode,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Update composer border beam mode (`always` | `active` | `off`) in config and live CDP sessions.
 */
export async function runThemeBeam({
  mode,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  if (!BEAM_MODES.includes(/** @type {any} */ (mode))) {
    throw new Error(`Invalid beam mode "${mode}". Expected one of: ${BEAM_MODES.join(', ')}`);
  }
  const nextBeamMode = /** @type {'always' | 'active' | 'off'} */ (mode);
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, { beamMode: nextBeamMode });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode: nextBeamMode,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    beamMode: nextBeamMode,
    backdropMode: compiled.stats.backdropMode,
    opticalMode: compiled.stats.opticalMode,
    motionLevel: compiled.stats.motionLevel,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Update wallpaper mode (`off` | `image` | `video` | `custom`), optional local path, opacity, and blur.
 */
export async function runThemeWallpaper({
  mode,
  pack,
  filePath,
  opacity,
  blur,
  scrim,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  if (mode !== undefined && !WALLPAPER_MODES.includes(/** @type {any} */ (mode))) {
    throw new Error(`Invalid wallpaper mode "${mode}". Expected one of: ${WALLPAPER_MODES.join(', ')}`);
  }
  if (pack !== undefined && !MEDIA_PACK_IDS.includes(/** @type {any} */ (pack))) {
    throw new Error(`Invalid wallpaper pack "${pack}". Expected one of: ${MEDIA_PACK_IDS.join(', ')}`);
  }
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const curWp = resolveConfigWallpaper(current);

  const nextCustomPath = filePath !== undefined ? resolve(filePath) : curWp.customPath;
  const nextMode = mode !== undefined ? normalizeWallpaperMode(mode) : curWp.mode;
  const nextPack = pack !== undefined ? normalizeMediaPack(pack) : curWp.pack;
  const nextOpacity = opacity !== undefined ? clampWallpaperOpacity(opacity) : curWp.opacity;
  const nextBlur = blur !== undefined ? clampWallpaperBlur(blur) : curWp.blur;
  const nextScrim = scrim !== undefined ? clampWallpaperScrim(scrim) : curWp.scrim;
  if (nextMode === 'custom' && !nextCustomPath) {
    throw new Error('Custom wallpaper mode requires a valid file path (--file <path>).');
  }

  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, {
      wallpaperMode: nextMode,
      wallpaperPack: nextPack,
      wallpaperCustomPath: nextCustomPath,
      wallpaperOpacity: nextOpacity,
      wallpaperBlur: nextBlur,
      wallpaperScrim: nextScrim,
    });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      wallpaper: {
        mode: nextMode,
        pack: nextPack,
        customPath: nextCustomPath,
        opacity: nextOpacity,
        blur: nextBlur,
        scrim: nextScrim,
      },
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    wallpaperMode: nextMode,
    wallpaperPack: nextPack,
    wallpaperCustomPath: nextCustomPath,
    wallpaperOpacity: nextOpacity,
    wallpaperBlur: nextBlur,
    wallpaperScrim: nextScrim,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Configure or replay the fullscreen Boot Intro animation (`on` | `off` | `replay`).
 */
export async function runThemeBoot({
  action = 'on',
  pack,
  volume,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  const act = String(action || 'on').trim().toLowerCase();
  if (!['on', 'off', 'replay'].includes(act)) {
    throw new Error(`Invalid boot action "${action}". Expected on, off, or replay.`);
  }
  if (pack !== undefined && !MEDIA_PACK_IDS.includes(/** @type {any} */ (pack))) {
    throw new Error(`Invalid pack "${pack}". Expected one of: ${MEDIA_PACK_IDS.join(', ')}`);
  }

  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const curWp = resolveConfigWallpaper(current);
  const nextPack = pack !== undefined ? normalizeMediaPack(pack) : curWp.pack;
  const nextVolume = volume !== undefined ? clampBootVolume(volume) : clampBootVolume(current.bootVolume ?? 0.8);
  const nextBootEnabled = act === 'replay' ? (current.bootEnabled ?? true) : act === 'on';

  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    const patch = { bootVolume: nextVolume };
    if (act === 'on' || act === 'off') patch.bootEnabled = nextBootEnabled;
    if (pack !== undefined) patch.wallpaperPack = nextPack;
    await saveConfig(resolvedUserDir, patch);
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  let replayedTargets = [];
  if (!dryRun && !noInject) {
    const wpNext = { ...curWp, pack: nextPack };
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      wallpaper: wpNext,
      bootEnabled: nextBootEnabled,
      bootVolume: nextVolume,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
    if (act === 'replay' && cdpRes.available) {
      const replayRes = await withLiveSessions(adapter, (session) =>
        session.evaluate('window.__POLYPRISM_BOOT__ ? { ok: true, played: Boolean(window.__POLYPRISM_BOOT__.replay()), state: window.__POLYPRISM_BOOT__.state } : { ok: false, reason: "no_boot_controller" }')
      );
      replayedTargets = replayRes.targets;
    }
  }

  return {
    ok: true,
    dryRun,
    action: act,
    activeTheme: compiled.themeId,
    wallpaperPack: nextPack,
    bootEnabled: nextBootEnabled,
    bootVolume: nextVolume,
    injectionStatus,
    replayedTargets,
    liveTargets,
  };
}

/**
 * Enable or disable New Conversation Home Studio enhancement (`on` / `off`).
 */
export async function runThemeHome({
  enabled,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  const nextEnabled = Boolean(enabled);
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, { homeEnhance: nextEnabled });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      homeEnhance: nextEnabled,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    homeEnhance: nextEnabled,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Switch Antigravity UI localization mode (`zh-CN` | `en`), updating config and live CDP sessions.
 */
export async function runThemeLocale({
  locale = 'zh-CN',
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
}) {
  const nextLocale = normalizeLocale(locale);
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);
  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, { locale: nextLocale });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      locale: nextLocale,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    locale: nextLocale,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Configure day/night system auto-pairing (`followSystem`, `lightTheme`, `darkTheme`),
 * validating both themes, persisting config, and live-injecting if reachable.
 */
export async function runThemeSystem({
  followSystem,
  lightTheme,
  darkTheme,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { config: current } = await loadConfig(resolvedUserDir);

  const nextFollowSystem =
    followSystem !== undefined ? Boolean(followSystem) : Boolean(current.followSystem);
  const nextLightTheme =
    lightTheme !== undefined ? String(lightTheme).trim() : (current.lightTheme || 'mist');
  const nextDarkTheme =
    darkTheme !== undefined ? String(darkTheme).trim() : (current.darkTheme || 'nebula');

  const [{ theme: lt }, { theme: dt }] = await Promise.all([
    loadThemeById(nextLightTheme, { rootDir, userDir: resolvedUserDir }),
    loadThemeById(nextDarkTheme, { rootDir, userDir: resolvedUserDir }),
  ]);
  if (lt.appearance !== 'light') {
    throw new Error(`lightTheme "${nextLightTheme}" must have appearance "light" (got "${lt.appearance}").`);
  }
  if (dt.appearance !== 'dark') {
    throw new Error(`darkTheme "${nextDarkTheme}" must have appearance "dark" (got "${dt.appearance}").`);
  }

  const activeTheme = current.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(current);
  const opticalMode = resolveConfigOpticalMode(current);
  const backdropMode = resolveConfigBackdropMode(current);
  const beamMode = resolveConfigBeamMode(current);

  const { theme, compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, {
      followSystem: nextFollowSystem,
      lightTheme: nextLightTheme,
      darkTheme: nextDarkTheme,
    });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      followSystem: nextFollowSystem,
      lightTheme: nextLightTheme,
      darkTheme: nextDarkTheme,
      safeMode: Boolean(current.safeMode),
      yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun,
    activeTheme: compiled.themeId,
    followSystem: nextFollowSystem,
    lightTheme: nextLightTheme,
    darkTheme: nextDarkTheme,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Verify local config, theme WCAG contrast, custom.css markers, backup integrity, and live CDP state.
 */
export async function runVerify({
  safeMode = false,
  live = true,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const paths = getUserPaths(resolvedUserDir);
  const { exists: configExists, config } = await loadConfig(resolvedUserDir);
  const motionLevel = resolveConfigMotionLevel(config);
  const opticalMode = resolveConfigOpticalMode(config);
  const backdropMode = resolveConfigBackdropMode(config);
  const beamMode = resolveConfigBeamMode(config);
  const wallpaper = resolveConfigWallpaper(config);
  const homeEnhance = config.homeEnhance !== false;

  let themeCheck = { ok: false, themeId: config.activeTheme, error: null };
  let compiledForSafeMode = null;
  try {
    const res = await compileValidatedTheme({
      themeId: config.activeTheme,
      safeMode,
      motionLevel,
      opticalMode,
      backdropMode,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    themeCheck = { ok: true, themeId: res.theme.id, error: null };
    compiledForSafeMode = res.compiled;
  } catch (err) {
    themeCheck = {
      ok: false,
      themeId: config.activeTheme,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let customCssCheck = { ok: false, reason: 'missing' };
  try {
    const css = await readFile(paths.customCssPath, 'utf8');
    const startIdx = css.indexOf(MARKER_START);
    const endIdx = css.indexOf(MARKER_END, startIdx >= 0 ? startIdx + MARKER_START.length : 0);
    customCssCheck =
      startIdx !== -1 && endIdx !== -1
        ? { ok: true, reason: 'markers_intact' }
        : { ok: false, reason: 'markers_missing' };
  } catch (err) {
    if (!err || typeof err !== 'object' || /** @type {{ code?: string }} */ (err).code !== 'ENOENT') {
      throw err;
    }
  }

  const backupCheck = await verifyHostLauncherBackups({ backupDir: paths.shortcutsBackupDir });

  let cdpAvailable = false;
  let liveReason = live ? 'not_checked' : 'offline_mode';
  let liveTargets = [];

  if (live) {
    const cdpRes = await withLiveSessions(adapter, async (session) => {
      if (safeMode && compiledForSafeMode) {
        await injectThemeToSession(session, compiledForSafeMode, {
          yieldOnNativeAppearanceChange: config.yieldOnNativeAppearanceChange,
        });
      }
      return verifySession(session);
    });
    cdpAvailable = cdpRes.available;
    liveReason = cdpRes.reason;
    liveTargets = cdpRes.targets;
  }

  const liveOk =
    !live ||
    !cdpAvailable ||
    (liveTargets.length > 0 &&
      liveTargets.every((t) => t.ok && t.result?.present && (!safeMode || t.result?.safeMode === true)));

  const ok = Boolean(
    configExists && themeCheck.ok && customCssCheck.ok && backupCheck.ok && liveOk
  );

  return {
    ok,
    safeMode,
    offline: !live || !cdpAvailable,
    configExists,
    activeTheme: config.activeTheme,
    motionLevel,
    opticalMode,
    backdropMode,
    beamMode,
    wallpaperMode: wallpaper.mode,
    wallpaperPack: wallpaper.pack,
    wallpaperOpacity: wallpaper.opacity,
    wallpaperBlur: wallpaper.blur,
    bootEnabled: Boolean(config.bootEnabled),
    bootVolume: clampBootVolume(config.bootVolume ?? 0.8),
    homeEnhance,
    locale: normalizeLocale(config.locale),
    themeCheck,
    customCssCheck,
    backupCheck,
    cdpAvailable,
    liveReason,
    liveTargets,
  };
}

/**
 * Relaunch Antigravity with `--remote-debugging-port=0`.
 */
export async function runRelaunch({ dryRun = false, adapter = antigravityAdapter } = {}) {
  const env = await adapter.detectEnvironment();
  if (!env.executablePath) {
    throw new Error('Antigravity executable not found at default installation path.');
  }

  const launchArgs = ['--remote-debugging-port=0'];
  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      executablePath: env.executablePath,
      args: launchArgs,
    };
  }

  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill.exe', ['/IM', 'Antigravity.exe'], { windowsHide: true });
      await new Promise((r) => setTimeout(r, 1500));
    } catch {
      // ignore if not running
    }
    const child = spawn(env.executablePath, launchArgs, {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    return { ok: true, dryRun: false, executablePath: env.executablePath, args: launchArgs, pid: child.pid ?? null };
  }

  if (process.platform === 'darwin') {
    const child = spawn('open', ['-a', env.executablePath, '--args', ...launchArgs], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return { ok: true, dryRun: false, executablePath: env.executablePath, args: launchArgs, pid: child.pid ?? null };
  }

  const child = spawn(env.executablePath, launchArgs, {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  return { ok: true, dryRun: false, executablePath: env.executablePath, args: launchArgs, pid: child.pid ?? null };
}

/**
 * Snapshot current user state, recompile active theme with latest core/host tokens,
 * refresh the Antigravity workbench plugin bundle, and hot-reload CDP sessions if running.
 */
export async function runUpgrade({
  noPlugin = false,
  noInject = false,
  dryRun = false,
  pluginsRoot,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { exists, config } = await loadConfig(resolvedUserDir);
  const themeId = config.activeTheme || 'nebula';
  const motionLevel = resolveConfigMotionLevel(config);
  const opticalMode = resolveConfigOpticalMode(config);
  const backdropMode = resolveConfigBackdropMode(config);
  const beamMode = resolveConfigBeamMode(config);
  const wallpaper = resolveConfigWallpaper(config);
  const homeEnhance = config.homeEnhance !== false;

  const { theme, compiled } = await compileValidatedTheme({
    themeId,
    safeMode: Boolean(config.safeMode),
    motionLevel,
    opticalMode,
    backdropMode,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (dryRun) {
    const effectivePluginsRoot = resolveEffectivePluginsRoot({ pluginsRoot, userDir, noPlugin });
    const hostPlugin = effectivePluginsRoot
      ? await syncHostPlugin({
          rootDir,
          userDir: resolvedUserDir,
          pluginsRoot: effectivePluginsRoot,
          dryRun: true,
        })
      : { skipped: true };
    return {
      ok: true,
      dryRun: true,
      configExists: exists,
      activeTheme: compiled.themeId,
      safeMode: Boolean(config.safeMode),
      motionLevel,
      opticalMode,
      backdropMode,
      beamMode,
      snapshotId: null,
      hostPlugin,
      injectionStatus: 'dry_run',
      liveTargets: [],
    };
  }

  const snapshot = await createSnapshot(resolvedUserDir, 'upgrade');
  await saveConfig(resolvedUserDir, { activeTheme: compiled.themeId });
  await syncCustomCss(resolvedUserDir, compiled.mainCss);

  const effectivePluginsRoot = resolveEffectivePluginsRoot({ pluginsRoot, userDir, noPlugin });
  const hostPlugin = effectivePluginsRoot
    ? await syncHostPlugin({
        rootDir,
        userDir: resolvedUserDir,
        pluginsRoot: effectivePluginsRoot,
        dryRun: false,
      })
    : { skipped: true };

  let injectionStatus = noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!noInject) {
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      safeMode: Boolean(config.safeMode),
      yieldOnNativeAppearanceChange: config.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun: false,
    activeTheme: compiled.themeId,
    snapshotId: snapshot.id,
    hostPlugin,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Roll back user config & custom.css to a snapshot (or list available snapshots).
 */
export async function runRollback({
  snapshotId,
  listOnly = false,
  restoreLauncher = false,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const paths = getUserPaths(resolvedUserDir);
  const snapshots = await listSnapshots(resolvedUserDir);

  if (listOnly || snapshotId === '--list') {
    return { ok: true, listOnly: true, snapshots };
  }

  if (snapshots.length === 0) {
    throw new Error('No snapshots available to roll back.');
  }

  const chosen = snapshotId ? snapshots.find((s) => s.id === snapshotId) : snapshots[0];
  if (!chosen) {
    throw new Error(`Snapshot not found: "${snapshotId}"`);
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      snapshotId: chosen.id,
      targetTheme: chosen.meta.activeTheme,
      restoreLauncher,
      liveTargets: [],
    };
  }

  const restored = await restoreSnapshot(resolvedUserDir, chosen.id);
  let launcherRestore = null;
  if (restoreLauncher) {
    launcherRestore = await restoreHostLaunchers({ backupDir: paths.shortcutsBackupDir, dryRun: false });
  }

  let injectionStatus = noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!noInject) {
    const motionLevel = resolveConfigMotionLevel(restored.config);
    const opticalMode = resolveConfigOpticalMode(restored.config);
    const backdropMode = resolveConfigBackdropMode(restored.config);
    const beamMode = resolveConfigBeamMode(restored.config);
    const { theme, compiled } = await compileValidatedTheme({
      themeId: restored.config.activeTheme,
      safeMode: Boolean(restored.config.safeMode),
      motionLevel,
      opticalMode,
      backdropMode,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    const cdpRes = await injectCompiledLive({
      theme,
      compiled,
      beamMode,
      safeMode: Boolean(restored.config.safeMode),
      yieldOnNativeAppearanceChange: restored.config.yieldOnNativeAppearanceChange,
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    liveTargets = cdpRes.targets;
    if (cdpRes.available && cdpRes.targets.some((t) => t.ok)) {
      injectionStatus = 'injected';
    }
  }

  return {
    ok: true,
    dryRun: false,
    snapshotId: restored.id,
    restoredFiles: restored.restoredFiles,
    activeTheme: restored.config.activeTheme,
    launcherRestore,
    injectionStatus,
    liveTargets,
  };
}

/**
 * Uninstall Polyprism cleanly: stop daemon if running, remove live CDP styles,
 * strip custom.css marker block, remove Antigravity workbench plugin bundle,
 * restore backed-up host launchers byte-for-byte, and optionally purge `user/` state.
 */
export async function runUninstall({
  purgeUser = false,
  noPlugin = false,
  noInject = false,
  dryRun = false,
  pluginsRoot,
  userDir,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const paths = getUserPaths(resolvedUserDir);

  let daemonStop = null;
  let mediaStop = null;
  if (!dryRun) {
    daemonStop = await stopDaemon(resolvedUserDir);
    mediaStop = await stopMediaServer(resolvedUserDir);
  }

  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await withLiveSessions(adapter, (session) => removeFromSession(session));
    liveTargets = cdpRes.targets;
  }

  const cssResult = dryRun ? { customCssPath: paths.customCssPath, dryRun: true } : await clearCustomCss(resolvedUserDir);
  const launcherRestore = await restoreHostLaunchers({
    backupDir: paths.shortcutsBackupDir,
    dryRun,
  });

  const effectivePluginsRoot = resolveEffectivePluginsRoot({ pluginsRoot, userDir, noPlugin });
  const hostPlugin = effectivePluginsRoot
    ? await removeHostPlugin({ pluginsRoot: effectivePluginsRoot, dryRun })
    : { skipped: true };

  let purgeResult = null;
  if (purgeUser && !dryRun) {
    purgeResult = await purgeUserState(resolvedUserDir);
  }

  return {
    ok: true,
    dryRun,
    purgeUser,
    daemonStop,
    liveTargets,
    cssResult,
    launcherRestore,
    hostPlugin,
    purgeResult,
  };
}

/**
 * Deploy or refresh Polyprism in Antigravity's native Plugin Workbench (`~/.gemini/config/plugins/polyprism`).
 */
export async function runPluginInstall({
  dryRun = false,
  rootDir = DEFAULT_ROOT_DIR,
  userDir,
  pluginsRoot = resolveHostPluginsDir(),
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  return syncHostPlugin({
    rootDir,
    userDir: resolvedUserDir,
    pluginsRoot,
    dryRun,
  });
}

/**
 * Inspect Polyprism's Antigravity Plugin Workbench status and Sidecar runtime health.
 */
export async function runPluginStatus({
  rootDir = DEFAULT_ROOT_DIR,
  pluginsRoot = resolveHostPluginsDir(),
} = {}) {
  return inspectHostPlugin({ rootDir, pluginsRoot });
}

/**
 * Remove Polyprism from Antigravity's native Plugin Workbench without deleting user theme config.
 */
export async function runPluginUninstall({
  dryRun = false,
  pluginsRoot = resolveHostPluginsDir(),
} = {}) {
  return removeHostPlugin({ pluginsRoot, dryRun });
}
