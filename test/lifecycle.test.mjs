import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  runInstall,
  runRollback,
  runThemeBackdrop,
  runThemeBeam,
  runThemeBoot,
  runThemeHome,
  runThemeLocale,
  runThemeUse,
  runThemeWallpaper,
  runUninstall,
  runUpgrade,
  runVerify,
} from '../cli/lifecycle.mjs';
import { getUserPaths } from '../core/state.mjs';

test('lifecycle end-to-end: install -> theme use -> verify -> upgrade -> rollback -> uninstall', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-lifecycle-'));
  const pluginsRoot = join(userDir, '_plugins');
  const paths = getUserPaths(userDir);

  try {
    // Seed existing user CSS rule to verify preservation throughout entire lifecycle
    await writeFile(paths.customCssPath, '.my-custom-user-rule { opacity: 0.99; }\n', 'utf8');

    // 1. Install
    const installed = await runInstall({
      themeId: 'nebula',
      noLauncher: true,
      noInject: true,
      pluginsRoot,
      userDir,
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.themeId, 'nebula');
    assert.equal(installed.wcagPass, true);
    assert.equal(installed.hostPlugin.themesCount, 5);
    const deployedManifest = await readFile(join(pluginsRoot, 'polyprism', 'plugin.json'), 'utf8');
    assert.ok(deployedManifest.includes('"polyprism"'));

    // 2. Switch theme to aurora and update backdrop/vial
    const switched = await runThemeUse({
      themeId: 'aurora',
      noInject: true,
      userDir,
    });
    assert.equal(switched.activeTheme, 'aurora');

    const backdropRes = await runThemeBackdrop({ mode: 'waves', noInject: true, userDir });
    assert.equal(backdropRes.backdropMode, 'waves');
    const beamRes = await runThemeBeam({ mode: 'active', noInject: true, userDir });
    assert.equal(beamRes.beamMode, 'active');
    const wpRes = await runThemeWallpaper({ mode: 'image', pack: 'gemini', opacity: 0.65, blur: 4, noInject: true, userDir });
    assert.equal(wpRes.wallpaperMode, 'image');
    assert.equal(wpRes.wallpaperPack, 'gemini');
    assert.equal(wpRes.wallpaperOpacity, 0.65);
    assert.equal(wpRes.wallpaperBlur, 4);
    const bootRes = await runThemeBoot({ action: 'on', pack: 'gemini', volume: 0.6, noInject: true, userDir });
    assert.equal(bootRes.bootEnabled, true);
    assert.equal(bootRes.bootVolume, 0.6);
    const homeRes = await runThemeHome({ enabled: false, noInject: true, userDir });
    assert.equal(homeRes.homeEnhance, false);
    const locRes = await runThemeLocale({ locale: 'en', noInject: true, userDir });
    assert.equal(locRes.locale, 'en');

    // 3. Offline verify passes
    const verified = await runVerify({ live: false, userDir });
    assert.equal(verified.ok, true);
    assert.equal(verified.activeTheme, 'aurora');
    assert.equal(verified.backdropMode, 'waves');
    assert.equal(verified.beamMode, 'active');
    assert.equal(verified.wallpaperMode, 'image');
    assert.equal(verified.wallpaperPack, 'gemini');
    assert.equal(verified.bootEnabled, true);
    assert.equal(verified.homeEnhance, false);
    assert.equal(verified.locale, 'en');
    assert.equal(verified.customCssCheck.ok, true);

    // 4. Upgrade creates a snapshot of aurora and refreshes workbench plugin
    const upgraded = await runUpgrade({ noInject: true, pluginsRoot, userDir });
    assert.equal(upgraded.ok, true);
    assert.ok(upgraded.snapshotId);
    assert.equal(upgraded.hostPlugin.themesCount, 5);

    // 5. Switch to glade, then roll back to snapshot (aurora)
    await runThemeUse({ themeId: 'glade', noInject: true, userDir });
    const rolledBack = await runRollback({
      snapshotId: upgraded.snapshotId,
      noInject: true,
      userDir,
    });
    assert.equal(rolledBack.activeTheme, 'aurora');

    // 6. Uninstall without purge preserves user CSS rule while stripping Polyprism marker block and removing workbench plugin
    const uninstRes = await runUninstall({ purgeUser: false, noInject: true, pluginsRoot, userDir });
    assert.equal(uninstRes.hostPlugin.removed, true);
    await assert.rejects(() => access(join(pluginsRoot, 'polyprism', 'plugin.json')));
    const cssAfterUninstall = await readFile(paths.customCssPath, 'utf8');
    assert.ok(cssAfterUninstall.includes('.my-custom-user-rule { opacity: 0.99; }'));
    assert.equal(cssAfterUninstall.includes('__POLYPRISM_START__'), false);

    // 7. Uninstall with purgeUser removes config & custom.css cleanly
    await runUninstall({ purgeUser: true, noInject: true, userDir });
    await assert.rejects(() => access(paths.configPath));
    await assert.rejects(() => access(paths.customCssPath));
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});
