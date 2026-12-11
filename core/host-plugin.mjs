/**
 * Antigravity Plugin Workbench deployment, native theme export, and NTFS-safe sync/cleanup.
 * @module core/host-plugin
 */

import { existsSync } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rm,
  rmdir,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditThemeContrast, validateTheme } from './schema.mjs';
import { getUserPaths } from './state.mjs';
import { loadAllThemes } from './themes.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_ERROR_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);
const SYNTAX_KEYS = [
  'comment',
  'punctuation',
  'property',
  'deleted',
  'inserted',
  'tag',
  'constant',
  'number',
  'string',
  'attrName',
  'builtin',
  'operator',
  'variable',
  'attrValue',
  'keyword',
  'function',
  'className',
  'regex',
];

export const HOST_PLUGIN_NAME = 'polyprism';

/**
 * Resolve Antigravity's global plugins directory (`~/.gemini/config/plugins`).
 * @param {string} [homeDir]
 * @returns {string}
 */
export function resolveHostPluginsDir(homeDir = homedir()) {
  return join(homeDir, '.gemini', 'config', 'plugins');
}

/**
 * Resolve the Polyprism plugin installation directory (`~/.gemini/config/plugins/polyprism`).
 * @param {string} [pluginsRoot]
 * @returns {string}
 */
export function resolveHostPluginDir(pluginsRoot = resolveHostPluginsDir()) {
  return join(resolve(pluginsRoot), HOST_PLUGIN_NAME);
}

/**
 * Check whether an error indicates an NTFS / OS file lock.
 * @param {unknown} err
 * @returns {boolean}
 */
export function isFsLockError(err) {
  return Boolean(err && typeof err === 'object' && 'code' in err && LOCK_ERROR_CODES.has(String(err.code)));
}

/**
 * Convert a Polyprism theme into Antigravity 2.37.0+ native Plugin Theme JSON.
 * @param {import('./types.mjs').ThemeSpec & Record<string, any>} theme
 */
export function exportNativeAntigravityTheme(theme) {
  const palette = theme?.palette ?? {};
  const surface = palette.surface ?? {};
  const text = palette.text ?? {};
  const accent = palette.accent ?? {};
  const border = palette.border ?? {};
  const status = palette.status ?? {};
  const code = palette.code ?? {};
  const syntaxSrc = theme?.syntax ?? {};

  const primaryHex = typeof accent.primary === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent.primary)
    ? accent.primary
    : null;
  const homeGlow = primaryHex ? `${primaryHex}1A` : '#00000000';

  /** @type {Record<string, string>} */
  const syntax = {};
  for (const key of SYNTAX_KEYS) {
    syntax[key] = syntaxSrc[key] || code.text || text.primary;
  }

  return {
    id: `polyprism-${theme.id}`,
    label: `Polyprism ${theme.name || theme.id}`,
    mode: theme.appearance === 'light' ? 'light' : 'dark',
    seeds: {
      background: surface.base,
      foreground: text.primary,
      primary: accent.primary,
      primaryForeground: accent.foreground,
      codeForeground: code.text || text.primary,
      link: status.info || accent.primary,
      success: status.success,
      warning: status.warning,
      error: status.danger,
      sidebar: surface.panel,
      card: surface.elevated,
      homeGlow,
      border: border.subtle,
      cardBorder: border.default,
      sidebarStrong: surface.base,
      cardStrong: surface.overlay || surface.elevated,
      borderStrong: border.default,
      cardBorderStrong: border.strong || border.default,
    },
    syntax,
  };
}

/**
 * Resolve a safe Windows Node executable command for Sidecar `sidecar.json`.
 * Mirrors Chuanban's PATH-first strategy so `sidecar.json` stays clean and portable.
 * @param {{
 *   platform?: string,
 *   envPath?: string,
 *   execPath?: string,
 *   existsSync?: (p: string) => boolean,
 * }} [options]
 */
export function resolveWin32SidecarNodeCommand({
  platform = process.platform,
  envPath = process.env.PATH || process.env.Path || '',
  execPath = process.execPath,
  existsSync: existsFn = existsSync,
} = {}) {
  if (platform !== 'win32') return null;

  const dirs = String(envPath || '')
    .split(';')
    .map((d) => d.trim().replace(/^"+|"+$/g, ''))
    .filter(Boolean);

  for (const dir of dirs) {
    const candidate = join(dir, 'node.exe');
    let found = false;
    try {
      found = Boolean(existsFn(candidate));
    } catch {
      found = false;
    }
    if (found) {
      return {
        command: 'node.exe',
        strategy: 'path-node-exe',
        resolvedPath: candidate,
      };
    }
  }

  if (typeof execPath === 'string' && /\.exe$/i.test(execPath.trim()) && existsFn(execPath)) {
    return {
      command: execPath,
      strategy: 'exec-path-fallback',
      resolvedPath: execPath,
    };
  }

  return null;
}

/**
 * Sleep briefly for Windows NTFS lock retries.
 * @param {number} ms
 */
function delay(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

/**
 * Write UTF-8 text in place with Windows NTFS retry on transient lock errors.
 * @param {string} destPath
 * @param {string} content
 */
async function writeFileWithRetry(destPath, content) {
  await mkdir(dirname(destPath), { recursive: true });
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await writeFile(destPath, content, 'utf8');
      return;
    } catch (err) {
      lastErr = err;
      if (!isFsLockError(err) || attempt === 3) break;
      await delay(60 * (attempt + 1));
    }
  }
  if (lastErr) throw lastErr;
}

/**
 * Copy a file in place with Windows NTFS retry on transient lock errors.
 * @param {string} srcPath
 * @param {string} destPath
 */
async function copyFileWithRetry(srcPath, destPath) {
  await mkdir(dirname(destPath), { recursive: true });
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await copyFile(srcPath, destPath);
      return;
    } catch (err) {
      lastErr = err;
      if (!isFsLockError(err) || attempt === 3) break;
      await delay(60 * (attempt + 1));
    }
  }
  if (lastErr) throw lastErr;
}

/**
 * Remove a directory safely, tolerating Windows NTFS CWD locks held by a live Sidecar.
 * @param {string} dirPath
 * @returns {Promise<{ removed: boolean, fullyRemoved: boolean, lockedPaths: string[] }>}
 */
export async function removeDirSafe(dirPath) {
  let exists = true;
  try {
    await lstat(dirPath);
  } catch {
    exists = false;
  }
  if (!exists) {
    return { removed: false, fullyRemoved: true, lockedPaths: [] };
  }

  try {
    await rm(dirPath, { recursive: true, force: true });
    return { removed: true, fullyRemoved: true, lockedPaths: [] };
  } catch (err) {
    if (!isFsLockError(err)) throw err;
  }

  /** @type {string[]} */
  const lockedPaths = [];
  const walkRemove = async (cur) => {
    let entries;
    try {
      entries = await readdir(cur, { withFileTypes: true });
    } catch (err) {
      if (isFsLockError(err)) {
        lockedPaths.push(cur);
        return;
      }
      throw err;
    }
    for (const entry of entries) {
      const child = join(cur, entry.name);
      let st;
      try {
        st = await lstat(child);
      } catch {
        continue;
      }
      if (st.isDirectory() && !st.isSymbolicLink()) {
        await walkRemove(child);
      } else {
        try {
          await unlink(child);
        } catch (err) {
          if (isFsLockError(err)) lockedPaths.push(child);
          else throw err;
        }
      }
    }
    try {
      await rmdir(cur);
    } catch (err) {
      if (isFsLockError(err)) lockedPaths.push(cur);
      else if (!err || typeof err !== 'object' || !('code' in err) || err.code !== 'ENOENT') throw err;
    }
  };

  await walkRemove(dirPath);
  return { removed: true, fullyRemoved: lockedPaths.length === 0, lockedPaths };
}

/**
 * Prune stale files/directories inside `dirPath` absent from `expectedTree`.
 * @param {string} dirPath
 * @param {Map<string, any>} expectedTree
 * @param {string[]} warnings
 */
async function pruneStaleEntries(dirPath, expectedTree, warnings) {
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    if (isFsLockError(err)) {
      warnings.push(`Skipped locked directory during prune: ${dirPath}`);
      return;
    }
    throw err;
  }

  for (const entry of entries) {
    const childPath = join(dirPath, entry.name);
    if (!expectedTree.has(entry.name)) {
      const rmRes = await removeDirSafe(childPath);
      if (!rmRes.fullyRemoved && rmRes.lockedPaths.length > 0) {
        warnings.push(`Locked stale entry retained until process exit: ${rmRes.lockedPaths[0]}`);
      }
      continue;
    }
    const subTree = expectedTree.get(entry.name);
    if (subTree instanceof Map && entry.isDirectory()) {
      await pruneStaleEntries(childPath, subTree, warnings);
    }
  }
}

/**
 * Build nested directory tree map from relative file paths for stale pruning.
 * @param {string[]} relPaths
 */
function buildExpectedTree(relPaths) {
  const root = new Map();
  for (const rel of relPaths) {
    const parts = rel.split('/');
    let cursor = root;
    for (let i = 0; i < parts.length; i += 1) {
      const seg = parts[i];
      if (i === parts.length - 1) {
        cursor.set(seg, true);
      } else {
        if (!(cursor.get(seg) instanceof Map)) {
          cursor.set(seg, new Map());
        }
        cursor = cursor.get(seg);
      }
    }
  }
  return root;
}

/**
 * Render the Sidecar ESM bridge (`sidecars/studio/main.mjs`) deployed inside `~/.gemini/config/plugins/polyprism`.
 * @returns {string}
 */
function renderHostSidecarEntrypoint() {
  return `import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const pointerPath = join(HERE, 'install-pointer.json');

if (!existsSync(pointerPath)) {
  throw new Error(\`Polyprism sidecar pointer missing: \${pointerPath}\`);
}

const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'));
if (!pointer?.rootDir) {
  throw new Error('Polyprism sidecar install-pointer.json missing rootDir.');
}

const serverPath = join(pointer.rootDir, 'sidecars', 'studio', 'server.mjs');
if (!existsSync(serverPath)) {
  throw new Error(\`Polyprism studio server not found at: \${serverPath}\`);
}

let sidecarSdk;
if (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT && !process.argv.includes('--standalone')) {
  try {
    sidecarSdk = await import('sidecar_sdk');
  } catch {
    sidecarSdk = undefined;
  }
}

const { startStudioSidecar } = await import(pathToFileURL(serverPath).href);
const studio = await startStudioSidecar({
  rootDir: pointer.rootDir,
  userDir: pointer.userDir,
  watch: true,
  sidecarSdk,
});

if (studio && 'url' in studio && studio.url) {
  console.log(\`Polyprism Studio listening at \${studio.url}\`);
}

const shutdown = async () => {
  await studio?.close?.();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
`;
}

/**
 * Read a JSON file safely, returning `null` if absent or malformed.
 * @param {string} filePath
 */
async function readJsonSafe(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Deploy or refresh Polyprism inside Antigravity's native Plugin directory (`~/.gemini/config/plugins/polyprism`).
 * Uses NTFS-safe in-place writes and prunes stale files without deleting active user settings.
 * @param {{
 *   rootDir?: string,
 *   userDir?: string,
 *   pluginsRoot?: string,
 *   dryRun?: boolean,
 *   platform?: string,
 *   envPath?: string,
 *   execPath?: string,
 * }} [options]
 */
export async function syncHostPlugin({
  rootDir = DEFAULT_ROOT_DIR,
  userDir,
  pluginsRoot = resolveHostPluginsDir(),
  dryRun = false,
  platform = process.platform,
  envPath = process.env.PATH || process.env.Path || '',
  execPath = process.execPath,
} = {}) {
  const resolvedRootDir = resolve(rootDir);
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths(join(resolvedRootDir, 'user')).userDir;
  const pluginDir = resolveHostPluginDir(pluginsRoot);

  const manifestPath = join(resolvedRootDir, 'plugin.json');
  const manifest = await readJsonSafe(manifestPath);
  if (!manifest || typeof manifest !== 'object') {
    throw new Error(`Invalid or missing plugin.json at ${manifestPath}`);
  }

  const baseSidecarJson = await readJsonSafe(join(resolvedRootDir, 'sidecars', 'studio', 'sidecar.json'));
  if (!baseSidecarJson || typeof baseSidecarJson !== 'object') {
    throw new Error(`Invalid or missing sidecars/studio/sidecar.json under ${resolvedRootDir}`);
  }

  const readmeSrc = existsSync(join(resolvedRootDir, 'README.zh-CN.md'))
    ? join(resolvedRootDir, 'README.zh-CN.md')
    : join(resolvedRootDir, 'README.md');
  const logoSrc = join(resolvedRootDir, 'assets', 'logo.svg');
  const skillSrc = join(resolvedRootDir, 'skills', 'polyprism', 'SKILL.md');

  const builtinThemes = (await loadAllThemes({ rootDir: resolvedRootDir, userDir: resolvedUserDir }))
    .filter((item) => item.source === 'builtin')
    .map((item) => item.theme)
    .filter((t) => validateTheme(t).ok && auditThemeContrast(t).ok);

  const win32Node = resolveWin32SidecarNodeCommand({ platform, envPath, execPath });
  const deployedSidecarJson = {
    ...baseSidecarJson,
    command: win32Node?.command || baseSidecarJson.command || 'node',
    args: ['main.mjs'],
  };

  const installPointer = {
    rootDir: resolvedRootDir,
    userDir: resolvedUserDir,
    version: manifest.version || null,
    deployedAt: new Date().toISOString(),
  };

  /** @type {Array<{ relPath: string, type: 'copy' | 'write', srcPath?: string, content?: string }>} */
  const filePlan = [
    { relPath: 'plugin.json', type: 'copy', srcPath: manifestPath },
    ...(existsSync(readmeSrc) ? [{ relPath: 'README.md', type: 'copy', srcPath: readmeSrc }] : []),
    ...(existsSync(logoSrc) ? [{ relPath: 'assets/logo.svg', type: 'copy', srcPath: logoSrc }] : []),
    ...(existsSync(skillSrc) ? [{ relPath: 'skills/polyprism/SKILL.md', type: 'copy', srcPath: skillSrc }] : []),
    ...builtinThemes.map((t) => ({
      relPath: `themes/polyprism-${t.id}.json`,
      type: /** @type {'write'} */ ('write'),
      content: JSON.stringify(exportNativeAntigravityTheme(t), null, 2) + '\n',
    })),
    {
      relPath: 'sidecars/studio/package.json',
      type: 'write',
      content: JSON.stringify({ type: 'module' }, null, 2) + '\n',
    },
    {
      relPath: 'sidecars/studio/install-pointer.json',
      type: 'write',
      content: JSON.stringify(installPointer, null, 2) + '\n',
    },
    {
      relPath: 'sidecars/studio/sidecar.json',
      type: 'write',
      content: JSON.stringify(deployedSidecarJson, null, 2) + '\n',
    },
    {
      relPath: 'sidecars/studio/main.mjs',
      type: 'write',
      content: renderHostSidecarEntrypoint(),
    },
  ];

  const warnings = [];
  if (!dryRun) {
    try {
      const st = await lstat(pluginDir);
      if (st.isSymbolicLink() || !st.isDirectory()) {
        await unlink(pluginDir);
      }
    } catch {
      // Directory does not exist yet
    }
    await mkdir(pluginDir, { recursive: true });

    for (const item of filePlan) {
      const destPath = join(pluginDir, ...item.relPath.split('/'));
      if (item.type === 'copy' && item.srcPath) {
        await copyFileWithRetry(item.srcPath, destPath);
      } else if (item.type === 'write' && typeof item.content === 'string') {
        await writeFileWithRetry(destPath, item.content);
      }
    }

    const expectedTree = buildExpectedTree(filePlan.map((f) => f.relPath));
    await pruneStaleEntries(pluginDir, expectedTree, warnings);
  }

  return {
    ok: true,
    dryRun,
    pluginName: HOST_PLUGIN_NAME,
    pluginDir,
    version: manifest.version || null,
    displayName: manifest.displayName || manifest.name || HOST_PLUGIN_NAME,
    themesCount: builtinThemes.length,
    sidecarCommand: deployedSidecarJson.command,
    sidecarStrategy: win32Node?.strategy ?? 'default',
    warnings,
  };
}

/**
 * Remove Polyprism from Antigravity's native Plugin directory (`~/.gemini/config/plugins/polyprism`).
 * Handles NTFS CWD locks by removing `plugin.json` & `sidecar.json` first so the host unloads it.
 * @param {{ pluginsRoot?: string, dryRun?: boolean }} [options]
 */
export async function removeHostPlugin({ pluginsRoot = resolveHostPluginsDir(), dryRun = false } = {}) {
  const pluginDir = resolveHostPluginDir(pluginsRoot);
  let st = null;
  try {
    st = await lstat(pluginDir);
  } catch {
    return {
      ok: true,
      dryRun,
      removed: false,
      fullyRemoved: true,
      pluginDir,
      lockedPaths: [],
    };
  }

  if (st.isDirectory() && !st.isSymbolicLink()) {
    const existingManifest = await readJsonSafe(join(pluginDir, 'plugin.json'));
    if (existingManifest && existingManifest.name && existingManifest.name !== HOST_PLUGIN_NAME) {
      throw new Error(
        `Refusing to remove ${pluginDir}: plugin.json declares foreign plugin "${existingManifest.name}".`
      );
    }
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      removed: false,
      fullyRemoved: true,
      pluginDir,
      lockedPaths: [],
    };
  }

  if (st.isSymbolicLink() || !st.isDirectory()) {
    await unlink(pluginDir);
    return {
      ok: true,
      dryRun: false,
      removed: true,
      fullyRemoved: true,
      pluginDir,
      lockedPaths: [],
    };
  }

  const rmRes = await removeDirSafe(pluginDir);
  return {
    ok: true,
    dryRun: false,
    removed: rmRes.removed,
    fullyRemoved: rmRes.fullyRemoved,
    pluginDir,
    lockedPaths: rmRes.lockedPaths,
  };
}

/**
 * Inspect Polyprism's Antigravity Plugin Workbench installation & Sidecar log health.
 * @param {{ rootDir?: string, pluginsRoot?: string, homeDir?: string }} [options]
 */
export async function inspectHostPlugin({
  rootDir = DEFAULT_ROOT_DIR,
  pluginsRoot = resolveHostPluginsDir(),
  homeDir = homedir(),
} = {}) {
  const resolvedRootDir = resolve(rootDir);
  const pluginDir = resolveHostPluginDir(pluginsRoot);
  const installed = existsSync(pluginDir);
  const manifest = installed ? await readJsonSafe(join(pluginDir, 'plugin.json')) : null;
  const sidecarJson = installed ? await readJsonSafe(join(pluginDir, 'sidecars', 'studio', 'sidecar.json')) : null;
  const pointer = installed ? await readJsonSafe(join(pluginDir, 'sidecars', 'studio', 'install-pointer.json')) : null;

  let themeFiles = [];
  if (installed && existsSync(join(pluginDir, 'themes'))) {
    try {
      const entries = await readdir(join(pluginDir, 'themes'), { withFileTypes: true });
      themeFiles = entries.filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => e.name).sort();
    } catch {
      themeFiles = [];
    }
  }

  const logPath = join(homeDir, '.gemini', 'antigravity', 'sidecar_data', HOST_PLUGIN_NAME, 'studio', 'logs', 'sidecar.log');
  let sidecarLogExists = existsSync(logPath);
  let sidecarListening = false;
  let sidecarLastLine = null;
  if (sidecarLogExists) {
    try {
      const logRaw = await readFile(logPath, 'utf8');
      const lines = logRaw.trim().split(/\r?\n/).filter(Boolean);
      sidecarLastLine = lines[lines.length - 1] || null;
      const sessions = logRaw.split(/(?=^=== sidecar "polyprism\/studio" started at )/m).filter(Boolean);
      const lastSession = sessions[sessions.length - 1] || '';
      sidecarListening = /listening on\s+127\.0\.0\.1:\d+|Polyprism Studio listening/i.test(lastSession);
    } catch {
      sidecarLastLine = null;
    }
  }

  return {
    installed,
    pluginDir,
    manifestValid: Boolean(manifest?.name === HOST_PLUGIN_NAME),
    name: manifest?.name ?? null,
    displayName: manifest?.displayName ?? null,
    version: manifest?.version ?? null,
    logoExists: existsSync(join(pluginDir, 'assets', 'logo.svg')),
    skillExists: existsSync(join(pluginDir, 'skills', 'polyprism', 'SKILL.md')),
    themesCount: themeFiles.length,
    themeFiles,
    sidecarManifestExists: Boolean(sidecarJson?.has_web_ui),
    sidecarCommand: sidecarJson?.command ?? null,
    pointerRootMatches: Boolean(pointer?.rootDir && resolve(pointer.rootDir) === resolvedRootDir),
    pointerRootDir: pointer?.rootDir ?? null,
    sidecarLogPath: logPath,
    sidecarLogExists,
    sidecarListening,
    sidecarLastLine,
  };
}
