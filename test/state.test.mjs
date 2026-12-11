import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  clearCustomCss,
  createSnapshot,
  DEFAULT_CONFIG,
  getUserPaths,
  listSnapshots,
  loadConfig,
  restoreSnapshot,
  saveConfig,
  syncCustomCss,
} from '../core/state.mjs';

test('loadConfig and saveConfig persist defaults and timestamps', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-state-'));
  try {
    const initial = await loadConfig(dir);
    assert.equal(initial.exists, false);
    assert.equal(initial.config.activeTheme, DEFAULT_CONFIG.activeTheme);
    assert.equal(initial.config.followSystem, false);
    assert.equal(initial.config.lightTheme, 'mist');
    assert.equal(initial.config.darkTheme, 'nebula');
    assert.equal(initial.config.backdropMode, 'gemini');
    assert.equal(initial.config.beamMode, 'always');
    assert.equal(initial.config.wallpaperMode, 'off');
    assert.equal(initial.config.wallpaperPack, 'starwind');
    assert.equal(initial.config.wallpaperOpacity, 0.72);
    assert.equal(initial.config.wallpaperBlur, 0);
    assert.equal(initial.config.wallpaperScrim, 0);
    assert.equal(initial.config.bootEnabled, false);
    assert.equal(initial.config.bootVolume, 0.8);
    assert.equal(initial.config.homeEnhance, true);
    assert.equal(initial.config.locale, 'zh-CN');

    const saved = await saveConfig(dir, { activeTheme: 'aurora' });
    assert.equal(saved.config.activeTheme, 'aurora');
    assert.ok(saved.config.installedAt);
    assert.ok(saved.config.updatedAt);

    const reloaded = await loadConfig(dir);
    assert.equal(reloaded.exists, true);
    assert.equal(reloaded.config.activeTheme, 'aurora');
    assert.equal(reloaded.config.installedAt, saved.config.installedAt);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('syncCustomCss and clearCustomCss preserve user and sibling plugin CSS', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-css-'));
  try {
    const { customCssPath } = getUserPaths(dir);
    const preExisting = [
      '/* __AG_PLUGIN_SIBLING_START__ */',
      ':root { --sibling: 1; }',
      '/* __AG_PLUGIN_SIBLING_END__ */',
      '',
      '.user-rule { margin: 4px; }',
    ].join('\n');
    await writeFile(customCssPath, preExisting, 'utf8');

    await syncCustomCss(dir, ':root { --polyprism: 1; }');
    const afterSync = await readFile(customCssPath, 'utf8');
    assert.ok(afterSync.includes('/* __AG_PLUGIN_SIBLING_START__ */'));
    assert.ok(afterSync.includes('.user-rule { margin: 4px; }'));
    assert.ok(afterSync.includes(':root { --polyprism: 1; }'));

    await clearCustomCss(dir);
    const afterClear = await readFile(customCssPath, 'utf8');
    assert.equal(afterClear.includes('__POLYPRISM_START__'), false);
    assert.ok(afterClear.includes('/* __AG_PLUGIN_SIBLING_START__ */'));
    assert.ok(afterClear.includes('.user-rule { margin: 4px; }'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('createSnapshot, listSnapshots, and restoreSnapshot round-trip state', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-snap-'));
  try {
    await saveConfig(dir, { activeTheme: 'nebula' });
    await syncCustomCss(dir, ':root { --theme: nebula; }');
    const snap1 = await createSnapshot(dir, 'upgrade');

    await saveConfig(dir, { activeTheme: 'mist' });
    await syncCustomCss(dir, ':root { --theme: mist; }');
    const snap2 = await createSnapshot(dir, 'manual');

    const snaps = await listSnapshots(dir);
    assert.equal(snaps.length, 2);
    assert.equal(snaps[0].id, snap2.id);
    assert.equal(snaps[1].id, snap1.id);

    const restored = await restoreSnapshot(dir, snap1.id);
    assert.equal(restored.config.activeTheme, 'nebula');
    const css = await readFile(getUserPaths(dir).customCssPath, 'utf8');
    assert.ok(css.includes('--theme: nebula'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
