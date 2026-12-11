/**
 * User configuration, marker-block CSS synchronization, and snapshot management.
 * @module core/state
 */

import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeMarkerBlock, upsertMarkerBlock } from './markers.mjs';
import { DEFAULT_DARK_THEME_ID, DEFAULT_LIGHT_THEME_ID } from './themes.mjs';

const DEFAULT_USER_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'user');

export const CONFIG_SCHEMA_VERSION = 1;

export const DEFAULT_CONFIG = Object.freeze({
  schemaVersion: CONFIG_SCHEMA_VERSION,
  host: 'antigravity',
  activeTheme: DEFAULT_DARK_THEME_ID,
  followSystem: false,
  lightTheme: DEFAULT_LIGHT_THEME_ID,
  darkTheme: DEFAULT_DARK_THEME_ID,
  safeMode: false,
  motionEnabled: true,
  motionLevel: 'subtle',
  opticalMode: 'prism',
  backdropMode: 'gemini',
  beamMode: 'always',
  wallpaperMode: 'off',
  wallpaperPack: 'starwind',
  wallpaperCustomPath: null,
  wallpaperOpacity: 0.72,
  wallpaperBlur: 0,
  wallpaperScrim: 0,
  bootEnabled: false,
  bootVolume: 0.8,
  homeEnhance: true,
  locale: 'zh-CN',
  yieldOnNativeAppearanceChange: true,
  installedAt: null,
  updatedAt: null,
});

/**
 * Resolve managed paths under `userDir`.
 * @param {string} [userDir]
 * @returns {{
 *   userDir: string,
 *   configPath: string,
 *   customCssPath: string,
 *   themesDir: string,
 *   backupsDir: string,
 *   shortcutsBackupDir: string,
 *   snapshotsDir: string,
 *   daemonPidPath: string,
 *   daemonStatusPath: string
 * }}
 */
export function getUserPaths(userDir = DEFAULT_USER_DIR) {
  const root = resolve(userDir);
  const backupsDir = join(root, 'backups');
  return {
    userDir: root,
    configPath: join(root, 'config.json'),
    customCssPath: join(root, 'custom.css'),
    themesDir: join(root, 'themes'),
    backupsDir,
    shortcutsBackupDir: join(backupsDir, 'shortcuts'),
    snapshotsDir: join(root, 'snapshots'),
    daemonPidPath: join(root, 'daemon.pid'),
    daemonStatusPath: join(root, 'daemon-status.json'),
  };
}

/**
 * Ensure user workspace subdirectories exist.
 * @param {string} [userDir]
 */
export async function ensureUserDirs(userDir = DEFAULT_USER_DIR) {
  const paths = getUserPaths(userDir);
  await mkdir(paths.userDir, { recursive: true });
  await mkdir(paths.themesDir, { recursive: true });
  await mkdir(paths.backupsDir, { recursive: true });
  await mkdir(paths.shortcutsBackupDir, { recursive: true });
  await mkdir(paths.snapshotsDir, { recursive: true });
  return paths;
}

/**
 * Write a file atomically using a temporary sibling file and rename.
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
 * Read `user/config.json` merged with `DEFAULT_CONFIG`.
 * @param {string} [userDir]
 * @returns {Promise<{ exists: boolean, config: typeof DEFAULT_CONFIG & Record<string, any>, configPath: string }>}
 */
export async function loadConfig(userDir = DEFAULT_USER_DIR) {
  const { configPath } = getUserPaths(userDir);
  try {
    const raw = await readFile(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      exists: true,
      configPath,
      config: { ...DEFAULT_CONFIG, ...parsed },
    };
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'ENOENT') {
      return {
        exists: false,
        configPath,
        config: { ...DEFAULT_CONFIG },
      };
    }
    throw err;
  }
}

/**
 * Merge and persist `user/config.json` atomically.
 * @param {string} userDir
 * @param {Record<string, unknown>} patch
 * @returns {Promise<{ configPath: string, config: typeof DEFAULT_CONFIG & Record<string, any> }>}
 */
export async function saveConfig(userDir = DEFAULT_USER_DIR, patch = {}) {
  const paths = await ensureUserDirs(userDir);
  const { config: current } = await loadConfig(userDir);
  const now = new Date().toISOString();
  const next = {
    ...DEFAULT_CONFIG,
    ...current,
    ...patch,
    schemaVersion: CONFIG_SCHEMA_VERSION,
    installedAt: current.installedAt ?? patch.installedAt ?? now,
    updatedAt: now,
  };
  await writeFileAtomic(paths.configPath, `${JSON.stringify(next, null, 2)}\n`);
  return { configPath: paths.configPath, config: next };
}

/**
 * Upsert Polyprism's managed CSS block inside `user/custom.css`, preserving user and sibling CSS.
 * @param {string} userDir
 * @param {string} managedCss
 * @returns {Promise<{ customCssPath: string, bytes: number }>}
 */
export async function syncCustomCss(userDir = DEFAULT_USER_DIR, managedCss = '') {
  const paths = await ensureUserDirs(userDir);
  let existing = '';
  try {
    existing = await readFile(paths.customCssPath, 'utf8');
  } catch (err) {
    if (!err || typeof err !== 'object' || /** @type {{ code?: string }} */ (err).code !== 'ENOENT') {
      throw err;
    }
  }
  const updated = upsertMarkerBlock(existing, managedCss);
  await writeFileAtomic(paths.customCssPath, updated);
  return { customCssPath: paths.customCssPath, bytes: Buffer.byteLength(updated, 'utf8') };
}

/**
 * Remove Polyprism's managed CSS block from `user/custom.css`, leaving user rules intact.
 * @param {string} userDir
 * @returns {Promise<{ customCssPath: string, existed: boolean, remainingBytes: number }>}
 */
export async function clearCustomCss(userDir = DEFAULT_USER_DIR) {
  const { customCssPath } = getUserPaths(userDir);
  let existing;
  try {
    existing = await readFile(customCssPath, 'utf8');
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'ENOENT') {
      return { customCssPath, existed: false, remainingBytes: 0 };
    }
    throw err;
  }

  const cleaned = removeMarkerBlock(existing);
  await writeFileAtomic(customCssPath, cleaned);
  return {
    customCssPath,
    existed: true,
    remainingBytes: Buffer.byteLength(cleaned, 'utf8'),
  };
}

/**
 * Create a timestamped snapshot of `config.json` and `custom.css` before upgrade/changes.
 * @param {string} userDir
 * @param {string} [reason]
 * @returns {Promise<{ id: string, path: string, meta: Record<string, any> }>}
 */
export async function createSnapshot(userDir = DEFAULT_USER_DIR, reason = 'manual') {
  const paths = await ensureUserDirs(userDir);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeReason = String(reason).replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase() || 'manual';
  let id = `${stamp}-${safeReason}`;
  let snapDir = join(paths.snapshotsDir, id);

  // Disambiguate rapid consecutive snapshots within the same millisecond
  let seq = 1;
  while (true) {
    try {
      await mkdir(snapDir);
      break;
    } catch (err) {
      if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'EEXIST') {
        id = `${stamp}-${seq++}-${safeReason}`;
        snapDir = join(paths.snapshotsDir, id);
      } else {
        throw err;
      }
    }
  }

  const files = [];
  for (const [key, srcPath] of [
    ['config.json', paths.configPath],
    ['custom.css', paths.customCssPath],
  ]) {
    try {
      await copyFile(srcPath, join(snapDir, key));
      files.push(key);
    } catch (err) {
      if (!err || typeof err !== 'object' || /** @type {{ code?: string }} */ (err).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  const { config } = await loadConfig(userDir);
  const meta = {
    id,
    createdAt: new Date().toISOString(),
    reason: safeReason,
    activeTheme: config.activeTheme,
    safeMode: config.safeMode,
    files,
  };
  await writeFileAtomic(join(snapDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);

  return { id, path: snapDir, meta };
}

/**
 * List available snapshots sorted newest-first.
 * @param {string} userDir
 * @returns {Promise<Array<{ id: string, path: string, meta: Record<string, any> }>>}
 */
export async function listSnapshots(userDir = DEFAULT_USER_DIR) {
  const { snapshotsDir } = getUserPaths(userDir);
  let entries;
  try {
    entries = await readdir(snapshotsDir, { withFileTypes: true });
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'ENOENT') {
      return [];
    }
    throw err;
  }

  const results = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const snapPath = join(snapshotsDir, entry.name);
    try {
      const raw = await readFile(join(snapPath, 'meta.json'), 'utf8');
      results.push({ id: entry.name, path: snapPath, meta: JSON.parse(raw) });
    } catch {
      // ignore incomplete snapshot directories without meta.json
    }
  }

  results.sort((a, b) => {
    const ta = String(a.meta.createdAt ?? a.id);
    const tb = String(b.meta.createdAt ?? b.id);
    return tb.localeCompare(ta);
  });
  return results;
}

/**
 * Restore a snapshot (defaults to the newest snapshot when `snapshotId` is omitted).
 * @param {string} userDir
 * @param {string} [snapshotId]
 * @returns {Promise<{ id: string, restoredFiles: string[], config: typeof DEFAULT_CONFIG & Record<string, any> }>}
 */
export async function restoreSnapshot(userDir = DEFAULT_USER_DIR, snapshotId) {
  const snapshots = await listSnapshots(userDir);
  if (snapshots.length === 0) {
    throw new Error('No snapshots available to restore.');
  }

  const target = snapshotId
    ? snapshots.find((s) => s.id === snapshotId)
    : snapshots[0];
  if (!target) {
    throw new Error(`Snapshot not found: "${snapshotId}"`);
  }

  const paths = await ensureUserDirs(userDir);
  const restoredFiles = [];

  for (const [name, destPath] of [
    ['config.json', paths.configPath],
    ['custom.css', paths.customCssPath],
  ]) {
    const src = join(target.path, name);
    try {
      const content = await readFile(src, 'utf8');
      await writeFileAtomic(destPath, content);
      restoredFiles.push(name);
    } catch (err) {
      if (!err || typeof err !== 'object' || /** @type {{ code?: string }} */ (err).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  const { config } = await loadConfig(userDir);
  return { id: target.id, restoredFiles, config };
}

/**
 * Purge Polyprism-managed user artifacts (`config.json`, `custom.css`, `snapshots/`, `backups/`, `probe-report.json`),
 * preserving `user/.gitkeep` and any custom user themes directory unless explicitly removed.
 * @param {string} userDir
 * @returns {Promise<{ purged: string[] }>}
 */
export async function purgeUserState(userDir = DEFAULT_USER_DIR) {
  const paths = getUserPaths(userDir);
  const targets = [
    paths.configPath,
    paths.customCssPath,
    paths.daemonPidPath,
    paths.daemonStatusPath,
    join(paths.userDir, 'probe-report.json'),
    paths.snapshotsDir,
    paths.backupsDir,
  ];
  const purged = [];
  for (const target of targets) {
    try {
      await rm(target, { recursive: true, force: true });
      purged.push(target);
    } catch {
      // ignore
    }
  }
  return { purged };
}
