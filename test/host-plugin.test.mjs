import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  exportNativeAntigravityTheme,
  inspectHostPlugin,
  removeHostPlugin,
  resolveWin32SidecarNodeCommand,
  syncHostPlugin,
} from '../core/host-plugin.mjs';
import { loadAllThemes } from '../core/themes.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('exportNativeAntigravityTheme converts all built-in themes cleanly', async () => {
  const items = await loadAllThemes({ rootDir: ROOT_DIR });
  const builtins = items.filter((i) => i.source === 'builtin');
  assert.ok(builtins.length >= 4);

  for (const { theme } of builtins) {
    const native = exportNativeAntigravityTheme(theme);
    assert.equal(native.id, `polyprism-${theme.id}`);
    assert.ok(native.label.includes(theme.name));
    assert.ok(native.mode === 'light' || native.mode === 'dark');
    assert.equal(native.seeds.background, theme.palette.surface.base);
    assert.equal(native.seeds.foreground, theme.palette.text.primary);
    assert.equal(native.seeds.primary, theme.palette.accent.primary);
    assert.equal(native.seeds.sidebar, theme.palette.surface.panel);
    assert.equal(native.seeds.card, theme.palette.surface.elevated);
    assert.equal(Object.keys(native.syntax).length, 18);
  }
});

test('resolveWin32SidecarNodeCommand prefers PATH node.exe and falls back to execPath on Windows', () => {
  assert.equal(resolveWin32SidecarNodeCommand({ platform: 'linux' }), null);

  const pathRes = resolveWin32SidecarNodeCommand({
    platform: 'win32',
    envPath: 'C:\\tools;C:\\Program Files\\nodejs',
    execPath: 'C:\\custom\\node.exe',
    existsSync: (p) => p === join('C:\\Program Files\\nodejs', 'node.exe'),
  });
  assert.deepEqual(pathRes, {
    command: 'node.exe',
    strategy: 'path-node-exe',
    resolvedPath: join('C:\\Program Files\\nodejs', 'node.exe'),
  });

  const fallbackRes = resolveWin32SidecarNodeCommand({
    platform: 'win32',
    envPath: 'C:\\missing',
    execPath: 'C:\\nvm\\node.exe',
    existsSync: (p) => p === 'C:\\nvm\\node.exe',
  });
  assert.deepEqual(fallbackRes, {
    command: 'C:\\nvm\\node.exe',
    strategy: 'exec-path-fallback',
    resolvedPath: 'C:\\nvm\\node.exe',
  });
});

test('syncHostPlugin -> inspectHostPlugin -> prune stale -> removeHostPlugin & safety guards', async () => {
  const sandbox = await mkdtemp(join(tmpdir(), 'polyprism-host-plugin-'));
  const pluginsRoot = join(sandbox, 'plugins');
  const userDir = join(sandbox, 'user');
  const homeDir = join(sandbox, 'home');

  try {
    // Dry-run makes no writes
    const dryRes = await syncHostPlugin({ rootDir: ROOT_DIR, userDir, pluginsRoot, dryRun: true });
    assert.equal(dryRes.ok, true);
    assert.equal(dryRes.dryRun, true);
    assert.equal(existsSync(dryRes.pluginDir), false);

    // Seed stale file and verify sync deploys complete bundle and prunes stale files
    const pluginDir = join(pluginsRoot, 'polyprism');
    await mkdir(pluginDir, { recursive: true });
    await writeFile(join(pluginDir, 'stale-file.txt'), 'stale', 'utf8');

    const syncRes = await syncHostPlugin({
      rootDir: ROOT_DIR,
      userDir,
      pluginsRoot,
      platform: 'linux',
    });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.themesCount, 5);
    assert.equal(syncRes.sidecarCommand, 'node');
    assert.equal(existsSync(join(pluginDir, 'stale-file.txt')), false);
    assert.equal(existsSync(join(pluginDir, 'assets', 'logo.svg')), true);
    assert.equal(existsSync(join(pluginDir, 'skills', 'polyprism', 'SKILL.md')), true);
    assert.equal(existsSync(join(pluginDir, 'sidecars', 'studio', 'main.mjs')), true);
    assert.equal(existsSync(join(pluginDir, 'themes', 'polyprism-nebula.json')), true);

    const sidecarJson = JSON.parse(await readFile(join(pluginDir, 'sidecars', 'studio', 'sidecar.json'), 'utf8'));
    assert.equal(sidecarJson.has_web_ui, true);
    assert.deepEqual(sidecarJson.args, ['main.mjs']);

    const info = await inspectHostPlugin({ rootDir: ROOT_DIR, pluginsRoot, homeDir });
    assert.equal(info.installed, true);
    assert.equal(info.manifestValid, true);
    assert.equal(info.logoExists, true);
    assert.equal(info.skillExists, true);
    assert.equal(info.themesCount, 5);
    assert.equal(info.sidecarManifestExists, true);
    assert.equal(info.pointerRootMatches, true);

    // Clean removal deletes managed plugin directory
    const rmRes = await removeHostPlugin({ pluginsRoot });
    assert.equal(rmRes.ok, true);
    assert.equal(rmRes.removed, true);
    assert.equal(rmRes.fullyRemoved, true);
    assert.equal(existsSync(pluginDir), false);

    // Foreign manifest safety guard refuses deletion
    await mkdir(pluginDir, { recursive: true });
    await writeFile(join(pluginDir, 'plugin.json'), JSON.stringify({ name: 'other-plugin' }), 'utf8');
    await assert.rejects(() => removeHostPlugin({ pluginsRoot }), /foreign plugin/i);
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
});
