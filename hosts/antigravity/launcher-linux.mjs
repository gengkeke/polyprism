/**
 * Linux `.desktop` launcher inspector, byte-exact backup/restore, and debug flag manager.
 * @module hosts/antigravity/launcher-linux
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const LINUX_MANIFEST_FILENAME = 'linux-manifest.json';
const DEBUG_FLAG_RE = /--remote-debugging-port(?:=\d+|\s+\d+)?/i;

/**
 * Compute hex SHA-256 digest of a file's exact raw bytes.
 * @param {string} filePath
 * @returns {Promise<string>}
 */
async function sha256File(filePath) {
  const buf = await readFile(filePath);
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * Insert a CLI flag into a `.desktop` `Exec=` value before field codes (`%U`, `%u`, `%F`, `%f`).
 * @param {string} execValue
 * @param {string} flag
 * @returns {string}
 */
export function appendFlagToExecLine(execValue, flag = '--remote-debugging-port=0') {
  const trimmed = String(execValue ?? '').trim();
  if (!trimmed) return flag;
  if (DEBUG_FLAG_RE.test(trimmed)) return trimmed;

  const fieldCodeMatch = trimmed.match(/\s+(%[uUfFdDnNickvm])$/);
  if (fieldCodeMatch && fieldCodeMatch.index !== undefined) {
    const prefix = trimmed.slice(0, fieldCodeMatch.index);
    const code = fieldCodeMatch[1];
    return `${prefix} ${flag} ${code}`;
  }
  return `${trimmed} ${flag}`;
}

/**
 * Inspect a Linux `.desktop` file for `Exec=` lines and debug port flags.
 * @param {string} desktopPath
 */
export async function inspectDesktopEntry(desktopPath) {
  const raw = await readFile(desktopPath, 'utf8');
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const execLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /^\s*Exec\s*=/.test(line));

  const primaryExec = execLines[0]?.line.replace(/^\s*Exec\s*=\s*/, '') ?? '';
  const match = primaryExec.match(DEBUG_FLAG_RE);
  return {
    path: desktopPath,
    exec: primaryExec,
    execLineCount: execLines.length,
    hasDebugFlag: Boolean(match),
    debugFlagMatch: match ? match[0] : null,
  };
}

/**
 * Load Linux `.desktop` backup manifest.
 * @param {string} backupDir
 * @returns {Promise<{ schemaVersion: number, entries: Array<Record<string, any>> }>}
 */
async function loadLinuxManifest(backupDir) {
  const manifestPath = join(backupDir, LINUX_MANIFEST_FILENAME);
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
 * Save Linux `.desktop` backup manifest (or delete when empty).
 * @param {string} backupDir
 * @param {{ schemaVersion: number, entries: Array<Record<string, any>> }} manifest
 */
async function saveLinuxManifest(backupDir, manifest) {
  const manifestPath = join(backupDir, LINUX_MANIFEST_FILENAME);
  if (manifest.entries.length === 0) {
    await rm(manifestPath, { force: true });
    return;
  }
  await mkdir(backupDir, { recursive: true });
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

/**
 * Patch Linux `.desktop` entries with `--remote-debugging-port=0`, backing up exact bytes first.
 * @param {{
 *   desktopPaths: string[],
 *   backupDir: string,
 *   flag?: string,
 *   dryRun?: boolean
 * }} options
 */
export async function patchDesktopEntries({
  desktopPaths,
  backupDir,
  flag = '--remote-debugging-port=0',
  dryRun = false,
}) {
  const manifest = await loadLinuxManifest(backupDir);
  const results = [];

  for (const desktopPath of desktopPaths) {
    const info = await inspectDesktopEntry(desktopPath);
    if (info.hasDebugFlag) {
      results.push({
        path: desktopPath,
        status: 'already_configured',
        exec: info.exec,
      });
      continue;
    }

    const rawOriginal = await readFile(desktopPath);
    const eol = rawOriginal.toString('utf8').includes('\r\n') ? '\r\n' : '\n';
    const lines = rawOriginal.toString('utf8').replace(/\r\n/g, '\n').split('\n');
    const updatedLines = lines.map((line) => {
      if (!/^\s*Exec\s*=/.test(line)) return line;
      const eqIdx = line.indexOf('=');
      const lhs = line.slice(0, eqIdx + 1);
      const rhs = line.slice(eqIdx + 1);
      return `${lhs}${appendFlagToExecLine(rhs, flag)}`;
    });

    if (dryRun) {
      results.push({
        path: desktopPath,
        status: 'would_patch',
        originalExec: info.exec,
        nextExec: appendFlagToExecLine(info.exec, flag),
      });
      continue;
    }

    await mkdir(backupDir, { recursive: true });
    let entry = manifest.entries.find((e) => e.originalPath === desktopPath);
    if (!entry) {
      const sha256 = createHash('sha256').update(rawOriginal).digest('hex');
      const safeName = basename(desktopPath).replace(/[^a-zA-Z0-9._-]/g, '_');
      const backupFile = join(backupDir, `${sha256.slice(0, 12)}-${safeName}`);
      await writeFile(backupFile, rawOriginal);
      entry = {
        originalPath: desktopPath,
        backupFile,
        sha256,
        addedFlag: flag,
        backedUpAt: new Date().toISOString(),
      };
      manifest.entries.push(entry);
      await saveLinuxManifest(backupDir, manifest);
    }

    await writeFile(desktopPath, updatedLines.join(eol), 'utf8');
    results.push({
      path: desktopPath,
      status: 'patched',
      backupFile: entry.backupFile,
      sha256: entry.sha256,
    });
  }

  return {
    results,
    manifestPath: join(backupDir, LINUX_MANIFEST_FILENAME),
  };
}

/**
 * Restore all backed-up Linux `.desktop` files byte-for-byte.
 * @param {{ backupDir: string, dryRun?: boolean }} options
 */
export async function restoreDesktopEntries({ backupDir, dryRun = false }) {
  const manifest = await loadLinuxManifest(backupDir);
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
        restored.push({ path: entry.originalPath, status: 'would_restore', sha256: entry.sha256 });
        remaining.push(entry);
        continue;
      }

      await writeFile(entry.originalPath, backupBytes);
      const restoredSha = await sha256File(entry.originalPath);
      if (restoredSha !== entry.sha256) {
        throw new Error(`Restored .desktop SHA-256 mismatch for ${entry.originalPath}`);
      }
      await rm(entry.backupFile, { force: true });
      restored.push({ path: entry.originalPath, status: 'restored', sha256: restoredSha });
    } catch (err) {
      skipped.push({
        path: entry.originalPath,
        reason: err instanceof Error ? err.message : String(err),
      });
      remaining.push(entry);
    }
  }

  if (!dryRun) {
    await saveLinuxManifest(backupDir, { schemaVersion: 1, entries: remaining });
  }

  return { restored, skipped };
}

/**
 * Verify Linux `.desktop` backup manifest checksums.
 * @param {{ backupDir: string }} options
 */
export async function verifyLinuxBackupManifest({ backupDir }) {
  const manifest = await loadLinuxManifest(backupDir);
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
