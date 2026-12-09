#!/usr/bin/env node
/**
 * Polyprism CLI (Phase 2: full lifecycle, motion system, VS Code importer, cross-platform launchers, and Studio).
 * @module install
 */

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listTargets } from './core/cdp.mjs';
import { compileTheme } from './core/compiler.mjs';
import { auditThemeContrast, validateTheme } from './core/schema.mjs';
import { loadAllThemes } from './core/themes.mjs';
import { antigravityAdapter } from './hosts/antigravity/adapter.mjs';
import { inspectDesktopEntry } from './hosts/antigravity/launcher-linux.mjs';
import { inspectShortcut } from './hosts/antigravity/launcher-win.mjs';
import {
  runInstall,
  runRelaunch,
  runRollback,
  runThemeImport,
  runThemeMotion,
  runThemeUse,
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
  console.log(`Polyprism CLI (v0.1.0 - Phase 2)

Usage:
  node install.mjs doctor
  node install.mjs probe [--smoke-test]
  node install.mjs install [--theme <id>] [--motion <off|subtle|expressive>] [--safe-mode] [--no-launcher] [--include-ide] [--no-inject] [--dry-run]
  node install.mjs verify [--safe-mode] [--offline]
  node install.mjs relaunch [--dry-run]
  node install.mjs upgrade [--no-inject] [--dry-run]
  node install.mjs rollback [<snapshot-id> | --list] [--restore-launcher] [--no-inject] [--dry-run]
  node install.mjs uninstall [--purge-user] [--dry-run]
  node install.mjs studio [--port <port>] [--watch] [--no-inject]
  node install.mjs theme list
  node install.mjs theme check [id]
  node install.mjs theme compile <id> [--motion <off|subtle|expressive>] [--safe-mode]
  node install.mjs theme use <id> [--safe-mode] [--no-inject] [--dry-run]
  node install.mjs theme motion <off|subtle|expressive> [--no-inject] [--dry-run]
  node install.mjs theme import <file> [--id <id>] [--name <name>] [--save] [--no-auto-fix]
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
  const themeId = getFlagValue(args, '--theme') ?? 'ink';
  const motionLevel = /** @type {any} */ (getFlagValue(args, '--motion') ?? 'subtle');
  const safeMode = args.includes('--safe-mode');
  const noLauncher = args.includes('--no-launcher');
  const includeIde = args.includes('--include-ide');
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');

  const res = await runInstall({
    themeId,
    motionLevel,
    safeMode,
    noLauncher,
    includeIde,
    noInject,
    dryRun,
  });

  console.log(`=== Polyprism Install${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Theme         : ${res.themeId} (${res.appearance}) [WCAG AA: ${res.wcagPass ? 'PASS' : 'FAIL'}]`);
  console.log(`Motion        : ${res.motionLevel}`);
  console.log(`Safe mode     : ${res.safeMode}`);
  console.log(`Config        : ${res.configPath}`);
  console.log(`Custom CSS    : ${res.customCssPath}`);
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
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');
  const res = await runUpgrade({ noInject, dryRun });
  console.log(`=== Polyprism Upgrade${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Active Theme  : ${res.activeTheme}`);
  console.log(`Snapshot      : ${res.snapshotId ?? '(none in dry-run)'}`);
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
  const noInject = args.includes('--no-inject');
  const dryRun = args.includes('--dry-run');
  const res = await runUninstall({ purgeUser, noInject, dryRun });

  console.log(`=== Polyprism Uninstall${dryRun ? ' (dry-run)' : ''} ===`);
  console.log(`Live Targets  : ${res.liveTargets.length} cleaned`);
  console.log(`Shortcuts     : ${res.launcherRestore.restored.length} restored, ${res.launcherRestore.skipped.length} skipped`);
  console.log(`Purge User    : ${res.purgeUser}`);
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
    const filterId = args[1];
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
    const id = args[1];
    if (!id || id.startsWith('--')) {
      console.error('Usage: node install.mjs theme compile <id> [--motion <off|subtle|expressive>] [--safe-mode]');
      process.exitCode = 1;
      return;
    }
    const safeMode = args.includes('--safe-mode');
    const motionLevel = /** @type {any} */ (getFlagValue(args, '--motion') ?? 'subtle');
    const match = themes.find((t) => t.theme.id === id);
    if (!match) {
      console.error(`Theme not found: "${id}"`);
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
    });

    console.log(`=== Compiled Theme: ${compiled.themeId} (${compiled.appearance}) ===`);
    console.log(`Safe mode        : ${compiled.stats.safeMode}`);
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

  if (sub === 'import') {
    const filePath = args[1];
    if (!filePath || filePath.startsWith('--')) {
      console.error('Usage: node install.mjs theme import <file> [--id <id>] [--name <name>] [--save] [--no-auto-fix]');
      process.exitCode = 1;
      return;
    }
    const id = getFlagValue(args, '--id');
    const name = getFlagValue(args, '--name');
    const save = args.includes('--save');
    const autoFixContrast = !args.includes('--no-auto-fix');
    const res = await runThemeImport({ filePath, id, name, save, autoFixContrast });

    console.log('=== Polyprism VS Code Theme Import ===');
    console.log(`Source        : ${res.sourcePath}`);
    console.log(`Theme ID      : ${res.theme.id} (${res.theme.appearance})`);
    console.log(`WCAG AA       : ${res.wcag.ok ? 'PASS' : 'FAIL'}`);
    console.log(`Mapped Keys   : ${res.mappedVsCodeKeys.length}`);
    console.log(`Adjustments   : ${res.adjustments.length}`);
    for (const adj of res.adjustments) {
      console.log(`  - ${adj.token}: ${adj.from} -> ${adj.to} (${adj.reason})`);
    }
    if (res.savedPath) {
      console.log(`Saved To      : ${res.savedPath}`);
    }
    return;
  }

  console.error(`Unknown theme subcommand: "${sub ?? ''}"`);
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
