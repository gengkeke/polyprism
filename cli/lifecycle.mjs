/**
 * Full lifecycle orchestrator: install, theme use/motion/import, verify, relaunch, upgrade, rollback, uninstall.
 * @module cli/lifecycle
 */

import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { CdpSession, listTargets } from '../core/cdp.mjs';
import { compileTheme } from '../core/compiler.mjs';
import { importVsCodeThemeFile } from '../core/import-vscode.mjs';
import { injectThemeToSession, removeFromSession, verifySession } from '../core/injector.mjs';
import { MARKER_END, MARKER_START } from '../core/markers.mjs';
import { MOTION_LEVELS, normalizeMotionLevel, resolveConfigMotionLevel } from '../core/motion.mjs';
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
import { loadThemeById } from '../core/themes.mjs';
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
 *   rootDir?: string,
 *   userDir?: string,
 *   adapter?: import('../core/types.mjs').HostAdapter
 * }} options
 */
async function compileValidatedTheme({
  themeId,
  safeMode = false,
  motionLevel = 'subtle',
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
  const compiled = compileTheme({ theme, tokenMap, patchesCss, safeMode, motionLevel });
  return { theme, wcag, compiled };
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
 * Install Polyprism: validate/compile theme, write user config & custom.css,
 * optionally configure host launchers, and live-inject over CDP if reachable.
 */
export async function runInstall({
  themeId = 'ink',
  safeMode = false,
  motionLevel = 'subtle',
  noLauncher = false,
  includeIde = false,
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const paths = getUserPaths(resolvedUserDir);
  const normalizedMotion = normalizeMotionLevel(motionLevel);
  const { compiled, wcag } = await compileValidatedTheme({
    themeId,
    safeMode,
    motionLevel: normalizedMotion,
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

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'pending_relaunch';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await withLiveSessions(adapter, (session) =>
      injectThemeToSession(session, compiled, { yieldOnNativeAppearanceChange: true })
    );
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
    wcagPass: wcag.ok,
    configPath: configResult?.configPath ?? paths.configPath,
    customCssPath: cssResult?.customCssPath ?? paths.customCssPath,
    launcher: launcherReport,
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

  const { compiled } = await compileValidatedTheme({
    themeId,
    safeMode: nextSafeMode,
    motionLevel,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (!dryRun) {
    await saveConfig(resolvedUserDir, {
      activeTheme: compiled.themeId,
      safeMode: nextSafeMode,
    });
    await syncCustomCss(resolvedUserDir, compiled.mainCss);
  }

  let injectionStatus = dryRun ? 'dry_run' : noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!dryRun && !noInject) {
    const cdpRes = await withLiveSessions(adapter, (session) =>
      injectThemeToSession(session, compiled, {
        yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      })
    );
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
  const activeTheme = current.activeTheme || 'ink';

  const { compiled } = await compileValidatedTheme({
    themeId: activeTheme,
    safeMode: Boolean(current.safeMode),
    motionLevel: /** @type {'off' | 'subtle' | 'expressive'} */ (level),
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
    const cdpRes = await withLiveSessions(adapter, (session) =>
      injectThemeToSession(session, compiled, {
        yieldOnNativeAppearanceChange: current.yieldOnNativeAppearanceChange,
      })
    );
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
    injectionStatus,
    liveTargets,
  };
}

/**
 * Import a VS Code JSON/JSONC theme file with optional WCAG auto-fix and save into `user/themes/`.
 */
export async function runThemeImport({
  filePath,
  id,
  name,
  autoFixContrast = true,
  save = false,
  userDir,
}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  return importVsCodeThemeFile(filePath, {
    id,
    name,
    autoFixContrast,
    save,
    userDir: resolvedUserDir,
  });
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

  let themeCheck = { ok: false, themeId: config.activeTheme, error: null };
  let compiledForSafeMode = null;
  try {
    const res = await compileValidatedTheme({
      themeId: config.activeTheme,
      safeMode,
      motionLevel,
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
 * and hot-reload CDP sessions if running.
 */
export async function runUpgrade({
  noInject = false,
  dryRun = false,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const { exists, config } = await loadConfig(resolvedUserDir);
  const themeId = config.activeTheme || 'ink';
  const motionLevel = resolveConfigMotionLevel(config);

  const { compiled } = await compileValidatedTheme({
    themeId,
    safeMode: Boolean(config.safeMode),
    motionLevel,
    rootDir,
    userDir: resolvedUserDir,
    adapter,
  });

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      configExists: exists,
      activeTheme: compiled.themeId,
      safeMode: Boolean(config.safeMode),
      motionLevel,
      snapshotId: null,
      injectionStatus: 'dry_run',
      liveTargets: [],
    };
  }

  const snapshot = await createSnapshot(resolvedUserDir, 'upgrade');
  await saveConfig(resolvedUserDir, { activeTheme: compiled.themeId });
  await syncCustomCss(resolvedUserDir, compiled.mainCss);

  let injectionStatus = noInject ? 'skipped' : 'offline';
  let liveTargets = [];
  if (!noInject) {
    const cdpRes = await withLiveSessions(adapter, (session) =>
      injectThemeToSession(session, compiled, {
        yieldOnNativeAppearanceChange: config.yieldOnNativeAppearanceChange,
      })
    );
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
    const { compiled } = await compileValidatedTheme({
      themeId: restored.config.activeTheme,
      safeMode: Boolean(restored.config.safeMode),
      motionLevel: resolveConfigMotionLevel(restored.config),
      rootDir,
      userDir: resolvedUserDir,
      adapter,
    });
    const cdpRes = await withLiveSessions(adapter, (session) =>
      injectThemeToSession(session, compiled, {
        yieldOnNativeAppearanceChange: restored.config.yieldOnNativeAppearanceChange,
      })
    );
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
 * Uninstall Polyprism cleanly: remove live CDP styles, strip custom.css marker block,
 * restore backed-up host launchers byte-for-byte, and optionally purge `user/` state.
 */
export async function runUninstall({
  purgeUser = false,
  noInject = false,
  dryRun = false,
  userDir,
  adapter = antigravityAdapter,
} = {}) {
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const paths = getUserPaths(resolvedUserDir);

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

  let purgeResult = null;
  if (purgeUser && !dryRun) {
    purgeResult = await purgeUserState(resolvedUserDir);
  }

  return {
    ok: true,
    dryRun,
    purgeUser,
    liveTargets,
    cssResult,
    launcherRestore,
    purgeResult,
  };
}
