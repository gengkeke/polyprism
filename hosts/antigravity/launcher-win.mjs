/**
 * Windows `.lnk` launcher inspector, byte-exact backup/restore, and debug flag manager.
 * @module hosts/antigravity/launcher-win
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const DEBUG_FLAG_RE = /--remote-debugging-port(?:=\d+|\s+\d+)?/i;
const MANIFEST_FILENAME = 'manifest.json';

/**
 * Compute hex SHA-256 digest of a file's exact raw bytes.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
export async function sha256File(filePath) {
  const buf = await readFile(filePath);
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * Execute a PowerShell script with environment variables (no string-interpolated paths).
 * @param {string} script
 * @param {Record<string, string>} envVars
 * @returns {Promise<string>}
 */
async function runPowerShell(script, envVars = {}) {
  const wrapped = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n$ErrorActionPreference = 'Stop'\n${script}`;
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', wrapped],
    {
      env: { ...process.env, ...envVars },
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    }
  );
  return stdout.trim();
}

/**
 * Inspect a Windows `.lnk` shortcut via `WScript.Shell`.
 * @param {string} lnkPath
 * @returns {Promise<{
 *   path: string,
 *   targetPath: string,
 *   arguments: string,
 *   workingDirectory: string,
 *   hasDebugFlag: boolean,
 *   debugFlagMatch: string | null
 * }>}
 */
export async function inspectShortcut(lnkPath) {
  const psScript = `
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($env:POLYPRISM_LNK_PATH)
[PSCustomObject]@{
  path = $env:POLYPRISM_LNK_PATH
  targetPath = $sc.TargetPath
  arguments = $sc.Arguments
  workingDirectory = $sc.WorkingDirectory
} | ConvertTo-Json -Compress
`;
  const out = await runPowerShell(psScript, { POLYPRISM_LNK_PATH: lnkPath });
  const parsed = JSON.parse(out);
  const args = String(parsed.arguments ?? '');
  const match = args.match(DEBUG_FLAG_RE);
  return {
    path: lnkPath,
    targetPath: String(parsed.targetPath ?? ''),
    arguments: args,
    workingDirectory: String(parsed.workingDirectory ?? ''),
    hasDebugFlag: Boolean(match),
    debugFlagMatch: match ? match[0] : null,
  };
}

/**
 * Update a Windows `.lnk` shortcut's `Arguments` property via `WScript.Shell`.
 * @param {string} lnkPath
 * @param {string} nextArgs
 */
async function setShortcutArguments(lnkPath, nextArgs) {
  const psScript = `
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($env:POLYPRISM_LNK_PATH)
$sc.Arguments = $env:POLYPRISM_LNK_ARGS
$sc.Save()
`;
  await runPowerShell(psScript, {
    POLYPRISM_LNK_PATH: lnkPath,
    POLYPRISM_LNK_ARGS: nextArgs,
  });
}

/**
 * Load backup manifest JSON from `backupDir`.
 * @param {string} backupDir
 * @returns {Promise<{ schemaVersion: number, entries: Array<Record<string, any>> }>}
 */
async function loadManifest(backupDir) {
  const manifestPath = join(backupDir, MANIFEST_FILENAME);
  try {
    const raw = await readFile(manifestPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      schemaVersion: 1,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'ENOENT') {
      return { schemaVersion: 1, entries: [] };
    }
    throw err;
  }
}

/**
 * Save backup manifest JSON (or delete when empty).
 * @param {string} backupDir
 * @param {{ schemaVersion: number, entries: Array<Record<string, any>> }} manifest
 */
async function saveManifest(backupDir, manifest) {
  const manifestPath = join(backupDir, MANIFEST_FILENAME);
  if (manifest.entries.length === 0) {
    await rm(manifestPath, { force: true });
    return;
  }
  await mkdir(backupDir, { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

/**
 * Sanitize a shortcut basename for safe backup file naming.
 * @param {string} filePath
 * @returns {string}
 */
function safeBackupFilename(filePath, sha256) {
  const base = basename(filePath).replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${sha256.slice(0, 12)}-${base}`;
}

/**
 * Patch `.lnk` shortcuts to include `--remote-debugging-port=0`, backing up exact original bytes first.
 * Existing shortcuts that already contain `--remote-debugging-port` are marked `already_configured`
 * and never backed up or overwritten.
 * @param {{
 *   shortcutPaths: string[],
 *   backupDir: string,
 *   flag?: string,
 *   dryRun?: boolean
 * }} options
 * @returns {Promise<{ results: Array<Record<string, any>>, manifestPath: string }>}
 */
export async function patchShortcuts({
  shortcutPaths,
  backupDir,
  flag = '--remote-debugging-port=0',
  dryRun = false,
}) {
  const manifest = await loadManifest(backupDir);
  const results = [];

  for (const lnkPath of shortcutPaths) {
    const info = await inspectShortcut(lnkPath);
    if (info.hasDebugFlag) {
      results.push({
        path: lnkPath,
        status: 'already_configured',
        arguments: info.arguments,
      });
      continue;
    }

    const originalArgs = info.arguments.trim();
    const nextArgs = originalArgs ? `${originalArgs} ${flag}` : flag;

    if (dryRun) {
      results.push({
        path: lnkPath,
        status: 'would_patch',
        originalArgs,
        nextArgs,
      });
      continue;
    }

    await mkdir(backupDir, { recursive: true });

    // Preserve existing backup entry if this shortcut was already backed up earlier
    let entry = manifest.entries.find(
      (e) => e.originalPath.toLowerCase() === lnkPath.toLowerCase()
    );

    if (!entry) {
      const rawBytes = await readFile(lnkPath);
      const sha256 = createHash('sha256').update(rawBytes).digest('hex');
      const backupName = safeBackupFilename(lnkPath, sha256);
      const backupFile = join(backupDir, backupName);
      await writeFile(backupFile, rawBytes);
      const verifiedSha = await sha256File(backupFile);
      if (verifiedSha !== sha256) {
        throw new Error(`Backup checksum mismatch for ${lnkPath}`);
      }

      entry = {
        originalPath: lnkPath,
        backupFile,
        sha256,
        originalArgs,
        addedFlag: flag,
        backedUpAt: new Date().toISOString(),
      };
      manifest.entries.push(entry);
      // Persist manifest BEFORE modifying the shortcut
      await saveManifest(backupDir, manifest);
    }

    await setShortcutArguments(lnkPath, nextArgs);
    results.push({
      path: lnkPath,
      status: 'patched',
      backupFile: entry.backupFile,
      sha256: entry.sha256,
      originalArgs,
      nextArgs,
    });
  }

  return {
    results,
    manifestPath: join(backupDir, MANIFEST_FILENAME),
  };
}

/**
 * Restore all shortcuts recorded in `<backupDir>/manifest.json` byte-for-byte.
 * @param {{ backupDir: string, dryRun?: boolean }} options
 * @returns {Promise<{ restored: Array<Record<string, any>>, skipped: Array<Record<string, any>> }>}
 */
export async function restoreShortcuts({ backupDir, dryRun = false }) {
  const manifest = await loadManifest(backupDir);
  if (manifest.entries.length === 0) {
    return { restored: [], skipped: [] };
  }

  const restored = [];
  const skipped = [];
  const remaining = [];

  for (const entry of manifest.entries) {
    try {
      const backupBytes = await readFile(entry.backupFile);
      const backupSha = createHash('sha256').update(backupBytes).digest('hex');
      if (backupSha !== entry.sha256) {
        skipped.push({
          path: entry.originalPath,
          reason: `Backup checksum mismatch (expected ${entry.sha256}, got ${backupSha})`,
        });
        remaining.push(entry);
        continue;
      }

      if (dryRun) {
        restored.push({
          path: entry.originalPath,
          status: 'would_restore',
          sha256: entry.sha256,
        });
        remaining.push(entry);
        continue;
      }

      await writeFile(entry.originalPath, backupBytes);
      const restoredSha = await sha256File(entry.originalPath);
      if (restoredSha !== entry.sha256) {
        throw new Error(`Restored shortcut SHA-256 mismatch for ${entry.originalPath}`);
      }
      await rm(entry.backupFile, { force: true });
      restored.push({
        path: entry.originalPath,
        status: 'restored',
        sha256: restoredSha,
      });
    } catch (err) {
      skipped.push({
        path: entry.originalPath,
        reason: err instanceof Error ? err.message : String(err),
      });
      remaining.push(entry);
    }
  }

  if (!dryRun) {
    await saveManifest(backupDir, { schemaVersion: 1, entries: remaining });
  }

  return { restored, skipped };
}

/**
 * Verify all shortcut backup entries exist and match their recorded SHA-256 checksums.
 * @param {{ backupDir: string }} options
 * @returns {Promise<{ ok: boolean, count: number, issues: Array<{ path: string, reason: string }> }>}
 */
export async function verifyBackupManifest({ backupDir }) {
  const manifest = await loadManifest(backupDir);
  const issues = [];

  for (const entry of manifest.entries) {
    try {
      const actualSha = await sha256File(entry.backupFile);
      if (actualSha !== entry.sha256) {
        issues.push({
          path: entry.originalPath,
          reason: `Checksum mismatch (expected ${entry.sha256}, got ${actualSha})`,
        });
      }
    } catch (err) {
      issues.push({
        path: entry.originalPath,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    ok: issues.length === 0,
    count: manifest.entries.length,
    issues,
  };
}
