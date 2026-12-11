/**
 * Theme discovery and loading helpers (user themes override built-in themes by ID).
 * @module core/themes
 */

import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_DARK_THEME_ID = 'nebula';
export const DEFAULT_LIGHT_THEME_ID = 'mist';

/**
 * Load all `.json` themes from `user/themes` and `themes/` (user overrides built-in on ID collision).
 * @param {{ rootDir?: string, userDir?: string }} [options]
 * @returns {Promise<Array<{ source: 'builtin' | 'user', filePath: string, theme: import('./types.mjs').ThemeSpec & Record<string, any> }>>}
 */
export async function loadAllThemes({ rootDir = DEFAULT_ROOT_DIR, userDir } = {}) {
  const resolvedRoot = resolve(rootDir);
  const resolvedUser = userDir ? resolve(userDir) : join(resolvedRoot, 'user');
  const dirs = [
    { source: /** @type {'builtin'} */ ('builtin'), dir: join(resolvedRoot, 'themes') },
    { source: /** @type {'user'} */ ('user'), dir: join(resolvedUser, 'themes') },
  ];

  /** @type {Map<string, { source: 'builtin' | 'user', filePath: string, theme: any }>} */
  const byId = new Map();

  for (const { source, dir } of dirs) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const filePath = join(dir, entry.name);
      const raw = await readFile(filePath, 'utf8');
      const theme = JSON.parse(raw);
      const key = String(theme.id ?? entry.name.replace(/\.json$/, ''));
      byId.set(key, { source, filePath, theme });
    }
  }

  return Array.from(byId.values()).sort((a, b) =>
    String(a.theme.id).localeCompare(String(b.theme.id))
  );
}

/**
 * Load a single theme by ID, checking `user/themes/<id>.json` before `themes/<id>.json`.
 * @param {string} themeId
 * @param {{ rootDir?: string, userDir?: string }} [options]
 * @returns {Promise<{ source: 'builtin' | 'user', filePath: string, theme: import('./types.mjs').ThemeSpec & Record<string, any> }>}
 */
export async function loadThemeById(themeId, options = {}) {
  const canonicalId = String(themeId ?? '').trim();
  const all = await loadAllThemes(options);
  const found = canonicalId ? all.find((item) => item.theme.id === canonicalId) : null;
  if (!found) {
    throw new Error(`Theme not found: "${themeId}"`);
  }
  return found;
}
