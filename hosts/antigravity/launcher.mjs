/**
 * Unified cross-platform launcher facade (Windows `.lnk`, macOS `.app` wrapper, Linux `.desktop`).
 * @module hosts/antigravity/launcher
 */

import { patchDesktopEntries, restoreDesktopEntries, verifyLinuxBackupManifest } from './launcher-linux.mjs';
import { createMacWrapper, restoreMacWrappers, verifyMacBackupManifest } from './launcher-mac.mjs';
import { patchShortcuts, restoreShortcuts, verifyBackupManifest } from './launcher-win.mjs';

/**
 * Patch/configure host launchers for the active platform (`win32`, `darwin`, `linux`).
 * @param {{
 *   platform?: NodeJS.Platform,
 *   env: import('../../core/types.mjs').HostEnvironmentInfo,
 *   backupDir: string,
 *   includeIde?: boolean,
 *   dryRun?: boolean
 * }} options
 */
export async function patchHostLaunchers({
  platform = process.platform,
  env,
  backupDir,
  includeIde = false,
  dryRun = false,
}) {
  if (platform === 'win32') {
    const shortcutPaths = (env?.shortcuts ?? [])
      .filter((s) => (includeIde ? true : s.kind === 'antigravity'))
      .map((s) => s.path);
    return patchShortcuts({ shortcutPaths, backupDir, dryRun });
  }

  if (platform === 'darwin') {
    return createMacWrapper({
      targetApp: env?.executablePath || '/Applications/Antigravity.app',
      backupDir,
      dryRun,
    });
  }

  if (platform === 'linux') {
    const desktopPaths = (env?.shortcuts ?? [])
      .filter((s) => (includeIde ? true : s.kind === 'antigravity'))
      .map((s) => s.path);
    return patchDesktopEntries({ desktopPaths, backupDir, dryRun });
  }

  return { results: [], manifestPath: null };
}

/**
 * Restore all backed-up host launchers for the active platform.
 * @param {{ platform?: NodeJS.Platform, backupDir: string, dryRun?: boolean }} options
 */
export async function restoreHostLaunchers({
  platform = process.platform,
  backupDir,
  dryRun = false,
}) {
  if (platform === 'win32') {
    return restoreShortcuts({ backupDir, dryRun });
  }
  if (platform === 'darwin') {
    return restoreMacWrappers({ backupDir, dryRun });
  }
  if (platform === 'linux') {
    return restoreDesktopEntries({ backupDir, dryRun });
  }
  return { restored: [], skipped: [] };
}

/**
 * Verify launcher backup integrity for the active platform.
 * @param {{ platform?: NodeJS.Platform, backupDir: string }} options
 */
export async function verifyHostLauncherBackups({
  platform = process.platform,
  backupDir,
}) {
  if (platform === 'win32') {
    return verifyBackupManifest({ backupDir });
  }
  if (platform === 'darwin') {
    return verifyMacBackupManifest({ backupDir });
  }
  if (platform === 'linux') {
    return verifyLinuxBackupManifest({ backupDir });
  }
  return { ok: true, count: 0, issues: [] };
}
