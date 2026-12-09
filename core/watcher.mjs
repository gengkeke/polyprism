/**
 * Debounced filesystem watcher for hot-reloading themes and user configuration.
 * @module core/watcher
 */

import { existsSync, watch } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getUserPaths } from './state.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Watch theme directories and user config/custom.css files, invoking `onChange` on bursts.
 * @param {{
 *   userDir?: string,
 *   rootDir?: string,
 *   debounceMs?: number,
 *   onChange: (event: { reason: string, filename: string | null }) => void | Promise<void>
 * }} options
 * @returns {{ activeWatchers: number, close: () => void }}
 */
export function startThemeWatcher({
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  debounceMs = 150,
  onChange,
}) {
  const paths = getUserPaths(userDir);
  const builtinThemesDir = join(resolve(rootDir), 'themes');

  const targets = [
    { path: paths.userDir, reason: 'user-dir', filter: /^(config\.json|custom\.css)$/ },
    { path: paths.themesDir, reason: 'user-themes', filter: /\.json$/i },
    { path: builtinThemesDir, reason: 'builtin-themes', filter: /\.json$/i },
  ];

  /** @type {Array<import('node:fs').FSWatcher>} */
  const watchers = [];
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  let closed = false;

  const schedule = (reason, filename) => {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (!closed) {
        Promise.resolve(onChange({ reason, filename })).catch(() => {
          // caller handles errors; watcher remains alive
        });
      }
    }, debounceMs);
  };

  for (const target of targets) {
    if (!existsSync(target.path)) continue;
    try {
      const w = watch(target.path, { persistent: true }, (_eventType, filename) => {
        const name = filename ? String(filename) : null;
        if (name && !target.filter.test(name)) return;
        schedule(target.reason, name);
      });
      watchers.push(w);
    } catch {
      // skip unwatched directories gracefully
    }
  }

  return {
    activeWatchers: watchers.length,
    close() {
      closed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      for (const w of watchers) {
        try {
          w.close();
        } catch {
          // ignore
        }
      }
      watchers.length = 0;
    },
  };
}
