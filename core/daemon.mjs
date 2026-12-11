/**
 * Lightweight background CDP reconnect daemon for Polyprism.
 * Polls `DevToolsActivePort` and config/theme SHA-256 fingerprints to automatically
 * re-inject Polyprism whenever Antigravity restarts or opens a new window target.
 * @module core/daemon
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { antigravityAdapter } from '../hosts/antigravity/adapter.mjs';
import { buildBackdropRuntimeScript, resolveConfigBackdropMode } from './backdrop.mjs';
import { buildBeamRuntimeScript, resolveConfigBeamMode } from './beam-runtime.mjs';
import { buildBootRuntimeScript, clampBootVolume } from './boot-runtime.mjs';
import { CdpSession, listTargets } from './cdp.mjs';
import { compileTheme } from './compiler.mjs';
import { buildHomeRuntimeScript } from './home-runtime.mjs';
import { buildI18nRuntimeScript, loadHostI18nDictionary, normalizeLocale } from './i18n-runtime.mjs';
import { injectThemeToSession } from './injector.mjs';
import { buildPackMediaUrls, listMediaPacks } from './media-packs.mjs';
import { DEFAULT_MEDIA_PORT, getMediaServerStatus, startMediaServerInProcess } from './media-server.mjs';
import { resolveConfigMotionLevel } from './motion.mjs';
import { resolveConfigOpticalMode } from './optical.mjs';
import { auditThemeContrast, validateTheme } from './schema.mjs';
import { ensureUserDirs, getUserPaths, loadConfig } from './state.mjs';
import { loadAllThemes, loadThemeById } from './themes.mjs';
import { buildInAppUiScript, buildThemeCatalog } from './ui-runtime.mjs';
import {
  buildWallpaperRuntimeScript,
  loadWallpaperMediaPayload,
  resolveConfigWallpaper,
} from './wallpaper-runtime.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Write a file atomically inside `userDir`.
 * @param {string} filePath
 * @param {string} content
 */
async function writeFileAtomic(filePath, content) {
  await mkdir(dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, content, 'utf8');
  await rename(tmpPath, filePath);
}

/**
 * Safely read a UTF-8 file or return `''` if missing.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
async function safeReadUtf8(filePath) {
  try {
    return await readFile(filePath, 'utf8');
  } catch {
    return '';
  }
}

/**
 * Compute a deterministic SHA-256 fingerprint across `user/config.json`, `user/custom.css`,
 * and the active theme definition file.
 * @param {{ userDir?: string, rootDir?: string }} [options]
 * @returns {Promise<{ fingerprint: string, activeTheme: string }>}
 */
export async function computeStateFingerprint({
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
} = {}) {
  const resolvedRootDir = resolve(rootDir);
  const paths = getUserPaths(userDir);
  const { config } = await loadConfig(paths.userDir);
  const activeTheme = config.activeTheme || 'nebula';

  const configRaw = await safeReadUtf8(paths.configPath);
  const customCssRaw = await safeReadUtf8(paths.customCssPath);

  const userThemePath = join(paths.themesDir, `${activeTheme}.json`);
  const builtinThemePath = join(resolvedRootDir, 'themes', `${activeTheme}.json`);
  let themeRaw = await safeReadUtf8(userThemePath);
  if (!themeRaw) {
    themeRaw = await safeReadUtf8(builtinThemePath);
  }

  const hash = createHash('sha256')
    .update(configRaw)
    .update('\0')
    .update(customCssRaw)
    .update('\0')
    .update(themeRaw)
    .digest('hex');

  return { fingerprint: hash, activeTheme };
}

/**
 * Check whether an OS PID is currently alive (signal 0).
 * @param {number} pid
 * @returns {boolean}
 */
export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'EPERM') {
      return true;
    }
    return false;
  }
}

/**
 * Read daemon PID & persisted status JSON from `userDir`.
 * @param {string} [userDir]
 * @returns {Promise<{
 *   running: boolean,
 *   pid: number | null,
 *   stalePid: number | null,
 *   pidPath: string,
 *   statusPath: string,
 *   status: Record<string, any> | null
 * }>}
 */
export async function getDaemonStatus(userDir) {
  const paths = getUserPaths(userDir);
  const pidRaw = (await safeReadUtf8(paths.daemonPidPath)).trim();
  const parsedPid = pidRaw ? Number.parseInt(pidRaw, 10) : NaN;
  const hasValidPid = Number.isInteger(parsedPid) && parsedPid > 0;
  const alive = hasValidPid ? isProcessAlive(parsedPid) : false;

  let status = null;
  const statusRaw = await safeReadUtf8(paths.daemonStatusPath);
  if (statusRaw.trim()) {
    try {
      status = JSON.parse(statusRaw);
    } catch {
      status = null;
    }
  }

  return {
    running: alive,
    pid: alive ? parsedPid : null,
    stalePid: hasValidPid && !alive ? parsedPid : null,
    pidPath: paths.daemonPidPath,
    statusPath: paths.daemonStatusPath,
    status,
  };
}

/**
 * Default live-target injector used by the daemon when no custom `onInject` callback is provided.
 */
async function defaultInjectTarget({ target, userDir, rootDir, adapter, mediaUrl = null }) {
  const { config } = await loadConfig(userDir);
  const activeTheme = config.activeTheme || 'nebula';
  const safeMode = Boolean(config.safeMode);
  const motionLevel = resolveConfigMotionLevel(config);
  const opticalMode = resolveConfigOpticalMode(config);
  const backdropMode = resolveConfigBackdropMode(config);
  const beamMode = resolveConfigBeamMode(config);
  const wallpaper = resolveConfigWallpaper(config);
  const bootEnabled = Boolean(config.bootEnabled);
  const bootVolume = clampBootVolume(config.bootVolume ?? 0.8);
  const homeEnhance = config.homeEnhance !== false;
  const locale = normalizeLocale(config.locale);
  const followSystem = Boolean(config.followSystem);
  const lightTheme = config.lightTheme || 'mist';
  const darkTheme = config.darkTheme || 'nebula';

  const { theme } = await loadThemeById(activeTheme, { rootDir, userDir });
  const schemaRes = validateTheme(theme);
  if (!schemaRes.ok) {
    throw new Error(`Invalid theme "${activeTheme}": ${schemaRes.errors.join(' ')}`);
  }
  const wcag = auditThemeContrast(theme);
  if (!wcag.ok) {
    throw new Error(`Theme "${activeTheme}" failed WCAG 2.1 AA contrast.`);
  }

  const [tokenMap, patchesCss] = await Promise.all([
    adapter.loadTokenMap(),
    adapter.loadPatchesCss(),
  ]);

  const compiled = compileTheme({
    theme,
    tokenMap,
    patchesCss,
    safeMode,
    motionLevel,
    opticalMode,
    backdropMode,
  });

  let inAppUiScript = '';
  let backdropScript = '';
  let beamScript = '';
  let wallpaperScript = '';
  let homeScript = '';
  let bootScript = '';
  let i18nScript = '';

  if (!safeMode) {
    const packs = await listMediaPacks({ userDir, rootDir });
    const effectiveMediaUrl = mediaUrl || (await getMediaServerStatus(userDir)).url || null;
    const packMedia = buildPackMediaUrls(packs, effectiveMediaUrl);
    const activePackMeta = packMedia[wallpaper.pack] || {};

    const items = await loadAllThemes({ rootDir, userDir });
    const validThemes = items
      .map((i) => i.theme)
      .filter((t) => validateTheme(t).ok && auditThemeContrast(t).ok);
    if (validThemes.length > 0) {
      const catalog = buildThemeCatalog({ themes: validThemes, tokenMap, patchesCss });
      inAppUiScript = buildInAppUiScript({
        catalog,
        activeThemeId: compiled.themeId,
        opticalMode: compiled.stats.opticalMode,
        backdropMode: compiled.stats.backdropMode,
        beamMode,
        motionLevel: compiled.stats.motionLevel,
        wallpaperMode: wallpaper.mode,
        wallpaperPack: wallpaper.pack,
        availablePacks: packs.map((p) => ({
          id: p.id,
          name: p.name,
          readyPreview: p.readyPreview,
          readyLoop: p.readyLoop,
          readyIntro: p.readyIntro,
        })),
        packMedia,
        wallpaperOpacity: wallpaper.opacity,
        wallpaperBlur: wallpaper.blur,
        wallpaperScrim: wallpaper.scrim,
        bootEnabled,
        bootVolume,
        homeEnhance,
        locale,
        followSystem,
        lightTheme,
        darkTheme,
        apiUrl: effectiveMediaUrl || undefined,
      });
    }
    backdropScript = buildBackdropRuntimeScript({
      appearance: theme.appearance,
      backdropMode: compiled.stats.backdropMode,
      accentColor: theme.palette.accent.primary,
      baseColor: theme.palette.surface.base,
    });
    beamScript = buildBeamRuntimeScript({
      beamMode,
      appearance: theme.appearance,
      themeId: compiled.themeId,
      accentColor: theme.palette.accent.primary,
    });
    const mediaPayload = effectiveMediaUrl
      ? { builtInImage: null, builtInVideo: null, customMedia: null }
      : await loadWallpaperMediaPayload({
          mode: wallpaper.mode,
          customPath: wallpaper.customPath,
          rootDir,
        });
    wallpaperScript = buildWallpaperRuntimeScript({
      mode: wallpaper.mode,
      pack: wallpaper.pack,
      opacity: wallpaper.opacity,
      blur: wallpaper.blur,
      scrim: wallpaper.scrim,
      appearance: theme.appearance,
      packMedia,
      customMediaUrl: effectiveMediaUrl && wallpaper.customPath ? `${effectiveMediaUrl}/media/custom` : null,
      ...mediaPayload,
    });
    homeScript = buildHomeRuntimeScript({
      enabled: homeEnhance,
      themeName: theme.name,
      backdropMode: compiled.stats.backdropMode,
      wallpaperMode: wallpaper.mode,
    });
    bootScript = buildBootRuntimeScript({
      enabled: bootEnabled,
      packId: wallpaper.pack,
      introUrl: activePackMeta.introUrl || null,
      volume: bootVolume,
      fadeStartSeconds: activePackMeta.fadeStartSeconds,
      fadeDurationSeconds: activePackMeta.fadeDurationSeconds,
      autoPlay: true,
    });
    const dict = await loadHostI18nDictionary({
      hostDir: join(resolve(rootDir), 'hosts', adapter.id),
      userDir,
    });
    i18nScript = buildI18nRuntimeScript({ locale, dict });
  }

  const session = new CdpSession(/** @type {string} */ (target.webSocketDebuggerUrl));
  try {
    await session.connect({ timeoutMs: 5000 });
    return await injectThemeToSession(session, compiled, {
      yieldOnNativeAppearanceChange: config.yieldOnNativeAppearanceChange !== false,
      inAppUiScript,
      backdropScript,
      beamScript,
      wallpaperScript,
      homeScript,
      bootScript,
      i18nScript,
    });
  } finally {
    await session.close();
  }
}

/**
 * Create a lightweight CDP reconnect daemon controller.
 * Expose `runOnce()` for deterministic testing and `start()`/`stop()` for background operation.
 *
 * @param {{
 *   userDir?: string,
 *   rootDir?: string,
 *   adapter?: import('./types.mjs').HostAdapter,
 *   pollIntervalMs?: number,
 *   maxBackoffMs?: number,
 *   listCdpTargets?: (port: number) => Promise<import('./types.mjs').CdpTarget[]>,
 *   onInject?: (ctx: {
 *     target: import('./types.mjs').CdpTarget,
 *     port: number,
 *     fingerprint: string,
 *     userDir: string,
 *     rootDir: string
 *   }) => Promise<unknown>
 * }} [options]
 */
export function createAutoInjectDaemon({
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
  pollIntervalMs = 2500,
  maxBackoffMs = 15000,
  mediaPort = DEFAULT_MEDIA_PORT,
  enableMediaServer,
  listCdpTargets = listTargets,
  onInject,
} = {}) {
  const resolvedRootDir = resolve(rootDir);
  const paths = getUserPaths(userDir);
  const injectedMap = new Map();
  const shouldStartMediaServer = enableMediaServer !== undefined ? Boolean(enableMediaServer) : !onInject;

  let timer = null;
  let running = false;
  /** @type {{ url: string, close: () => Promise<void> } | null} */
  let mediaServerHandle = null;

  const state = {
    pid: process.pid,
    startedAt: new Date().toISOString(),
    lastTickAt: null,
    lastInjectAt: null,
    injectCount: 0,
    lastPort: null,
    lastError: null,
    activeTheme: 'nebula',
    fingerprint: null,
    consecutiveErrors: 0,
    currentDelayMs: pollIntervalMs,
  };

  const persistStatus = async () => {
    try {
      await ensureUserDirs(paths.userDir);
      await writeFileAtomic(paths.daemonStatusPath, `${JSON.stringify(state, null, 2)}\n`);
    } catch {
      // non-fatal status write error
    }
  };

  /**
   * Execute a single daemon poll & conditional inject pass.
   */
  async function runOnce() {
    state.lastTickAt = new Date().toISOString();

    try {
      const fp = await computeStateFingerprint({
        userDir: paths.userDir,
        rootDir: resolvedRootDir,
      });
      state.fingerprint = fp.fingerprint;
      state.activeTheme = fp.activeTheme;

      const env = await adapter.detectEnvironment();
      if (!env.cdpEndpoint.ok || !env.cdpEndpoint.port) {
        state.lastPort = null;
        state.lastError = env.cdpEndpoint.reason ?? 'cdp_unavailable';
        state.consecutiveErrors = 0;
        state.currentDelayMs = pollIntervalMs;
        await persistStatus();
        return {
          ok: true,
          cdpAvailable: false,
          reason: state.lastError,
          injected: 0,
          skipped: 0,
          fingerprint: fp.fingerprint,
        };
      }

      const port = env.cdpEndpoint.port;
      state.lastPort = port;
      const allTargets = await listCdpTargets(port);
      const pageTargets = adapter.filterTargets(allTargets);

      let injected = 0;
      let skipped = 0;
      const activeKeys = new Set();

      for (const target of pageTargets) {
        const key = `${port}:${target.id}`;
        activeKeys.add(key);
        if (injectedMap.get(key) === fp.fingerprint) {
          skipped++;
          continue;
        }
        if (onInject) {
          await onInject({
            target,
            port,
            fingerprint: fp.fingerprint,
            userDir: paths.userDir,
            rootDir: resolvedRootDir,
          });
        } else {
          await defaultInjectTarget({
            target,
            userDir: paths.userDir,
            rootDir: resolvedRootDir,
            adapter,
            mediaUrl: mediaServerHandle?.url || null,
          });
        }
        injectedMap.set(key, fp.fingerprint);
        injected++;
        state.injectCount++;
        state.lastInjectAt = new Date().toISOString();
      }

      // Prune stale keys for closed targets or older ports
      for (const existingKey of Array.from(injectedMap.keys())) {
        if (!activeKeys.has(existingKey)) {
          injectedMap.delete(existingKey);
        }
      }

      state.lastError = null;
      state.consecutiveErrors = 0;
      state.currentDelayMs = pollIntervalMs;
      await persistStatus();

      return {
        ok: true,
        cdpAvailable: true,
        port,
        injected,
        skipped,
        fingerprint: fp.fingerprint,
      };
    } catch (err) {
      state.consecutiveErrors += 1;
      state.lastError = err instanceof Error ? err.message : String(err);
      state.currentDelayMs = Math.min(
        maxBackoffMs,
        pollIntervalMs * 2 ** (state.consecutiveErrors - 1)
      );
      await persistStatus();
      return {
        ok: false,
        cdpAvailable: false,
        reason: state.lastError,
        injected: 0,
        skipped: 0,
        nextDelayMs: state.currentDelayMs,
      };
    }
  }

  function scheduleNext() {
    if (!running) return;
    timer = setTimeout(async () => {
      if (!running) return;
      await runOnce();
      scheduleNext();
    }, state.currentDelayMs);
  }

  async function start() {
    if (running) return;
    running = true;
    await ensureUserDirs(paths.userDir);
    if (shouldStartMediaServer && !mediaServerHandle) {
      try {
        mediaServerHandle = await startMediaServerInProcess({
          port: mediaPort,
          userDir: paths.userDir,
          rootDir: resolvedRootDir,
          onConfigPersisted: async () => {
            try {
              const fp = await computeStateFingerprint({ userDir: paths.userDir, rootDir: resolvedRootDir });
              state.fingerprint = fp.fingerprint;
              state.activeTheme = fp.activeTheme;
              // When a single live window initiated the UI change, it already applied styles in-browser;
              // update its tracked fingerprint to avoid a redundant re-injection flicker on the next poll.
              if (injectedMap.size <= 1) {
                for (const key of injectedMap.keys()) {
                  injectedMap.set(key, fp.fingerprint);
                }
              }
              await persistStatus();
            } catch {
              // non-fatal
            }
          },
        });
      } catch {
        mediaServerHandle = null;
      }
    }
    await writeFileAtomic(paths.daemonPidPath, `${process.pid}\n`);
    await runOnce();
    scheduleNext();
  }

  async function stop() {
    running = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (mediaServerHandle) {
      await mediaServerHandle.close().catch(() => {});
      mediaServerHandle = null;
    }
    const existingPid = (await safeReadUtf8(paths.daemonPidPath)).trim();
    if (existingPid === String(process.pid)) {
      await rm(paths.daemonPidPath, { force: true }).catch(() => {});
    }
  }

  return {
    runOnce,
    start,
    stop,
    getMediaUrl() {
      return mediaServerHandle?.url || null;
    },
    getState() {
      return {
        ...state,
        running,
        trackedTargets: injectedMap.size,
      };
    },
  };
}

/**
 * Spawn Polyprism's background reconnect daemon as a detached Node process.
 * @param {{ userDir?: string, rootDir?: string, pollIntervalMs?: number }} [options]
 */
export async function startDaemon({
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  pollIntervalMs = 2500,
} = {}) {
  const resolvedRootDir = resolve(rootDir);
  const paths = getUserPaths(userDir);
  await ensureUserDirs(paths.userDir);

  const current = await getDaemonStatus(paths.userDir);
  if (current.running && current.pid) {
    return {
      ok: true,
      alreadyRunning: true,
      pid: current.pid,
      pidPath: paths.daemonPidPath,
      statusPath: paths.daemonStatusPath,
    };
  }

  const cliEntry = join(resolvedRootDir, 'install.mjs');
  const args = [
    cliEntry,
    'daemon',
    'run',
    '--user-dir',
    paths.userDir,
    '--interval',
    String(pollIntervalMs),
  ];

  const child = spawn(process.execPath, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    cwd: resolvedRootDir,
  });

  if (!child.pid) {
    throw new Error('Failed to spawn Polyprism daemon process.');
  }

  await writeFileAtomic(paths.daemonPidPath, `${child.pid}\n`);
  child.unref();

  return {
    ok: true,
    alreadyRunning: false,
    pid: child.pid,
    pidPath: paths.daemonPidPath,
    statusPath: paths.daemonStatusPath,
  };
}

/**
 * Stop Polyprism's background daemon cleanly (strictly our own PID; never touches Antigravity).
 * @param {string} [userDir]
 */
export async function stopDaemon(userDir) {
  const paths = getUserPaths(userDir);
  const current = await getDaemonStatus(paths.userDir);

  if (current.running && current.pid) {
    try {
      process.kill(current.pid, 'SIGTERM');
    } catch {
      // ignore if already exited concurrently
    }
    await rm(paths.daemonPidPath, { force: true }).catch(() => {});
    return {
      ok: true,
      stopped: true,
      pid: current.pid,
      staleCleaned: false,
    };
  }

  let staleCleaned = false;
  if (current.stalePid !== null) {
    await rm(paths.daemonPidPath, { force: true }).catch(() => {});
    staleCleaned = true;
  }

  return {
    ok: true,
    stopped: false,
    pid: null,
    staleCleaned,
  };
}
