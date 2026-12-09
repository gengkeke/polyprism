/**
 * Antigravity desktop/IDE HostAdapter implementation (Windows-first in Phase 0).
 * @module hosts/antigravity/adapter
 */

import { access, readdir, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDevToolsActivePort, selectPageTargets } from '../../core/cdp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Check whether a filesystem path exists.
 * @param {string} targetPath
 * @returns {Promise<boolean>}
 */
async function pathExists(targetPath) {
  try {
    await access(targetPath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Recursively collect launcher files (`.lnk` on Windows, `.desktop` on Linux) matching Antigravity.
 * @param {string} rootDir
 * @param {string} ext
 * @param {number} [maxDepth]
 * @returns {Promise<string[]>}
 */
async function findAntigravityLaunchers(rootDir, ext = '.lnk', maxDepth = 3) {
  if (!(await pathExists(rootDir))) return [];
  /** @type {string[]} */
  const found = [];

  /**
   * @param {string} dir
   * @param {number} depth
   */
  const walk = async (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (
        entry.isFile() &&
        entry.name.toLowerCase().endsWith(ext) &&
        entry.name.toLowerCase().includes('antigravity')
      ) {
        found.push(fullPath);
      }
    }
  };

  await walk(rootDir, 0);
  return found;
}

/**
 * Classify a shortcut path as `antigravity-ide` or `antigravity`.
 * @param {string} shortcutPath
 * @returns {'antigravity' | 'antigravity-ide'}
 */
function classifyShortcut(shortcutPath) {
  return shortcutPath.toLowerCase().includes('antigravity ide') ? 'antigravity-ide' : 'antigravity';
}

/**
 * Detect Antigravity installation paths, shortcuts, CDP port file, and sibling plugins.
 * @returns {Promise<import('../../core/types.mjs').HostEnvironmentInfo>}
 */
export async function detectEnvironment() {
  const home = homedir();
  const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  const programData = process.env.ProgramData || 'C:\\ProgramData';
  const publicDir = process.env.PUBLIC || 'C:\\Users\\Public';

  let userDataDir = join(appData, 'Antigravity');
  let candidateBinaries = [
    join(localAppData, 'Programs', 'Antigravity', 'Antigravity.exe'),
    join(appData, '..', 'Local', 'Programs', 'Antigravity', 'Antigravity.exe'),
  ];
  let shortcutSearchRoots = Array.from(
    new Set([
      join(home, 'Desktop'),
      join(home, 'OneDrive', 'Desktop'),
      join(publicDir, 'Desktop'),
      join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    ])
  );
  let launcherExt = '.lnk';

  if (process.platform === 'darwin') {
    userDataDir = join(home, 'Library', 'Application Support', 'Antigravity');
    candidateBinaries = [
      '/Applications/Antigravity.app',
      join(home, 'Applications', 'Antigravity.app'),
    ];
    shortcutSearchRoots = [join(home, 'Applications')];
    launcherExt = '.app';
  } else if (process.platform === 'linux') {
    const xdgConfig = process.env.XDG_CONFIG_HOME || join(home, '.config');
    userDataDir = join(xdgConfig, 'Antigravity');
    candidateBinaries = ['/usr/bin/antigravity', '/opt/Antigravity/antigravity', join(home, '.local', 'bin', 'antigravity')];
    shortcutSearchRoots = [
      join(home, '.local', 'share', 'applications'),
      '/usr/share/applications',
    ];
    launcherExt = '.desktop';
  }

  const userDataExists = await pathExists(userDataDir);

  let executablePath = null;
  for (const binPath of candidateBinaries) {
    if (await pathExists(binPath)) {
      executablePath = binPath;
      break;
    }
  }

  const cdpEndpoint = await readDevToolsActivePort(userDataDir);

  const shortcutLists =
    process.platform === 'darwin'
      ? []
      : await Promise.all(shortcutSearchRoots.map((dir) => findAntigravityLaunchers(dir, launcherExt)));
  const uniqueShortcutPaths = Array.from(new Set(shortcutLists.flat()));
  const shortcuts = uniqueShortcutPaths.map((p) => ({
    name: p.split(/[/\\]/).pop() || p,
    path: p,
    kind: classifyShortcut(p),
  }));

  const pluginsDir = join(home, '.gemini', 'config', 'plugins');
  /** @type {string[]} */
  let siblingPlugins = [];
  if (await pathExists(pluginsDir)) {
    try {
      const entries = await readdir(pluginsDir, { withFileTypes: true });
      siblingPlugins = entries
        .filter((e) => e.isDirectory() && e.name !== 'polyprism')
        .map((e) => e.name)
        .sort();
    } catch {
      siblingPlugins = [];
    }
  }

  return {
    hostId: 'antigravity',
    platform: process.platform,
    userDataDir,
    userDataExists,
    executablePath,
    cdpEndpoint,
    shortcuts,
    siblingPlugins,
  };
}

/** @type {import('../../core/types.mjs').HostAdapter} */
export const antigravityAdapter = {
  id: 'antigravity',
  name: 'Antigravity',
  detectEnvironment,
  filterTargets(targets) {
    return selectPageTargets(targets).filter((t) => !(t.url || '').startsWith('data:'));
  },
  async loadTokenMap() {
    const raw = await readFile(join(HERE, 'tokens.json'), 'utf8');
    return JSON.parse(raw);
  },
  async loadPatchesCss() {
    return readFile(join(HERE, 'patches.css'), 'utf8');
  },
};
