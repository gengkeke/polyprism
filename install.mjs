#!/usr/bin/env node
/**
 * Polyprism CLI (Phase 2: full lifecycle, motion system, cross-platform launchers, and Studio).
 * @module install
 */

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listTargets } from './core/cdp.mjs';
import { compileTheme } from './core/compiler.mjs';
import {
  createAutoInjectDaemon,
  getDaemonStatus,
  startDaemon,
  stopDaemon,
} from './core/daemon.mjs';
import { inspectHostPlugin } from './core/host-plugin.mjs';
import { listMediaPacks } from './core/media-packs.mjs';
import {
  DEFAULT_MEDIA_PORT,
  ensureMediaServerRunning,
  getMediaServerStatus,
  startMediaServerInProcess,
  stopMediaServer,
} from './core/media-server.mjs';
import { auditThemeContrast, validateTheme } from './core/schema.mjs';
import { loadAllThemes } from './core/themes.mjs';
import { antigravityAdapter } from './hosts/antigravity/adapter.mjs';
import { inspectDesktopEntry } from './hosts/antigravity/launcher-linux.mjs';
import { inspectShortcut } from './hosts/antigravity/launcher-win.mjs';
import {
  runInstall,
  runPluginInstall,
  runPluginStatus,
  runPluginUninstall,
  runRelaunch,
  runRollback,
  runThemeBackdrop,
  runThemeBeam,
  runThemeBoot,
  runThemeHome,
  runThemeLocale,
  runThemeMotion,
  runThemeOptical,
  runThemeSystem,
  runThemeUse,
  runThemeWallpaper,
  runUninstall,
  runUpgrade,
  runVerify,
} from './cli/lifecycle.mjs';
import { runProbe } from './cli/probe.mjs';
import { createStudioServer } from './sidecars/studio/server.mjs';

/**
 * Extract `--flag <value>` from CLI argument list.
 * @param {string[]} args
 * @param {string} flag
 * @returns {string | undefined}
 */
function getFlagValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  const prefix = `${flag}=`;
  const eq = args.find((a) => a.startsWith(prefix));
  return eq ? eq.slice(prefix.length) : undefined;
}

/**
 * Print CLI usage information.
 */
function printHelp() {
  console.log(`Polyprism CLI (v0.1.0)

Usage:
  node install.mjs doctor
  node install.mjs probe [--smoke-test]
  node install.mjs install [--theme <id>] [--optical <prism|solid>] [--backdrop <off|gemini|aurora|starfield|waves>] [--beam <always|active|off>] [--motion <off|subtle|expressive>] [--wallpaper <off|image|video|custom>] [--wallpaper-pack <starwind|gemini|deepseek|claude|codex>] [--wallpaper-file <path>] [--wallpaper-opacity <n>] [--wallpaper-blur <n>] [--wallpaper-scrim <n>] [--boot <on|off>] [--boot-volume <0-1>] [--home <on|off>] [--locale <zh-CN|en>] [--safe-mode] [--no-launcher] [--no-plugin] [--include-ide] [--no-inject] [--dry-run]
  node install.mjs verify [--safe-mode] [--offline]
  node install.mjs relaunch [--dry-run]
  node install.mjs upgrade [--no-plugin] [--no-inject] [--dry-run]
  node install.mjs rollback [<snapshot-id> | --list] [--restore-launcher] [--no-inject] [--dry-run]
  node install.mjs uninstall [--purge-user] [--no-plugin] [--dry-run]
  node install.mjs plugin <install|sync|status|uninstall> [--dry-run]
  node install.mjs daemon <start|stop|status|run> [--interval <ms>]
  node install.mjs media list
  node install.mjs media server <start|stop|status|run> [--port <port>] [--user-dir <dir>]
  node install.mjs studio [--port <port>] [--watch] [--no-inject]
  node install.mjs theme list
  node install.mjs theme check [id]
  node install.mjs theme compile <id> [--optical <prism|solid>] [--backdrop <off|gemini|aurora|starfield|waves>] [--motion <off|subtle|expressive>] [--safe-mode]
  node install.mjs theme use <id> [--safe-mode] [--no-inject] [--dry-run]
  node install.mjs theme optical <prism|solid> [--no-inject] [--dry-run]
  node install.mjs theme backdrop <off|gemini|aurora|starfield|waves> [--no-inject] [--dry-run]
  node install.mjs theme beam <always|active|off> [--no-inject] [--dry-run]
  node install.mjs theme motion <off|subtle|expressive> [--no-inject] [--dry-run]
  node install.mjs theme wallpaper <off|image|video|custom> [--pack <starwind|gemini|deepseek|claude|codex>] [--file <path>] [--opacity <0.10-1>] [--blur <0-24>] [--scrim <0-0.85>] [--no-inject] [--dry-run]
  node install.mjs theme boot <on|off|replay> [--pack <starwind|gemini|deepseek|claude|codex>] [--volume <0-1>] [--no-inject] [--dry-run]
  node install.mjs theme home <on|off> [--no-inject] [--dry-run]
  node install.mjs theme locale <zh-CN|en> [--no-inject] [--dry-run]
  node install.mjs theme system <on|off> [--light <id>] [--dark <id>] [--no-inject] [--dry-run]
`);
}

/**
 * Run `doctor` diagnostics (including launcher CDP flag inspection).
 */
async function cmdDoctor() {
  const env = await antigravityAdapter.detectEnvironment();
  console.log('=== Polyprism Doctor ===');
  console.log(`Node.js       : ${process.version} (${process.platform}/${process.arch})`);
  console.log(`Host          : ${antigravityAdapter.name} (${antigravityAdapter.id})`);
  console.log(`UserDataDir   : ${env.userDataDir} [${env.userDataExists ? 'OK' : 'MISSING'}]`);
  console.log(`Executable    : ${env.executablePath ?? 'Not found at default local path'}`);

  if (env.cdpEndpoint.ok && env.cdpEndpoint.port) {
    console.log(`CDP PortFile  : OK (port ${env.cdpEndpoint.port})`);
    try {
      const targets = await listTargets(env.cdpEndpoint.port);
      const pageTargets = antigravityAdapter.filterTargets(targets);
      console.log(`CDP Targets   : ${targets.length} total, ${pageTargets.length} page targets`);
      for (const t of pageTargets) {
        console.log(`  - [${t.type}] ${t.title || '(untitled)'} -> ${t.url}`);
      }
    } catch (err) {
      console.log(
        `CDP Targets   : UNREACHABLE (${err instanceof Error ? err.message : String(err)})`
      );
    }
  } else {
    console.log(`CDP PortFile  : ${env.cdpEndpoint.reason} (${env.cdpEndpoint.filePath})`);
  }

  const agyShortcuts = env.shortcuts.filter((s) => s.kind === 'antigravity');
  const ideShortcuts = env.shortcuts.filter((s) => s.kind === 'antigravity-ide');
  console.log(
    `Shortcuts     : ${env.shortcuts.length} total (Antigravity: ${agyShortcuts.length}, Antigravity IDE: ${ideShortcuts.length})`
  );
  for (const s of env.shortcuts) {
    let flagBadge = '';
    if (process.platform === 'win32') {
      try {
        const info = await inspectShortcut(s.path);
        flagBadge = info.hasDebugFlag ? ` [CDP flag OK: ${info.debugFlagMatch}]` : ' [CDP flag MISSING]';
      } catch {
        flagBadge = ' [inspect failed]';
      }
    } else if (process.platform === 'linux') {
      try {
        const info = await inspectDesktopEntry(s.path);
        flagBadge = info.hasDebugFlag ? ` [CDP flag OK: ${info.debugFlagMatch}]` : ' [CDP flag MISSING]';
      } catch {
        flagBadge = ' [inspect failed]';
      }
    }
    console.log(`  - [${s.kind}] ${s.path}${flagBadge}`);
  }

  console.log(
    `SiblingPlugins: ${env.siblingPlugins.length > 0 ? env.siblingPlugins.join(', ') : '(none)'}`
  );
  const pluginInfo = await inspectHostPlugin();
  console.log(
    `Workbench     : ${
      pluginInfo.installed && pluginInfo.manifestValid
        ? `installed (${pluginInfo.themesCount} themes, sidecar: ${pluginInfo.sidecarListening ? 'listening' : pluginInfo.sidecarManifestExists ? 'ready' : 'missing'}) -> ${pluginInfo.pluginDir}`
        : `not installed (${pluginInfo.pluginDir})`
    }`
  );
}

/**
 * Run `probe [--smoke-test]`.
 * @param {string[]} args
 */
async function cmdProbe(args) {
  const smokeTest = args.includes('--smoke-test');
  const { reportPath, report } = await runProbe({ smokeTest });

  console.log('=== Polyprism Live Probe ===');
  console.log(`Report saved  : ${reportPath}`);
  console.log(`CDP Targets   : ${report.totalCdpTargets} total, ${report.matchedPageTargetCount} probed`);
  if (smokeTest) {
    console.log(`Smoke Test    : ${JSON.stringify(report.smokeTest)}`);
  }

  for (const t of report.targets) {
    console.log(`\nTarget: ${t.title || '(untitled)'} (${t.url})`);
    if (!t.ok) {
      console.log(`  ERROR: ${t.error}`);
      continue;
    }
    const s = t.snapshot;
    console.log(`  HTML classes : ${s.htmlClasses.join(' ') || '(none)'}`);
    console.log(`  CSS vars     : ${s.cssVariableCount} (readable sheets: ${s.stylesheets.readable}, blocked: ${s.stylesheets.blocked})`);
    console.log(`  Var prefixes : ${JSON.stringify(s.cssVariablePrefixCounts)}`);
    console.log(
      `  Shadow DOM   : ${s.shadowDom.count} roots (with <style>: ${s.shadowDom.withStyleCount}, maxDepth: ${s.shadowDom.maxDepth})`
    );
    console.log(`  Frames       : ${s.frames.length} (${s.frames.map((f) => f.tag).join(', ') || 'none'})`);
    console.log(`  Style markers: ${s.styleElements.length}`);
  }
}

/**
 * Run `install`.
 * @param {string[]} args
 */
async function cmdInstall(args) {
  const themeId = getFlagValue(args, '--theme') ?? 'nebula';
  const opticalMode = /** @type {any} */ (getFlagValue(args, '--optical') ?? 'prism');
  const backdropMode = /** @type {any} */ (getFlagValue(args, '--backdrop') ?? 'gemini');
  const beamMode = /** @type {any} */ (getFlagValue(args, '--beam') ?? 'always');
  const motionLevel = /** @type {any} */ (getFlagValue(args, '--motion') ?? 'subtle');
  const wallpaperMode = /** @type {any} */ (getFlagValue(args, '--wallpaper') ?? 'off');
  const wallpaperPack = /** @type {any} */ (getFlagValue(args, '--wallpaper-pack') ?? 'starwind');
  const wallpaperCustomPath = getFlagValue(args, '--wallpaper-file') ?? null;
  const wallpaperOpacityRaw = getFlagValue(args, '--wallpaper-opacity');
  const wallpaperOpacity = wallpaperOpacityRaw !== undefined ? Number(wallpaperOpacityRaw) : 0.72;
  const wallpaperBlurRaw = getFlagValue(args, '--wallpaper-blur');
  const wallpaperBlur = wallpaperBlurRaw !== undefined ? Number(wallpaperBlurRaw) : 0;
  const wallpaperScrimRaw = getFlagValue(args, '--wallpaper-scrim');
  const wallpaperScrim = wallpaperScrimRaw !== undefined ? Number(wallpaperScrimRaw) : 0;
  const bootRaw = getFlagValue(args, '--boot');
  const bootEnabled = bootRaw ? bootRaw.toLowerCase() === 'on' || bootRaw.toLowerCase() === 'true' : false;
  const bootVolRaw = getFlagValue(args, '--boot-volume');
  const bootVolume = bootVolRaw !== undefined ? Number(bootVolRaw) : 0.8;
  const homeRaw = getFlagValue(args, '--home');
  const homeEnhance = homeRaw ? homeRaw.toLowerCase() !== 'off' && homeRaw.toLowerCase() !== 'false' : true;
  const locale = getFlagValue(args, '--locale') ?? 'zh-CN';
  const safeMode = args.includes('--safe-mode');
  const noLauncher = args.includes('--no-launcher');
  const noPlugin = args.includes('--no-plugin');
  const includeIde = args.includes('--include-ide');
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');

  const res = await runInstall({
    themeId,
    opticalMode,
    backdropMode,
    beamMode,
    motionLevel,
    wallpaperMode,
    wallpaperPack,
    wallpaperCustomPath,
    wallpaperOpacity,
    wallpaperBlur,
    wallpaperScrim,
    bootEnabled,
    bootVolume,
    homeEnhance,
    locale,
    safeMode,
    noLauncher,
    noPlugin,
    includeIde,
    noInject,
    dryRun,
  });

  console.log(`=== Polyprism Install${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Theme         : ${res.themeId} (${res.appearance}) [WCAG AA: ${res.wcagPass ? 'PASS' : 'FAIL'}]`);
  console.log(`Optical       : ${res.opticalMode}`);
  console.log(`Backdrop      : ${res.backdropMode}`);
  console.log(`Composer Beam : ${res.beamMode}`);
  console.log(`Motion        : ${res.motionLevel}`);
  console.log(`Wallpaper     : ${res.wallpaperMode} [pack: ${wallpaperPack}]${res.wallpaperCustomPath ? ` (${res.wallpaperCustomPath})` : ''}`);
  console.log(`Boot Intro    : ${bootEnabled ? `on (vol ${bootVolume})` : 'off'}`);
  console.log(`New Chat Home : ${res.homeEnhance ? 'on' : 'off'}`);
  console.log(`Locale        : ${locale}`);
  console.log(`Safe mode     : ${res.safeMode}`);
  console.log(`Config        : ${res.configPath}`);
  console.log(`Custom CSS    : ${res.customCssPath}`);
  console.log(
    `Workbench     : ${
      res.hostPlugin?.skipped
        ? 'skipped'
        : `${res.hostPlugin?.pluginDir} (${res.hostPlugin?.themesCount ?? 0} themes, sidecar: ${res.hostPlugin?.sidecarCommand})`
    }`
  );
  console.log(`Injection     : ${res.injectionStatus}`);
  if (res.launcher.skipped) {
    console.log('Shortcuts     : skipped');
  } else {
    console.log(`Shortcuts     : ${res.launcher.results.length} inspected`);
    for (const item of res.launcher.results) {
      console.log(`  - [${item.status}] ${item.path}`);
    }
  }
}

/**
 * Run `verify`.
 * @param {string[]} args
 */
async function cmdVerify(args) {
  const safeMode = args.includes('--safe-mode');
  const live = !args.includes('--offline');
  const res = await runVerify({ safeMode, live });

  console.log(`=== Polyprism Verify${safeMode ? ' (safe-mode)' : ''} ===`);
  console.log(`Overall       : ${res.ok ? 'PASS' : 'FAIL'}`);
  console.log(`Config        : ${res.configExists ? `OK (active: ${res.activeTheme}, motion: ${res.motionLevel})` : 'MISSING (run install first)'}`);
  console.log(`Theme/WCAG    : ${res.themeCheck.ok ? 'PASS' : `FAIL (${res.themeCheck.error})`}`);
  console.log(`Custom CSS    : ${res.customCssCheck.ok ? 'OK' : `FAIL (${res.customCssCheck.reason})`}`);
  console.log(`Backup Manifest: ${res.backupCheck.ok ? `OK (${res.backupCheck.count} entries)` : 'FAIL'}`);
  if (live) {
    console.log(`Live CDP      : ${res.cdpAvailable ? `${res.liveTargets.length} target(s)` : `OFFLINE (${res.liveReason})`}`);
    for (const t of res.liveTargets) {
      console.log(`  - ${t.title || t.url}: ${t.ok ? JSON.stringify(t.result) : `ERROR: ${t.error}`}`);
    }
  }
  if (!res.ok) process.exitCode = 1;
}

/**
 * Run `relaunch`.
 * @param {string[]} args
 */
async function cmdRelaunch(args) {
  const dryRun = args.includes('--dry-run');
  const res = await runRelaunch({ dryRun });
  console.log(`=== Polyprism Relaunch${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Executable    : ${res.executablePath}`);
  console.log(`Launch Args   : ${res.args.join(' ')}`);
  if (!dryRun) {
    console.log(`Spawned PID   : ${res.pid ?? 'unknown'}`);
  }
}

/**
 * Run `upgrade`.
 * @param {string[]} args
 */
async function cmdUpgrade(args) {
  const noPlugin = args.includes('--no-plugin');
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');
  const res = await runUpgrade({ noPlugin, noInject, dryRun });
  console.log(`=== Polyprism Upgrade${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Active Theme  : ${res.activeTheme}`);
  console.log(`Snapshot      : ${res.snapshotId ?? '(none in dry-run)'}`);
  console.log(
    `Workbench     : ${
      res.hostPlugin?.skipped
        ? 'skipped'
        : `${res.hostPlugin?.pluginDir} (${res.hostPlugin?.themesCount ?? 0} themes)`
    }`
  );
  console.log(`Injection     : ${res.injectionStatus}`);
}

/**
 * Run `rollback`.
 * @param {string[]} args
 */
async function cmdRollback(args) {
  const listOnly = args.includes('--list');
  const restoreLauncher = args.includes('--restore-launcher');
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');
  const positional = args.find((a) => !a.startsWith('--'));

  const res = await runRollback({
    snapshotId: positional,
    listOnly,
    restoreLauncher,
    noInject,
    dryRun,
  });

  if (res.listOnly) {
    console.log('=== Polyprism Snapshots ===');
    if (res.snapshots.length === 0) {
      console.log('  (none)');
      return;
    }
    for (const s of res.snapshots) {
      console.log(`  - ${s.id} | theme=${s.meta.activeTheme} | reason=${s.meta.reason} | ${s.meta.createdAt}`);
    }
    return;
  }

  console.log(`=== Polyprism Rollback${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Snapshot      : ${res.snapshotId}`);
  if (dryRun) {
    console.log(`Target Theme  : ${res.targetTheme}`);
  } else {
    console.log(`Restored Files: ${res.restoredFiles.join(', ')}`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Injection     : ${res.injectionStatus}`);
  }
}

/**
 * Run `uninstall`.
 * @param {string[]} args
 */
async function cmdUninstall(args) {
  const purgeUser = args.includes('--purge-user');
  const noPlugin = args.includes('--no-plugin');
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');
  const res = await runUninstall({ purgeUser, noPlugin, noInject, dryRun });

  console.log(`=== Polyprism Uninstall${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Live Targets  : ${res.liveTargets.length} cleaned`);
  console.log(`Shortcuts     : ${res.launcherRestore.restored.length} restored, ${res.launcherRestore.skipped.length} skipped`);
  console.log(
    `Workbench     : ${
      res.hostPlugin?.skipped
        ? 'skipped'
        : res.hostPlugin?.removed
          ? `removed (${res.hostPlugin.pluginDir})`
          : `not present (${res.hostPlugin?.pluginDir})`
    }`
  );
  console.log(`Purge User    : ${res.purgeUser}`);
}

/**
 * Run `plugin <install|sync|status|uninstall> [--dry-run]`.
 * @param {string[]} args
 */
async function cmdPlugin(args) {
  const sub = args[0] || 'status';
  const dryRun = args.includes('--dry-run');

  if (sub === 'install' || sub === 'sync') {
    const res = await runPluginInstall({ dryRun });
    console.log(`=== Polyprism Workbench Plugin ${sub === 'sync' ? 'Sync' : 'Install'}${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Plugin        : ${res.displayName} (${res.pluginName} v${res.version ?? '0.0.0'})`);
    console.log(`Directory     : ${res.pluginDir}`);
    console.log(`Native Themes : ${res.themesCount}`);
    console.log(`Sidecar Cmd   : ${res.sidecarCommand} [${res.sidecarStrategy}]`);
    if (res.warnings.length > 0) {
      for (const w of res.warnings) console.log(`Warning       : ${w}`);
    }
    return;
  }

  if (sub === 'status') {
    const st = await runPluginStatus();
    console.log('=== Polyprism Workbench Plugin Status ===');
    console.log(`Installed     : ${st.installed && st.manifestValid ? 'yes' : 'no'}`);
    console.log(`Directory     : ${st.pluginDir}`);
    if (st.installed) {
      console.log(`Display Name  : ${st.displayName ?? st.name ?? 'unknown'} (v${st.version ?? '0.0.0'})`);
      console.log(`Logo / Skill  : logo=${st.logoExists ? 'OK' : 'MISSING'}, skill=${st.skillExists ? 'OK' : 'MISSING'}`);
      console.log(`Native Themes : ${st.themesCount} (${st.themeFiles.join(', ') || 'none'})`);
      console.log(`Sidecar       : manifest=${st.sidecarManifestExists ? 'OK' : 'MISSING'}, cmd=${st.sidecarCommand ?? 'none'}, listening=${st.sidecarListening ? 'yes' : 'no'}`);
      console.log(`Pointer Match : ${st.pointerRootMatches ? 'yes' : `mismatch (${st.pointerRootDir})`}`);
      if (st.sidecarLastLine) console.log(`Sidecar Log   : ${st.sidecarLastLine}`);
    }
    return;
  }

  if (sub === 'uninstall' || sub === 'remove') {
    const res = await runPluginUninstall({ dryRun });
    console.log(`=== Polyprism Workbench Plugin Uninstall${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Directory     : ${res.pluginDir}`);
    console.log(`Removed       : ${res.removed ? (res.fullyRemoved ? 'yes' : 'deactivated (locked dirs pending exit)') : 'not present'}`);
    return;
  }

  console.error(`Unknown plugin subcommand: "${sub}"`);
  printHelp();
  process.exitCode = 1;
}

/**
 * Run `studio [--port <port>] [--watch] [--no-inject]`.
 * @param {string[]} args
 */
async function cmdStudio(args) {
  const portRaw = getFlagValue(args, '--port');
  const port = portRaw !== undefined ? Number.parseInt(portRaw, 10) : 47119;
  const watch = args.includes('--watch');
  const noInject = args.includes('--no-inject');

  const studio = await createStudioServer({ port, watch, noInject });
  console.log(`=== Polyprism Theme Studio ===`);
  console.log(`URL     : ${studio.url}`);
  console.log(`Watcher : ${studio.watcherActive ? 'active' : 'off'}`);
  console.log('Press Ctrl+C to stop.');

  await new Promise((resolveDone) => {
    const stop = async () => {
      await studio.close();
      resolveDone(undefined);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}

/**
 * Run `theme <list|check|compile|use|motion|import>`.
 * @param {string[]} args
 */
async function cmdTheme(args) {
  const sub = args[0];
  const themes = await loadAllThemes();

  if (sub === 'list') {
    console.log('=== Polyprism Themes ===');
    for (const item of themes) {
      console.log(
        `  - ${item.theme.id.padEnd(10)} | ${item.theme.appearance.padEnd(5)} | ${item.theme.name} (${item.source})`
      );
    }
    return;
  }

  if (sub === 'check') {
    const filterId = args[1] ? args[1].trim() : undefined;
    const selected = filterId ? themes.filter((t) => t.theme.id === filterId) : themes;
    if (selected.length === 0) {
      console.error(`Theme not found: "${filterId}"`);
      process.exitCode = 1;
      return;
    }

    let allPass = true;
    for (const item of selected) {
      const schemaRes = validateTheme(item.theme);
      if (!schemaRes.ok) {
        allPass = false;
        console.log(`[FAIL] ${item.theme?.id ?? item.filePath}: schema errors:`);
        for (const err of schemaRes.errors) console.log(`  - ${err}`);
        continue;
      }
      const wcag = auditThemeContrast(item.theme);
      if (!wcag.ok) allPass = false;
      console.log(`[${wcag.ok ? 'PASS' : 'FAIL'}] ${item.theme.id} (${item.theme.appearance})`);
      for (const check of wcag.checks) {
        const mark = check.pass ? 'OK  ' : 'FAIL';
        console.log(
          `  ${mark} ${check.pair.padEnd(36)} ${String(check.ratio).padStart(5)}:1 (min ${check.threshold}:1)`
        );
      }
    }
    if (!allPass) process.exitCode = 1;
    return;
  }

  if (sub === 'compile') {
    const rawId = args[1];
    if (!rawId || rawId.startsWith('--')) {
      console.error('Usage: node install.mjs theme compile <id> [--optical <prism|solid>] [--motion <off|subtle|expressive>] [--safe-mode]');
      process.exitCode = 1;
      return;
    }
    const id = rawId.trim();
    const safeMode = args.includes('--safe-mode');
    const opticalMode = /** @type {any} */ (getFlagValue(args, '--optical') ?? 'prism');
    const backdropMode = /** @type {any} */ (getFlagValue(args, '--backdrop') ?? 'gemini');
    const motionLevel = /** @type {any} */ (getFlagValue(args, '--motion') ?? 'subtle');
    const match = themes.find((t) => t.theme.id === rawId) || themes.find((t) => t.theme.id === id);
    if (!match) {
      console.error(`Theme not found: "${rawId}"`);
      process.exitCode = 1;
      return;
    }

    const tokenMap = await antigravityAdapter.loadTokenMap();
    const patchesCss = await antigravityAdapter.loadPatchesCss();
    const compiled = compileTheme({
      theme: match.theme,
      tokenMap,
      patchesCss,
      safeMode,
      motionLevel,
      opticalMode,
      backdropMode,
    });

    console.log(`=== Compiled Theme: ${compiled.themeId} (${compiled.appearance}) ===`);
    console.log(`Safe mode        : ${compiled.stats.safeMode}`);
    console.log(`Optical mode     : ${compiled.stats.opticalMode}`);
    console.log(`Backdrop mode    : ${compiled.stats.backdropMode}`);
    console.log(`Motion level     : ${compiled.stats.motionLevel}`);
    console.log(`Anti-FOUC bg     : ${compiled.antiFoucBg}`);
    console.log(`Polyprism vars   : ${compiled.stats.polyprismVarCount}`);
    console.log(`Mapped host vars : ${compiled.stats.mappedHostVarCount}`);
    console.log(`Main CSS bytes   : ${Buffer.byteLength(compiled.mainCss, 'utf8')}`);
    console.log(`Shadow CSS bytes : ${Buffer.byteLength(compiled.shadowCss, 'utf8')}`);
    if (compiled.stats.unknownTokenRefs.length > 0) {
      console.log(`Unknown refs     : ${compiled.stats.unknownTokenRefs.join(', ')}`);
    }
    return;
  }

  if (sub === 'use') {
    const id = args[1];
    if (!id || id.startsWith('--')) {
      console.error('Usage: node install.mjs theme use <id> [--safe-mode] [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const safeMode = args.includes('--safe-mode') ? true : undefined;
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeUse({ themeId: id, safeMode, noInject, dryRun });
    console.log(`=== Polyprism Theme Use${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme} (${res.appearance})`);
    console.log(`Motion        : ${res.motionLevel}`);
    console.log(`Safe mode     : ${res.safeMode}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'optical') {
    const mode = args[1];
    if (!mode || mode.startsWith('--')) {
      console.error('Usage: node install.mjs theme optical <prism|solid> [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeOptical({ mode, noInject, dryRun });
    console.log(`=== Polyprism Optical${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Optical Mode  : ${res.opticalMode}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'motion') {
    const level = args[1];
    if (!level || level.startsWith('--')) {
      console.error('Usage: node install.mjs theme motion <off|subtle|expressive> [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeMotion({ level, noInject, dryRun });
    console.log(`=== Polyprism Motion${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Motion Level  : ${res.motionLevel}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'backdrop') {
    const mode = args[1];
    if (!mode || mode.startsWith('--')) {
      console.error('Usage: node install.mjs theme backdrop <off|gemini|aurora|starfield|waves> [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeBackdrop({ mode, noInject, dryRun });
    console.log(`=== Polyprism Backdrop${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Backdrop Mode : ${res.backdropMode}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'beam') {
    const mode = args[1];
    if (!mode || mode.startsWith('--')) {
      console.error('Usage: node install.mjs theme beam <always|active|off> [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeBeam({ mode, noInject, dryRun });
    console.log(`=== Polyprism Composer Beam${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Beam Mode     : ${res.beamMode}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'wallpaper') {
    const mode = args[1];
    const pack = getFlagValue(args, '--pack');
    const filePath = getFlagValue(args, '--file');
    const opacityRaw = getFlagValue(args, '--opacity');
    const blurRaw = getFlagValue(args, '--blur');
    const scrimRaw = getFlagValue(args, '--scrim');
    const opacity = opacityRaw !== undefined ? Number(opacityRaw) : undefined;
    const blur = blurRaw !== undefined ? Number(blurRaw) : undefined;
    const scrim = scrimRaw !== undefined ? Number(scrimRaw) : undefined;
    if (!mode || mode.startsWith('--')) {
      console.error('Usage: node install.mjs theme wallpaper <off|image|video|custom> [--pack <id>] [--file <path>] [--opacity <n>] [--blur <n>] [--scrim <n>] [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeWallpaper({ mode, pack, filePath, opacity, blur, scrim, noInject, dryRun });
    console.log(`=== Polyprism Wallpaper${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Wallpaper     : ${res.wallpaperMode} [pack: ${res.wallpaperPack}]${res.wallpaperCustomPath ? ` (${res.wallpaperCustomPath})` : ''}`);
    console.log(`Opacity/Blur  : ${res.wallpaperOpacity} / ${res.wallpaperBlur}px / scrim ${res.wallpaperScrim}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'boot') {
    const action = args[1] || 'on';
    const pack = getFlagValue(args, '--pack');
    const volumeRaw = getFlagValue(args, '--volume');
    const volume = volumeRaw !== undefined ? Number(volumeRaw) : undefined;
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeBoot({ action, pack, volume, noInject, dryRun });
    console.log(`=== Polyprism Boot Intro${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Action        : ${res.action}`);
    console.log(`Pack          : ${res.wallpaperPack}`);
    console.log(`Boot Enabled  : ${res.bootEnabled ? 'on' : 'off'} (volume ${res.bootVolume})`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'home') {
    const raw = args[1];
    if (!raw || raw.startsWith('--')) {
      console.error('Usage: node install.mjs theme home <on|off> [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const normalized = raw.trim().toLowerCase();
    if (!['on', 'off', 'true', 'false'].includes(normalized)) {
      console.error(`Invalid home flag "${raw}". Use on or off.`);
      process.exitCode = 1;
      return;
    }
    const enabled = normalized === 'on' || normalized === 'true';
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeHome({ enabled, noInject, dryRun });
    console.log(`=== Polyprism New Chat Home${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Home Studio   : ${res.homeEnhance ? 'on' : 'off'}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'locale') {
    const raw = args[1];
    if (!raw || raw.startsWith('--')) {
      console.error('Usage: node install.mjs theme locale <zh-CN|en> [--no-inject] [--dry-run]');
      process.exitCode = 1;
      return;
    }
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeLocale({ locale: raw, noInject, dryRun });
    console.log(`=== Polyprism Locale${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Active Theme  : ${res.activeTheme}`);
    console.log(`Locale        : ${res.locale}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  if (sub === 'system') {
    const raw = args[1];
    const normalized = raw && !raw.startsWith('--') ? raw.trim().toLowerCase() : undefined;
    if (normalized !== undefined && !['on', 'off', 'true', 'false'].includes(normalized)) {
      console.error(`Invalid system flag "${raw}". Use on or off.`);
      process.exitCode = 1;
      return;
    }
    const followSystem = normalized !== undefined ? (normalized === 'on' || normalized === 'true') : undefined;
    const lightTheme = getFlagValue(args, '--light');
    const darkTheme = getFlagValue(args, '--dark');
    const noInject = args.includes('--no-inject');
    const dryRun = args.includes('--dry-run');
    const res = await runThemeSystem({ followSystem, lightTheme, darkTheme, noInject, dryRun });
    console.log(`=== Polyprism Day/Night Pairing${dryRun ? ' (dry-run)' : ''} ===`);
    console.log(`Follow System : ${res.followSystem ? 'on' : 'off'}`);
    console.log(`Light Theme   : ${res.lightTheme}`);
    console.log(`Dark Theme    : ${res.darkTheme}`);
    console.log(`Injection     : ${res.injectionStatus}`);
    return;
  }

  console.error(`Unknown theme subcommand: "${sub ?? ''}"`);
  printHelp();
  process.exitCode = 1;
}

async function cmdMedia(args) {
  const sub = args[0] || 'list';
  const userDir = getFlagValue(args, '--user-dir');

  if (sub === 'list') {
    const packs = await listMediaPacks();
    console.log('=== Polyprism Media & Animation Packs ===');
    for (const p of packs) {
      const flags = [
        p.readyPreview ? 'preview:OK' : 'preview:-',
        p.readyLoop ? 'loop:OK' : 'loop:-',
        p.readyIntro ? 'intro:OK' : 'intro:-',
      ].join(' ');
      console.log(`- ${p.id.padEnd(9)} ${p.name} [${p.license}] (${flags})`);
    }
    return;
  }

  if (sub === 'server') {
    const act = args[1] || 'status';
    const portRaw = getFlagValue(args, '--port');
    const port = portRaw !== undefined ? Number.parseInt(portRaw, 10) : DEFAULT_MEDIA_PORT;

    if (act === 'start') {
      const st = await ensureMediaServerRunning({ userDir, port });
      console.log('=== Polyprism Media Server Start ===');
      console.log(`Running       : ${st.running}`);
      console.log(`URL           : ${st.url ?? 'unavailable'}`);
      console.log(`PID           : ${st.pid ?? 'none'}`);
      return;
    }
    if (act === 'stop') {
      const st = await stopMediaServer(userDir);
      console.log('=== Polyprism Media Server Stop ===');
      console.log(`Stopped       : ${st.stopped} (PID ${st.pid ?? 'none'})`);
      return;
    }
    if (act === 'status') {
      const st = await getMediaServerStatus(userDir);
      console.log('=== Polyprism Media Server Status ===');
      console.log(`Running       : ${st.running ? `yes (${st.url}, PID ${st.pid})` : 'no'}`);
      return;
    }
    if (act === 'run') {
      const handle = await startMediaServerInProcess({ port, userDir });
      console.log(`Media server listening on ${handle.url}`);
      await new Promise((resolveDone) => {
        const stop = async () => {
          await handle.close();
          resolveDone(undefined);
        };
        process.once('SIGINT', stop);
        process.once('SIGTERM', stop);
      });
      return;
    }
  }

  console.error(`Unknown media subcommand: "${sub}"`);
  printHelp();
  process.exitCode = 1;
}

async function cmdDaemon(args) {
  const sub = args[0] || 'status';
  const userDir = getFlagValue(args, '--user-dir');
  const intervalRaw = getFlagValue(args, '--interval');
  const pollIntervalMs = intervalRaw !== undefined ? Number.parseInt(intervalRaw, 10) : 2500;

  if (sub === 'start') {
    const res = await startDaemon({ userDir, pollIntervalMs });
    console.log('=== Polyprism Daemon Start ===');
    console.log(`Status        : ${res.alreadyRunning ? 'already running' : 'started'}`);
    console.log(`PID           : ${res.pid}`);
    console.log(`PID File      : ${res.pidPath}`);
    return;
  }

  if (sub === 'stop') {
    const res = await stopDaemon(userDir);
    console.log('=== Polyprism Daemon Stop ===');
    console.log(
      `Status        : ${res.stopped ? `stopped PID ${res.pid}` : res.staleCleaned ? 'cleaned stale pid' : 'not running'}`
    );
    return;
  }

  if (sub === 'status') {
    const st = await getDaemonStatus(userDir);
    console.log('=== Polyprism Daemon Status ===');
    console.log(`Running       : ${st.running ? `yes (PID ${st.pid})` : 'no'}`);
    if (st.stalePid !== null) {
      console.log(`Stale PID     : ${st.stalePid}`);
    }
    if (st.status) {
      console.log(`Theme         : ${st.status.activeTheme ?? 'unknown'}`);
      console.log(`Last Tick     : ${st.status.lastTickAt ?? 'never'}`);
      console.log(`Inject Count  : ${st.status.injectCount ?? 0}`);
      console.log(`Last Port     : ${st.status.lastPort ?? 'none'}`);
      if (st.status.lastError) console.log(`Last Error    : ${st.status.lastError}`);
    }
    return;
  }

  if (sub === 'run') {
    const daemon = createAutoInjectDaemon({ userDir, pollIntervalMs });
    await daemon.start();
    await new Promise((resolveDone) => {
      const stop = async () => {
        await daemon.stop();
        resolveDone(undefined);
      };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
    });
    return;
  }

  console.error(`Unknown daemon subcommand: "${sub}"`);
  printHelp();
  process.exitCode = 1;
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    printHelp();
    return;
  }

  const dispatch = {
    doctor: () => cmdDoctor(),
    probe: () => cmdProbe(args.slice(1)),
    install: () => cmdInstall(args.slice(1)),
    verify: () => cmdVerify(args.slice(1)),
    relaunch: () => cmdRelaunch(args.slice(1)),
    upgrade: () => cmdUpgrade(args.slice(1)),
    rollback: () => cmdRollback(args.slice(1)),
    uninstall: () => cmdUninstall(args.slice(1)),
    plugin: () => cmdPlugin(args.slice(1)),
    daemon: () => cmdDaemon(args.slice(1)),
    media: () => cmdMedia(args.slice(1)),
    studio: () => cmdStudio(args.slice(1)),
    theme: () => cmdTheme(args.slice(1)),
  };

  const handler = /** @type {Record<string, () => Promise<void>>} */ (dispatch)[cmd];
  if (handler) {
    await handler();
    return;
  }

  console.error(`Unknown command: "${cmd}"`);
  printHelp();
  process.exitCode = 1;
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
